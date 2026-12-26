from __future__ import annotations

import logging
import re
import threading
from typing import Any

from rank_bm25 import BM25Okapi
from src.config import RERANKER_MODEL
from src.vector_store import PgVectorStore

logger = logging.getLogger(__name__)

# Keeps dotted/hyphenated IDs (e.g., "1.6", "po.1", "nistaml.015", "800-218a") intact
TOKEN_RE = re.compile(r"[a-z0-9]+(?:[.\-][a-z0-9]+)*")
STOPWORDS = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "for",
    "from",
    "how",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "to",
    "what",
    "when",
    "which",
    "who",
    "why",
}


def tokenize(text: str) -> list[str]:
    return [t for t in TOKEN_RE.findall(text.lower()) if t not in STOPWORDS]


def _matches_filters(metadata: dict[str, Any], filters: dict[str, Any] | None) -> bool:
    if not filters:
        return True
    for k, v in filters.items():
        if v is None:
            continue
        actual = metadata.get(k)
        if isinstance(actual, str) and isinstance(v, str):
            if actual.casefold() != v.casefold():
                return False
        elif actual != v:
            return False
    return True


def load_reranker(model_name: str = RERANKER_MODEL) -> Any:
    """Load CrossEncoder from local cache first; download if missing and online."""
    from sentence_transformers import CrossEncoder

    try:
        model = CrossEncoder(model_name, local_files_only=True)
        logger.info("Loaded reranker from local cache: %s", model_name)
        return model
    except Exception:  # noqa: BLE001
        logger.info(
            "Reranker %s not cached locally; attempting download...", model_name
        )
        return CrossEncoder(model_name)


class HybridRetriever:
    """Combines dense pgvector search + BM25 via RRF, with optional CrossEncoder reranking."""

    def __init__(
        self,
        vectorstore: PgVectorStore,
        use_reranker: bool = True,
        reranker_model: str = RERANKER_MODEL,
        rrf_k: int = 60,
        candidate_k: int = 20,
    ):
        self.vectorstore = vectorstore
        self.rrf_k = rrf_k
        self.candidate_k = candidate_k
        self.reranker = load_reranker(reranker_model) if use_reranker else None
        self._chunks: list[dict[str, Any]] = []
        self._bm25: BM25Okapi | None = None
        self._bm25_ready = False
        self._lock = threading.Lock()

    def _ensure_bm25_ready(self) -> None:
        if self._bm25_ready:
            return
        with self._lock:
            if not self._bm25_ready:
                self.refresh()

    def refresh(self) -> None:
        """Rebuild the in-memory BM25 index from PostgreSQL."""
        self._chunks = self.vectorstore.get_all_chunks()
        self._bm25_ready = True
        if not self._chunks:
            self._bm25 = None
            return
        tokenized = [tokenize(c["content"]) for c in self._chunks]
        self._bm25 = BM25Okapi(tokenized)
        logger.info("BM25 index built over %d chunk(s).", len(self._chunks))

    def _bm25_search(
        self,
        query: str,
        limit: int,
        filters: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        if self._bm25 is None or limit <= 0:
            return []
        q_tokens = tokenize(query)
        if not q_tokens:
            return []

        scores = self._bm25.get_scores(q_tokens)
        ranked = sorted(
            (
                (idx, float(score))
                for idx, score in enumerate(scores)
                if score > 0.0
                and _matches_filters(self._chunks[idx]["metadata"], filters)
            ),
            key=lambda pair: pair[1],
            reverse=True,
        )[:limit]

        return [
            {**self._chunks[idx], "bm25_score": round(score, 4)}
            for idx, score in ranked
        ]

    def search(
        self,
        query: str,
        top_k: int = 5,
        score_threshold: float = 0.0,
        filters: dict[str, Any] | None = None,
        use_reranker: bool | None = None,
    ) -> list[dict[str, Any]]:
        self._ensure_bm25_ready()
        if top_k <= 0 or not self._chunks:
            return []

        pool_k = max(top_k * 4, self.candidate_k)
        dense_results = self.vectorstore.search(
            query,
            top_k=pool_k,
            score_threshold=-1.0,
            filters=filters,
        )

        best_dense = max((r["similarity_score"] for r in dense_results), default=0.0)
        if score_threshold > -1.0 and best_dense < score_threshold:
            return []

        bm25_results = self._bm25_search(query, limit=pool_k, filters=filters)

        fused: dict[str, dict[str, Any]] = {}
        for rank, item in enumerate(dense_results, start=1):
            cid = item["id"]
            entry = fused.setdefault(cid, {**item, "rrf_score": 0.0})
            entry["rrf_score"] += 1.0 / (self.rrf_k + rank)

        for rank, item in enumerate(bm25_results, start=1):
            cid = item["id"]
            entry = fused.setdefault(
                cid, {**item, "similarity_score": 0.0, "rrf_score": 0.0}
            )
            entry["bm25_score"] = item["bm25_score"]
            entry["rrf_score"] += 1.0 / (self.rrf_k + rank)

        candidates = sorted(fused.values(), key=lambda x: x["rrf_score"], reverse=True)[
            :pool_k
        ]
        if not candidates:
            return []

        should_rerank = (
            self.reranker is not None if use_reranker is None else use_reranker
        )
        if should_rerank and self.reranker is not None:
            pairs = [(query, c["content"]) for c in candidates]
            logits = self.reranker.predict(pairs, show_progress_bar=False)
            for c, logit in zip(candidates, logits):
                c["rerank_score"] = round(float(logit), 4)
            candidates.sort(key=lambda x: x["rerank_score"], reverse=True)

        results = candidates[:top_k]
        for rank, item in enumerate(results, start=1):
            item["rrf_score"] = round(float(item["rrf_score"]), 6)
            item["rank"] = rank
        return results

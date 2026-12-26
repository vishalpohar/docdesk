from __future__ import annotations

import logging
from typing import Any

import numpy as np
from google import genai
from google.genai import types
from langchain_text_splitters import RecursiveCharacterTextSplitter

from src.config import EMBEDDING_DIM, EMBEDDING_MODEL, GEMINI_API_KEY

logger = logging.getLogger(__name__)


def _l2_normalize(vectors: np.ndarray) -> np.ndarray:
    """L2-normalize embedding rows for accurate cosine similarity."""
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return vectors / norms


def load_embedding_model(api_key: str = GEMINI_API_KEY) -> genai.Client:
    """Return a lightweight Gemini API client (no local model weights)."""
    logger.info(
        "Using Gemini Embedding API model: %s (dim=%d)", EMBEDDING_MODEL, EMBEDDING_DIM
    )
    return genai.Client(api_key=api_key)


class EmbeddingPipeline:
    def __init__(
        self,
        model_name: str = EMBEDDING_MODEL,
        chunk_size: int = 800,
        chunk_overlap: int = 120,
        model: genai.Client | None = None,
        output_dim: int = EMBEDDING_DIM,
    ):
        self.model_name = model_name
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.output_dim = output_dim
        self.model = model if model is not None else load_embedding_model()

    def chunk_documents(self, documents: list[Any]) -> list[Any]:
        if not documents:
            return []

        splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.chunk_size,
            chunk_overlap=self.chunk_overlap,
            length_function=len,
            separators=["\n\n", "\n", " ", ""],
        )
        chunks = splitter.split_documents(documents)

        counters: dict[str, int] = {}
        for chunk in chunks:
            meta = dict(chunk.metadata or {})
            doc_id = str(meta.get("doc_id") or meta.get("source_file") or "unknown")
            idx = counters.get(doc_id, 0)
            counters[doc_id] = idx + 1

            meta["doc_id"] = doc_id
            meta["chunk_index"] = idx
            meta["chunk_id"] = f"{doc_id}::{idx}"
            meta["content_length"] = len(chunk.page_content)
            chunk.metadata = meta

        logger.info(
            "Split %d document(s) into %d chunk(s).", len(documents), len(chunks)
        )
        return chunks

    def embed_chunks(
        self,
        chunks: list[Any],
        batch_size: int = 64,
        show_progress_bar: bool = False,  # kept for backwards compatibility
    ) -> np.ndarray:
        if not chunks:
            return np.empty((0, self.output_dim), dtype="float32")

        texts = [chunk.page_content for chunk in chunks]
        logger.info("Generating Gemini embeddings for %d chunk(s)...", len(texts))

        all_vectors: list[list[float]] = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            response = self.model.models.embed_content(
                model=self.model_name,
                contents=batch,
                config=types.EmbedContentConfig(
                    task_type="RETRIEVAL_DOCUMENT",
                    output_dimensionality=self.output_dim,
                ),
            )
            all_vectors.extend(list(emb.values) for emb in response.embeddings)

        arr = np.asarray(all_vectors, dtype="float32")
        arr = _l2_normalize(arr)
        logger.info("Embeddings shape: %s (%s)", arr.shape, arr.dtype)
        return arr

    def embed_query(self, query: str) -> np.ndarray:
        """Embed a single user search query with RETRIEVAL_QUERY task type."""
        response = self.model.models.embed_content(
            model=self.model_name,
            contents=[query],
            config=types.EmbedContentConfig(
                task_type="RETRIEVAL_QUERY",
                output_dimensionality=self.output_dim,
            ),
        )
        vec = np.asarray([list(response.embeddings[0].values)], dtype="float32")
        return _l2_normalize(vec)[0]

_default_pipeline: EmbeddingPipeline | None = None


def embed_query(query: str) -> np.ndarray:
    """Module-level helper used by PgVectorStore.search()."""
    global _default_pipeline
    if _default_pipeline is None:
        _default_pipeline = EmbeddingPipeline()
    return _default_pipeline.embed_query(query)
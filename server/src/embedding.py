from __future__ import annotations

import logging
from typing import Any

import numpy as np
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sentence_transformers import SentenceTransformer
from src.config import EMBEDDING_MODEL

logger = logging.getLogger(__name__)


def load_embedding_model(model_name: str = EMBEDDING_MODEL) -> SentenceTransformer:
    """Load from local Hugging Face cache first, downloading only if missing."""
    try:
        model = SentenceTransformer(model_name, local_files_only=True)
        logger.info("Loaded embedding model from local cache: %s", model_name)
        return model
    except Exception:  # noqa: BLE001
        logger.info("Model %s not cached locally; downloading from Hub...", model_name)
        return SentenceTransformer(model_name)


class EmbeddingPipeline:
    def __init__(
        self,
        model_name: str = EMBEDDING_MODEL,
        chunk_size: int = 800,
        chunk_overlap: int = 120,
        model: SentenceTransformer | None = None,
    ):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.model = model if model is not None else load_embedding_model(model_name)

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
        show_progress_bar: bool = False,
    ) -> np.ndarray:
        if not chunks:
            dim = self.model.get_embedding_dimension() or 0
            return np.empty((0, dim), dtype="float32")

        texts = [chunk.page_content for chunk in chunks]
        logger.info("Generating embeddings for %d chunk(s)...", len(texts))
        embeddings = self.model.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=show_progress_bar,
            normalize_embeddings=True,
        )
        arr = np.asarray(embeddings, dtype="float32")
        logger.info("Embeddings shape: %s (%s)", arr.shape, arr.dtype)
        return arr

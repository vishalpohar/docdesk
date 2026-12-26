from __future__ import annotations

import json
import logging
from typing import Any

import numpy as np
from sentence_transformers import SentenceTransformer
from src.config import EMBEDDING_MODEL
from src.db import get_conn
from src.embedding import load_embedding_model

logger = logging.getLogger(__name__)


class PgVectorStore:
    """PostgreSQL + pgvector adapter for DocDesk."""

    def __init__(
        self,
        embedding_model: str = EMBEDDING_MODEL,
        model: SentenceTransformer | None = None,
    ):
        self.embedding_model = embedding_model
        self.model = (
            model if model is not None else load_embedding_model(embedding_model)
        )
        logger.info("PgVectorStore ready.")

    def count(self) -> int:
        with get_conn() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM chunks;").fetchone()
            return int(row["cnt"]) if row else 0

    def list_documents(self) -> list[dict[str, Any]]:
        with get_conn() as conn:
            rows = conn.execute(
                """
                SELECT doc_id, source_file, file_type, file_hash, chunk_count, file_url, uploaded_at
                FROM documents
                ORDER BY uploaded_at DESC;
                """
            ).fetchall()
            return list(rows)

    def get_document_file(self, doc_id: str) -> dict[str, Any] | None:
        with get_conn() as conn:
            return conn.execute(
                "SELECT source_file, file_url, cloudinary_public_id FROM documents WHERE doc_id = %s;",
                (doc_id,),
            ).fetchone()

    def get_document_hash(self, doc_id: str) -> str | None:
        with get_conn() as conn:
            row = conn.execute(
                "SELECT file_hash FROM documents WHERE doc_id = %s;",
                (doc_id,),
            ).fetchone()
            return str(row["file_hash"]) if row else None

    def get_indexed_file_hashes(self) -> dict[str, str]:
        with get_conn() as conn:
            rows = conn.execute("SELECT doc_id, file_hash FROM documents;").fetchall()
            return {str(r["doc_id"]): str(r["file_hash"]) for r in rows}

    def delete_by_doc(self, doc_id: str) -> bool:
        """Delete a document and cascade-delete all of its chunks."""
        if not doc_id:
            raise ValueError("doc_id must be a non-empty string.")
        with get_conn() as conn:
            cur = conn.execute(
                "DELETE FROM documents WHERE doc_id = %s;",
                (doc_id,),
            )
            conn.commit()
            deleted = cur.rowcount > 0
        if deleted:
            logger.info("Deleted document and cascaded chunks for doc_id=%r", doc_id)
        return deleted

    def upsert_document_chunks(
        self,
        doc_id: str,
        source_file: str,
        file_type: str,
        file_hash: str,
        documents: list[Any],
        embeddings: np.ndarray,
        file_url: str | None = None,
        cloudinary_public_id: str | None = None,
    ) -> None:
        """Atomically replace a document's registry row and all its chunks."""
        if len(documents) != len(embeddings):
            raise ValueError(
                f"Document count ({len(documents)}) must match embedding count ({len(embeddings)})."
            )

        with get_conn() as conn:
            # Upsert document record
            conn.execute(
                """
                INSERT INTO documents (doc_id, source_file, file_type, file_hash, chunk_count, file_url, cloudinary_public_id, uploaded_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                ON CONFLICT (doc_id) DO UPDATE SET
                    source_file = EXCLUDED.source_file,
                    file_type = EXCLUDED.file_type,
                    file_hash = EXCLUDED.file_hash,
                    chunk_count = EXCLUDED.chunk_count,
                    file_url = EXCLUDED.file_url,
                    cloudinary_public_id = EXCLUDED.cloudinary_public_id,
                    uploaded_at = NOW();
                """,
                (doc_id, source_file, file_type, file_hash, len(documents), file_url, cloudinary_public_id),
            )
            # Clear old chunks for this doc before inserting new ones
            conn.execute("DELETE FROM chunks WHERE doc_id = %s;", (doc_id,))

            rows = []
            for i, (doc, embedding) in enumerate(zip(documents, embeddings)):
                meta = dict(getattr(doc, "metadata", None) or {})
                chunk_idx = int(meta.get("chunk_index", i))
                chunk_id = str(meta.get("chunk_id") or f"{doc_id}::{chunk_idx}")
                page_label = str(meta.get("page_label") or "1")
                emb_vec = np.asarray(embedding, dtype="float32")
                rows.append(
                    (
                        chunk_id,
                        doc_id,
                        chunk_idx,
                        doc.page_content,
                        page_label,
                        json.dumps(meta),
                        emb_vec,
                    )
                )

            with conn.cursor() as cur:
                cur.executemany(
                    """
                    INSERT INTO chunks (id, doc_id, chunk_index, content, page_label, metadata, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s);
                    """,
                    rows,
                )
            conn.commit()
        logger.info("Upserted doc_id=%r (%d chunks).", doc_id, len(documents))

    def get_all_chunks(
        self,
        filters: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        query = "SELECT id, content, metadata FROM chunks"
        params: list[Any] = []
        clauses: list[str] = []

        if filters:
            for k, v in filters.items():
                if v is None:
                    continue
                clauses.append("LOWER(metadata->>%s) = LOWER(%s)")
                params.extend([k, str(v)])

        if clauses:
            query += " WHERE " + " AND ".join(clauses)

        with get_conn() as conn:
            rows = conn.execute(query, params).fetchall()
            return [
                {
                    "id": r["id"],
                    "content": r["content"],
                    "metadata": r["metadata"] or {},
                }
                for r in rows
            ]

    def search(
        self,
        query: str,
        top_k: int = 5,
        score_threshold: float = 0.0,
        filters: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        if top_k <= 0:
            return []

        query_emb = np.asarray(
            self.model.encode(
                [query],
                normalize_embeddings=True,
                show_progress_bar=False,
            )[0],
            dtype="float32",
        )

        clauses: list[str] = []
        params: list[Any] = [query_emb]

        if filters:
            for k, v in filters.items():
                if v is None:
                    continue
                clauses.append("LOWER(metadata->>%s) = LOWER(%s)")
                params.extend([k, str(v)])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.extend([query_emb, top_k])

        sql = f"""
            SELECT
                id,
                content,
                metadata,
                1 - (embedding <=> %s) AS similarity_score
            FROM chunks
            {where_sql}
            ORDER BY embedding <=> %s
            LIMIT %s;
        """

        with get_conn() as conn:
            rows = conn.execute(sql, params).fetchall()

        retrieved: list[dict[str, Any]] = []
        for i, row in enumerate(rows, start=1):
            score = max(-1.0, min(1.0, float(row["similarity_score"])))
            if score >= score_threshold:
                retrieved.append(
                    {
                        "id": row["id"],
                        "content": row["content"],
                        "metadata": row["metadata"] or {},
                        "similarity_score": score,
                        "rank": i,
                    }
                )
        return retrieved

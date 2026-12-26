from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from src.config import DATABASE_URL, EMBEDDING_DIM

logger = logging.getLogger(__name__)

_pool: ConnectionPool | None = None


def _configure_conn(conn: psycopg.Connection) -> None:
    register_vector(conn)


def get_pool() -> ConnectionPool:
    global _pool
    if _pool is None:
        if not DATABASE_URL:
            raise RuntimeError("DATABASE_URL is missing. Check your .env file.")
        _pool = ConnectionPool(
            conninfo=DATABASE_URL,
            min_size=0,  # Let Neon scale to zero without fighting it
            max_size=10,
            max_idle=240,  # Close idle connections after 4 min (before Neon's 5 min drop)
            reconnect_timeout=30,
            check=ConnectionPool.check_connection,
            kwargs={"row_factory": dict_row},
            configure=_configure_conn,
        )
    return _pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def get_conn() -> Iterator[psycopg.Connection]:
    pool = get_pool()
    with pool.connection() as conn:
        yield conn


def init_db() -> None:
    """Create pgvector extension and core DocDesk tables if they do not exist."""
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is missing. Check your .env file.")

    # Enable extension first so register_vector() succeeds on pooled connections
    with psycopg.connect(DATABASE_URL) as conn:
        conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
        conn.commit()

    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admins(
                id SERIAL PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                doc_id TEXT PRIMARY KEY,
                source_file TEXT NOT NULL,
                file_type TEXT NOT NULL,
                file_hash TEXT NOT NULL,
                chunk_count INT NOT NULL DEFAULT 0,
                file_url TEXT,
                cloudinary_public_id TEXT,
                uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        conn.execute(
            f"""
            CREATE TABLE IF NOT EXISTS chunks (
                id TEXT PRIMARY KEY,
                doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
                chunk_index INT NOT NULL,
                content TEXT NOT NULL,
                page_label TEXT NOT NULL DEFAULT '1',
                metadata JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                embedding vector({EMBEDDING_DIM}) NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
            ON chunks USING hnsw (embedding vector_cosine_ops);
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_chunks_doc_id
            ON chunks (doc_id);
            """
        )
        conn.commit()
    logger.info("Neon PostgreSQL schema initialized.")

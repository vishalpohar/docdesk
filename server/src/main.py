from __future__ import annotations

import logging
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from src.auth import create_access_token, hash_password, require_admin, verify_password
from src.cloudinary_storage import delete_raw_file, upload_raw_file
from src.config import (
    CHAT_RATE_LIMIT,
    CORS_ORIGINS,
    LOGIN_RATE_LIMIT,
    MAX_UPLOAD_BYTES,
    MAX_UPLOAD_MB,
    UPLOAD_DIR,
)
from src.data_loader import SUPPORTED_TYPES, compute_file_hash, load_single_file
from src.db import close_pool, get_conn, init_db
from src.embedding import EmbeddingPipeline
from src.hybrid import HybridRetriever
from src.rate_limit import RateLimiter
from src.schemas import (
    AdminProfileResponse,
    ChatRequest,
    ChatResponse,
    DocumentInfo,
    LoginRequest,
    TokenResponse,
    UpdateProfileRequest,
    UpdateProfileResponse,
    UploadResponse,
)
from src.search import RAGSearch
from src.vector_store import PgVectorStore

logging.basicConfig(
    level=logging.INFO,
    format="%(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)

# Shared app state populated in lifespan
store: PgVectorStore
embed_pipe: EmbeddingPipeline
hybrid_retriever: HybridRetriever
rag_client: RAGSearch


import time


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global store, embed_pipe, hybrid_retriever, rag_client

    t0 = time.perf_counter()
    store = PgVectorStore()
    logger.info("PgVectorStore() took %.2fs", time.perf_counter() - t0)

    t0 = time.perf_counter()
    embed_pipe = EmbeddingPipeline(model=store.model)
    logger.info("EmbeddingPipeline() took %.2fs", time.perf_counter() - t0)

    t0 = time.perf_counter()
    hybrid_retriever = HybridRetriever(store, use_reranker=True)
    logger.info("HybridRetriever() took %.2fs", time.perf_counter() - t0)

    t0 = time.perf_counter()
    rag_client = RAGSearch(vectorstore=hybrid_retriever)
    logger.info("RAGSearch() took %.2fs", time.perf_counter() - t0)

    logger.info("DocDesk API startup complete.")
    yield
    close_pool()


app = FastAPI(title="DocDesk API", lifespan=lifespan)

chat_limiter = RateLimiter(max_requests=CHAT_RATE_LIMIT, window_seconds=60)
login_limiter = RateLimiter(max_requests=LOGIN_RATE_LIMIT, window_seconds=60)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception(
        "Unhandled error on %s %s",
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An interna server error occurred. Please try again."},
    )


@app.get("/api/health")
def health():
    return {"status": "ok", "chunks": store.count()}


# ---------------- PUBLIC CHAT ----------------
@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest, request: Request):
    chat_limiter.check(request)
    filters = {"source_file": req.source} if req.source else None
    history = [m.model_dump() for m in req.history] if req.history else None

    result = rag_client.search_and_summarize(
        query=req.query,
        top_k=req.top_k,
        score_threshold=req.score_threshold,
        filters=filters,
        history=history,
        mode=req.mode,
    )
    return ChatResponse(
        answer=result["answer"],
        sources=result["sources"],
        top_score=result["top_score"],
    )


# ---------------- ADMIN AUTH ----------------
@app.post("/api/admin/login", response_model=TokenResponse)
def admin_login(req: LoginRequest, request: Request):
    login_limiter.check(request)
    with get_conn() as conn:
        admin = conn.execute(
            "SELECT username, password_hash FROM admins WHERE username = %s;",
            (req.username,),
        ).fetchone()

    if not admin or not verify_password(req.password, admin["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    token = create_access_token(admin["username"])
    return TokenResponse(access_token=token)


# ---------------- ADMIN DOCUMENT CRUD ----------------
@app.get("/api/admin/documents", response_model=list[DocumentInfo])
def list_documents(_admin: str = Depends(require_admin)):
    return store.list_documents()


@app.post("/api/admin/documents/upload", response_model=UploadResponse)
def upload_document(
    file: UploadFile = File(...),
    _admin: str = Depends(require_admin),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required.")

    safe_name = Path(file.filename).name
    ext = Path(safe_name).suffix.lower().lstrip(".")
    if ext not in SUPPORTED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '.{ext}'. Allowed: {list(SUPPORTED_TYPES)}",
        )

    dest = UPLOAD_DIR / safe_name
    bytes_written = 0
    chunk_size = 1024 * 1024  # 1 MB

    with tempfile.TemporaryDirectory() as tmpdir:
        dest = Path(tmpdir) / safe_name
        bytes_written = 0
        chunk_size = 1024 * 1024  # 1 MB

        with dest.open("wb") as buffer:
            while chunk := file.file.read(chunk_size):
                bytes_written += len(chunk)
                if bytes_written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds the {MAX_UPLOAD_MB} MB upload limit.",
                    )
                buffer.write(chunk)

        if bytes_written == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        file_hash = compute_file_hash(dest)
        doc_id = safe_name
        if store.get_document_hash(doc_id) == file_hash:
            return UploadResponse(
                status="skipped_unchanged",
                document={
                    "doc_id": doc_id,
                    "source_file": safe_name,
                    "file_type": ext,
                    "file_hash": file_hash,
                },
            )

        docs = load_single_file(dest, doc_id=doc_id)
        if not docs:
            raise HTTPException(status_code=400, detail="No usable text found in file.")

        chunks = embed_pipe.chunk_documents(docs)
        embeddings = embed_pipe.embed_chunks(chunks, show_progress_bar=False)
        file_url, public_id = upload_raw_file(dest, public_name=safe_name)
        try:
            store.upsert_document_chunks(
                doc_id=doc_id,
                source_file=safe_name,
                file_type=ext,
                file_hash=file_hash,
                documents=chunks,
                embeddings=embeddings,
                file_url=file_url,
                cloudinary_public_id=public_id,
            )
            hybrid_retriever.refresh()
        except Exception:
            try:
                delete_raw_file(public_id)
            except Exception:
                logger.exception(
                    "Failed to roll back Cloudinary file public_id=%r after DB error.",
                    public_id,
                )
            raise

    return UploadResponse(
        status="indexed",
        document={
            "doc_id": doc_id,
            "source_file": safe_name,
            "file_type": ext,
            "file_hash": file_hash,
            "chunk_count": len(chunks),
        },
    )


@app.delete("/api/admin/documents/{doc_id}")
def delete_document(doc_id: str, _admin: str = Depends(require_admin)):
    doc_file = store.get_document_file(doc_id)
    if not doc_file:
        raise HTTPException(status_code=404, detail="Document not found.")

    store.delete_by_doc(doc_id)
    if doc_file.get("cloudinary_public_id"):
        delete_raw_file(doc_file["cloudinary_public_id"])

    hybrid_retriever.refresh()
    return {"status": "deleted", "doc_id": doc_id}


# ---------------- ADMIN DOCUMENT DOWNLOAD ----------------
@app.get("/api/admin/documents/{doc_id}/download")
def download_document(doc_id: str, _admin: str = Depends(require_admin)):
    doc_file = store.get_document_file(doc_id)
    if not doc_file or not doc_file.get("file_url"):
        raise HTTPException(status_code=404, detail="File not found.")
    return RedirectResponse(url=doc_file["file_url"])


# ---------------- ADMIN PROFILE ----------------
@app.get("/api/admin/profile", response_model=AdminProfileResponse)
def get_admin_profile(current_admin: str = Depends(require_admin)):
    with get_conn() as conn:
        admin = conn.execute(
            "SELECT id, username, created_at FROM admins WHERE username = %s;",
            (current_admin,),
        ).fetchone()
    if not admin:
        raise HTTPException(status_code=404, detail="Admin account not found.")
    return admin


@app.patch("/api/admin/profile", response_model=UpdateProfileResponse)
def update_admin_profile(
    req: UpdateProfileRequest,
    current_admin: str = Depends(require_admin),
):
    with get_conn() as conn:
        admin = conn.execute(
            "SELECT id, username, password_hash FROM admins WHERE username = %s;",
            (current_admin,),
        ).fetchone()
        if not admin:
            raise HTTPException(status_code=404, detail="Admin account not found.")

        if not verify_password(req.current_password, admin["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current password is incorrect.",
            )

        new_username = (req.username or "").strip() or admin["username"]
        new_password_hash = (
            hash_password(req.new_password)
            if req.new_password
            else admin["password_hash"]
        )

        # Check username uniqueness if changed
        if new_username != admin["username"]:
            existing = conn.execute(
                "SELECT id FROM admins WHERE username = %s AND id != %s;",
                (new_username, admin["id"]),
            ).fetchone()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="That username is already taken.",
                )

        conn.execute(
            """
            UPDATE admins
            SET username = %s, password_hash = %s
            WHERE id = %s;
            """,
            (new_username, new_password_hash, admin["id"]),
        )
        conn.commit()

    # Re-issue JWT if the username changed so the admin isn't logged out
    new_token = (
        create_access_token(new_username) if new_username != current_admin else None
    )
    return UpdateProfileResponse(
        message="Profile updated successfully.",
        username=new_username,
        access_token=new_token,
    )


if __name__ == "__main__":
    init_db()
    close_pool()

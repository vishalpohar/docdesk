from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10)
    top_k: int = Field(default=5, ge=1, le=15)
    score_threshold: float = Field(default=0.0, ge=0.0, le=1.0)
    source: str | None = None
    mode: Literal["dense", "hybrid", "hybrid+rerank"] = "hybrid+rerank"


class SourceCitation(BaseModel):
    id: int
    doc_id: str | None = None
    source: str
    page_label: str
    pdf_page: int | None = None
    score: float
    rerank_score: float | None = None
    preview: str


class ChatResponse(BaseModel):
    answer: str
    sources: list[SourceCitation]
    top_score: float


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class DocumentInfo(BaseModel):
    doc_id: str
    source_file: str
    file_type: str
    file_hash: str
    chunk_count: int
    file_url: str | None = None
    uploaded_at: datetime


class UploadResponse(BaseModel):
    status: Literal["indexed", "skipped_unchanged"]
    document: dict[str, Any]


class AdminProfileResponse(BaseModel):
    id: int
    username: str
    created_at: datetime


class UpdateProfileRequest(BaseModel):
    username: str | None = Field(default=None, min_length=3, max_length=50)
    current_password: str = Field(..., min_length=1)
    new_password: str | None = Field(default=None, min_length=6, max_length=128)


class UpdateProfileResponse(BaseModel):
    message: str
    username: str
    access_token: str | None = None
# DocDesk — Admin-Managed Full-Stack RAG Assistant

DocDesk is a full-stack Retrieval-Augmented Generation (RAG) web application that pairs a stateless, login-free public Q&A interface with a JWT-protected admin dashboard for managing multi-format knowledge bases (`.pdf`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.json`).

---

## 1. Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Python 3.14, FastAPI, Uvicorn, PostgreSQL (Neon), `pgvector`, `psycopg_pool`, Cloudinary, `google-genai`, `sentence-transformers`, `rank-bm25`, `langchain-text-splitters`, `pypdf`, `docx2txt`, `bcrypt`, `PyJWT` |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, React Router 7, TanStack Query, Framer Motion, Lucide React |

---

## 2. Architecture & Feature Inventory

### Stack & Config
* **Frontend:** React 19.0.0, Vite 6.2.0, TypeScript ~5.7.2, Tailwind CSS 4.0.9 (`@tailwindcss/vite`), React Router 7.2.0, TanStack Query 5.66.0, Framer Motion 12.4.0, Lucide React 0.475.0 (`client/package.json`, `client/vite.config.ts`)
* **Backend:** Python `>=3.14` (`.python-version`: `3.14`), FastAPI `>=0.168.4`, Uvicorn `[standard]>=0.58.0`, `psycopg[binary]>=3.3.11`, `psycopg-pool>=3.3.4`, `pgvector>=0.5.1`, `google-genai>=3.12.0`, `sentence-transformers>=6.3.0`, `rank-bm25>=0.2.2`, `langchain-community>=0.4.2`, `langchain-text-splitters>=1.2.0`, `pypdf>=7.4.2`, `docx2txt>=0.10`, `bcrypt>=5.1.0`, `pyjwt>=2.15.1`, `python-dotenv>=1.2.4`, `python-multipart>=0.0.37` (`server/pyproject.toml`)
* **Env & Defaults:** `VITE_API_URL` defaults to `http://127.0.0.1:8000`; `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`, `EMBEDDING_MODEL` to `all-MiniLM-L6-v2` (`EMBEDDING_DIM=384`), `RERANKER_MODEL` to `cross-encoder/ms-marco-MiniLM-L6-v2`, `JWT_ALGORITHM="HS256"`, `JWT_EXPIRE_HOURS=24`, `UPLOAD_DIR="data/uploads"`, `MAX_UPLOAD_MB=15`, `CHAT_RATE_LIMIT=20`/min, `LOGIN_RATE_LIMIT=5`/min (`server/src/config.py`)

### Data & Storage
* **PostgreSQL + pgvector Schema:** 3 tables: `admins` (`id SERIAL PK`, `username UNIQUE`, `password_hash`, `created_at TIMESTAMPTZ`), `documents` (`doc_id PK`, `source_file`, `file_type`, `file_hash`, `chunk_count`, `file_url`, `cloudinary_public_id`, `uploaded_at`), `chunks` (`id PK`, `doc_id FK -> documents(doc_id) ON DELETE CASCADE`, `chunk_index`, `content`, `page_label`, `metadata JSONB`, `embedding vector(384)`) (`server/src/db.py`)
* **Indexes:** `idx_chunks_embedding_hnsw` (`HNSW` using `vector_cosine_ops`) and `idx_chunks_doc_id` B-tree on `chunks(doc_id)` (`server/src/db.py`)
* **Neon Serverless Pool:** `psycopg_pool.ConnectionPool` with `min_size=0`, `max_size=10`, `max_idle=240`, `reconnect_timeout=30`, `check=ConnectionPool.check_connection`, `dict_row`, and per-connection `register_vector(conn)` (`server/src/db.py`)
* **Atomic Upsert & Cascade Delete:** `upsert_document_chunks` updates `documents` via `ON CONFLICT (doc_id) DO UPDATE`, deletes prior chunks, and batch-inserts new chunks via `cur.executemany` in one transaction; `delete_by_doc` cascades chunk removal (`server/src/vector_store.py`)
* **Metadata Filtering:** Case-insensitive JSONB filtering via `LOWER(metadata->>%s) = LOWER(%s)` (`server/src/vector_store.py`)

### Backend / Domain Services
* **Multi-Format Ingestion & Cleaning:** Supports `.pdf`, `.txt`, `.csv`, `.docx`, `.xlsx`, and `.json`; PDF cleaning strips soft hyphens, line-break hyphenation, `Page X of Y` headers/footers, edge page numbers, ligatures (`ff/fi/fl/ffi/ffl`), zero-width chars, and drops low-value pages (`len < 100` or ≥3 dotted TOC patterns) (`server/src/data_loader.py`)
* **Deduplication:** Streamed SHA-256 file hash (`hashlib.file_digest`, truncated to 16 hex chars) skips re-indexing unchanged uploads (`status: "skipped_unchanged"`) (`server/src/data_loader.py`, `server/src/main.py`)
* **Chunking & Embedding:** `RecursiveCharacterTextSplitter` (`chunk_size=800`, `chunk_overlap=120`); `SentenceTransformer` (`all-MiniLM-L6-v2`) with `local_files_only=True` fallback download, `batch_size=64`, L2-normalized `float32` vectors (`server/src/embedding.py`)
* **Cloud File Storage:** Uploads documents temporarily to disk for chunking/embedding, stores originals as `raw` assets in Cloudinary (`CLOUDINARY_FOLDER`), rolls back Cloudinary uploads on DB failure, and redirects `GET /api/admin/documents/{doc_id}/download` to the Cloudinary CDN URL (`server/src/cloudinary_storage.py`, `server/src/main.py`)
* **Single Hybrid Retriever + RRF + Reranking:** `HybridRetriever` merges dense pgvector cosine search (`pool_k = max(top_k * 4, 20)`) and lazy-loaded in-memory `BM25Okapi` (regex keeping dotted/hyphenated IDs like `1.6`, `800-218a`) via Reciprocal Rank Fusion (`rrf_k=60`), with optional per-request `CrossEncoder` reranking (`ms-marco-MiniLM-L6-v2`) (`server/src/hybrid.py`, `server/src/main.py`)
* **Grounded LLM Generation:** `RAGSearch` calls `genai.Client.interactions.create` (`timeout_ms=30_000`, `store=False`, `temperature=0.0`, `thinking_level="low"`, `max_output_tokens=1024`), injects `history[-4:]`, skips the LLM call if zero chunks pass threshold, hides `sources` on abstention, and filters `sources` to cited IDs only via `\[(\d+(?:\s*,\s*\d+)*)\]` (`server/src/search.py`)
* **API Endpoints:** `GET /api/health`, `POST /api/chat`, `POST /api/admin/login`, `GET /api/admin/documents`, `POST /api/admin/documents/upload`, `GET /api/admin/documents/{doc_id}/download`, `DELETE /api/admin/documents/{doc_id}`, `GET /api/admin/profile`, `PATCH /api/admin/profile` (`server/src/main.py`)

### Frontend / UI & State
* **Routing & Access Control:** `/` serves public chat (no visible Admin link); `/admin` serves `AdminLogin` or `AdminPage` with collapsible desktop sidebar and mobile slide-over drawer (`client/src/App.tsx`, `client/src/pages/AdminPage.tsx`)
* **TanStack Query Caching:** `QueryClientProvider` (`retry: 1`, `refetchOnWindowFocus: false`), cache invalidation on upload/delete, `queryClient.clear()` on logout/401, cross-tab sync via `storage` event (`client/src/main.tsx`, `client/src/hooks/useApi.ts`, `client/src/hooks/useAuth.tsx`)
* **Chat UX:** Stateless local React state, starter prompts, `history` sends last 4 messages, retry banner on error, crossfading loading messages every 2s, auto-growing `<textarea>`, Web Speech API voice input (`client/src/pages/ChatPage.tsx`, `client/src/components/chat/ChatInput.tsx`, `client/src/hooks/useSpeechRecognition.ts`)
* **Citations & Grouped Source Cards:** Parses single `[1]` and grouped `[1, 3]` citations into clickable pills; groups citations by `doc_id || source` under one card per file with `{id} page {page_label}` pills (`client/src/components/chat/MessageContent.tsx`, `client/src/components/chat/SourceCards.tsx`)

### Security & Reliability
* **Auth:** `bcrypt` password hashing, stateless HS256 JWT (24h expiry), `HTTPBearer` (`require_admin`), live JWT re-issuance on username update, `suppressAuthRedirectOn401: true` on profile update (`server/src/auth.py`, `client/src/api/client.ts`)
* **Hardening:** Env-configured `CORS_ORIGINS`, in-memory sliding-window `RateLimiter` (`429`) on `/api/chat` and `/api/admin/login`, chunked upload cap (`413` above `MAX_UPLOAD_MB`), `Path(filename).name` traversal checks, prompt-injection-aware system prompt (`server/src/rate_limit.py`, `server/src/main.py`, `server/src/search.py`)
* **Testing:** 12 offline `pytest` unit tests covering auth, data loader, rate limiter, and search citation/abstention logic (`server/tests/`)

---

## 3. Resume Project Description

**DocDesk — Admin-Managed Full-Stack RAG Assistant** | Python 3.14, FastAPI, PostgreSQL (Neon), pgvector, BM25, Cross-Encoder, Gemini API, React 19, TypeScript, Vite, TanStack Query, Tailwind CSS 4, Framer Motion

* Engineered a hybrid RAG pipeline combining dense `pgvector` HNSW cosine search (`all-MiniLM-L6-v2`, 384-dim) with in-memory `BM25Okapi` keyword search via Reciprocal Rank Fusion (`k=60`) and per-request `CrossEncoder` reranking (`ms-marco-MiniLM-L6-v2`), plus deterministic Gemini generation (`temperature=0.0`, 30s timeout) with citation-only source filtering and abstention suppression.
* Built an idempotent multi-format ingestion pipeline (`.pdf`, `.txt`, `.csv`, `.docx`, `.xlsx`, `.json`) featuring streamed SHA-256 deduplication, PDF ligature/header/TOC cleaning, `RecursiveCharacterTextSplitter` (`800/120` chars), atomic PostgreSQL upserts with `ON DELETE CASCADE` foreign keys, and live BM25 index rebuilds on upload/delete.
* Designed a responsive React 19 + TypeScript frontend featuring stateless chat with Web Speech API voice input, 2s crossfading loading stages, regex parsing for grouped inline citations (`[1, 3]`), file-grouped clickable source pills, and a hidden `/admin` dashboard powered by TanStack Query caching, drag-and-drop uploads, blob downloads, and cross-tab auth sync.
* Hardened reliability and security with Neon-tuned `psycopg_pool` idle-timeout checks (`min_size=0`, `max_idle=240`), `bcrypt` + HS256 JWT auth with live token re-issuance, restricted CORS, in-memory sliding-window rate limiting, chunked upload size caps (`15 MB`), `Path.name` traversal checks, and 12 offline `pytest` unit tests.

---

## 4. Quick Start

### Backend (`server/`)
```bash
cd server
uv sync
```

Create `server/.env`:
```env
DATABASE_URL=postgresql://...
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
JWT_SECRET=your_random_secret
CORS_ORIGINS=http://localhost:5173,[http://127.0.0.1:5173](http://127.0.0.1:5173)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
CLOUDINARY_FOLDER=docdesk
MAX_UPLOAD_MB=15
CHAT_RATE_LIMIT=20
LOGIN_RATE_LIMIT=5
```

Create the initial admin account and start the API:
```bash
uv run python -m scripts.create_admin
uv run uvicorn src.main:app --reload
```

### Frontend (`client/`)
```bash
cd client
npm install
npm run dev
```

### Tests
```bash
cd server
uv run python -m pytest -v
```
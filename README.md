# DocDesk

DocDesk is a full-stack Retrieval-Augmented Generation (RAG) web application that pairs a stateless, login-free public Q&A interface with a JWT-protected admin dashboard for managing multi-format knowledge bases.

Answers are grounded exclusively in uploaded documents using hybrid search (`pgvector` cosine similarity + in-memory `BM25Okapi` fused via Reciprocal Rank Fusion) and include clickable inline citations mapped back to exact source files and pages.

---

## Features

- **Hybrid Retrieval Pipeline:** Combines dense semantic search (`gemini-embedding-001`, 768-dim L2-normalized vectors in PostgreSQL/`pgvector` with HNSW indexing) and sparse keyword search (`BM25Okapi`, preserving dotted/hyphenated identifiers) via Reciprocal Rank Fusion (`k=60`).
- **Grounded Generation & Citations:** Uses Gemini (`temperature=0.0`, 30s timeout) with a prompt-injection-aware system instruction, skips LLM calls when no chunks pass the threshold, suppresses sources on abstention, and filters citations down to referenced IDs only (including grouped citations like `[1, 3]`).
- **Multi-Format Ingestion:** Supports `.pdf`, `.txt`, `.csv`, `.docx`, `.xlsx`, and `.json` with custom PDF cleanup (headers/footers, edge page numbers, soft hyphens, ligatures, zero-width characters, and low-value/TOC page filtering).
- **Idempotent Uploads & Cloud Storage:** Uses streamed SHA-256 hashing (`hashlib.file_digest`) to skip unchanged files, stores originals as `raw` assets in Cloudinary with automatic rollback on DB failure, and performs atomic chunk upserts with `ON DELETE CASCADE`.
- **Public Chat Interface:** Stateless Q&A with starter prompts, 4-message conversational follow-up context, Web Speech API voice input, retry handling, and file-grouped clickable source pills.
- **Protected Admin Dashboard (`/admin`):** Hidden route secured by `bcrypt` password hashing and HS256 JWT auth (with live token re-issuance on username updates), drag-and-drop batch uploads, document search/download/delete, live BM25 index rebuilds, and cross-tab auth sync.
- **Operational Hardening:** Neon-tuned `psycopg_pool` connection management (`min_size=0`, `max_idle=240`), restricted CORS, in-memory sliding-window rate limiting (`429`), chunked upload size caps (`413`), and path-traversal protection (`Path.name`).

---

## Architecture

```text
React 19 + Vite (Vercel)
        │
        ▼
FastAPI + Uvicorn (Render / Docker, ~60–100 MB RAM)
   ├── /api/chat ──────────► HybridRetriever (pgvector + BM25Okapi + RRF)
   │                              ├── Gemini Embedding API (gemini-embedding-001, 768-dim)
   │                              └── Gemini Interactions API (grounded generation)
   └── /api/admin/* ───────► JWT Auth (HS256 + bcrypt)
                                  ├── Neon PostgreSQL + pgvector (metadata + HNSW vectors)
                                  └── Cloudinary (raw original document storage)
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Python 3.14, FastAPI, Uvicorn, PostgreSQL (Neon), `pgvector`, `psycopg_pool`, Cloudinary, `google-genai`, `rank-bm25`, `langchain-text-splitters`, `pypdf`, `docx2txt`, `openpyxl`, `bcrypt`, `PyJWT` |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, React Router 7, TanStack Query, Framer Motion, Lucide React |
| **Testing** | `pytest` (12 offline unit tests) |
| **Deployment** | Docker, Render (backend), Neon (database), Cloudinary (file storage), Vercel (frontend) |

---

## API Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check returning total indexed chunk count |
| `POST` | `/api/chat` | Public | Rate-limited hybrid RAG Q&A with citations |
| `POST` | `/api/admin/login` | Public | Rate-limited admin login returning a Bearer JWT |
| `GET` | `/api/admin/documents` | Admin | List all indexed documents |
| `POST` | `/api/admin/documents/upload` | Admin | Upload, deduplicate, chunk, embed, and index a document |
| `GET` | `/api/admin/documents/{doc_id}/download` | Admin | Redirect to the original document URL on Cloudinary |
| `DELETE` | `/api/admin/documents/{doc_id}` | Admin | Delete document, cascade-delete chunks, and refresh BM25 |
| `GET` | `/api/admin/profile` | Admin | Fetch current admin profile |
| `PATCH` | `/api/admin/profile` | Admin | Update username/password (requires current password) |

---

## Project Structure

```text
docdesk/
├── client/                  # React 19 + TypeScript + Vite frontend
│   ├── src/
│   │   ├── api/             # Fetch wrapper & typed endpoint helpers
│   │   ├── components/      # Chat UI, admin views, modals, toasts
│   │   ├── hooks/           # TanStack Query, auth context, speech recognition
│   │   ├── pages/           # ChatPage (/) and AdminPage (/admin)
│   │   └── types/           # Shared TypeScript interfaces
│   └── .env.example
└── server/                  # FastAPI backend
    ├── scripts/             # CLI admin creation script
    ├── src/                 # API, ingestion, embeddings, hybrid search, DB
    ├── tests/               # Offline pytest unit tests
    ├── Dockerfile           # Slim CPU-only image (no PyTorch / local ML weights)
    └── pyproject.toml
```

---

## Getting Started

### Prerequisites

- Python 3.14+ and [`uv`](https://docs.astral.sh/uv/)
- Node.js 20+ and `npm`
- PostgreSQL database with `pgvector` enabled (e.g., [Neon](https://neon.tech/))
- [Google AI Studio](https://aistudio.google.com/) API key (`GEMINI_API_KEY`)
- [Cloudinary](https://cloudinary.com/) account for raw document storage

### 1. Backend Setup (`server/`)

```bash
cd server
uv sync
```

Create `server/.env`:

```env
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIM=768
JWT_SECRET=your_random_secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
CLOUDINARY_FOLDER=docdesk
MAX_UPLOAD_MB=15
CHAT_RATE_LIMIT=20
LOGIN_RATE_LIMIT=5
```

Initialize the database schema (`admins`, `documents`, `chunks`, and HNSW index):

```bash
uv run python -m src.main
```

Create the initial admin account:

```bash
uv run python -m scripts.create_admin
```

Start the API server:

```bash
uv run uvicorn src.main:app --reload
```

### 2. Frontend Setup (`client/`)

```bash
cd client
npm install
```

Copy `.env.example` to `.env` and adjust `VITE_API_URL` if needed:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start the dev server:

```bash
npm run dev
```

- **Public Chat:** `http://localhost:5173/`
- **Admin Dashboard:** `http://localhost:5173/admin`

---

## Testing

Run the offline unit test suite from `server/`:

```bash
cd server
uv run python -m pytest -v
```

Covers password hashing and JWT auth, PDF/text cleaning and SHA-256 deduplication, IP sliding-window rate limiting, and search citation/abstention logic.
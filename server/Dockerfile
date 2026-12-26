FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/.cache/huggingface \
    UV_LINK_MODE=copy

WORKDIR /app

# Install uv
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Install dependencies first (better Docker layer caching)
COPY pyproject.toml uv.lock* .python-version ./

# Install CPU-only PyTorch first so uv doesn't pull ~2.5GB of NVIDIA/CUDA libraries
RUN uv venv /app/.venv && \
    uv pip install --python /app/.venv/bin/python \
    --index-url https://download.pytorch.org/whl/cpu \
    torch

# Install remaining dependencies
RUN uv sync --frozen --no-dev --no-install-project --inexact

# Pre-bake Hugging Face models into the image
RUN uv run python -c "\
from sentence_transformers import SentenceTransformer, CrossEncoder; \
SentenceTransformer('all-MiniLM-L6-v2'); \
CrossEncoder('cross-encoder/ms-marco-MiniLM-L6-v2')"

# Force offline cache loading at runtime so restarts never stall on Hub checks
ENV HF_HUB_OFFLINE=1

# Copy application code
COPY src ./src
COPY scripts ./scripts

EXPOSE 8000

# Call uvicorn directly from .venv (no uv run overhead) and bind to Render's $PORT
CMD ["sh", "-c", "/app/.venv/bin/uvicorn src.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
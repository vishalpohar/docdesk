FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/.cache/huggingface \
    UV_LINK_MODE=copy

WORKDIR /app


COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY pyproject.toml uv.lock* .python-version ./
RUN uv sync --frozen --no-dev --no-install-project --inexact

COPY src ./src
COPY scripts ./scripts

EXPOSE 8000

CMD ["sh", "-c", "/app/.venv/bin/uvicorn src.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
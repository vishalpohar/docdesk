from __future__ import annotations

import csv
import hashlib
import json
import logging
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import docx2txt
from langchain_core.document_loaders import BaseLoader
from langchain_core.documents import Document
from pypdf import PdfReader

logger = logging.getLogger(__name__)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = PROJECT_ROOT / "data"

# Generic page header/footer cleanup (safe for arbitrary uploaded PDFs)
HEADER_FOOTER_RE = re.compile(
    r"^Page[ \t]+(?:\d+|[ivxlcdm]+)(?:[ \t]+of[ \t]+\d+)?[ \t]*$",
    re.MULTILINE | re.IGNORECASE,
)
EDGE_PAGE_NUM_RE = re.compile(r"^(?:\d+|[ivx]{1,6})$", re.IGNORECASE)

LIGATURES = str.maketrans(
    {
        "\ufb00": "ff",
        "\ufb01": "fi",
        "\ufb02": "fl",
        "\ufb03": "ffi",
        "\ufb04": "ffl",
    }
)

class DocDeskPDFLoader(BaseLoader):
    def __init__(self, file_path: str):
        self.file_path = file_path

    def lazy_load(self) -> Iterator[Document]:
        reader = PdfReader(self.file_path)
        page_labels = reader.page_labels
        for i, page in enumerate(reader.pages):
            text = page.extract_text() or ""
            label = page_labels[i] if i < len(page_labels) else str(i + 1)
            yield Document(page_content=text, metadata={"page": i, "page_label": label})


class DocDeskTextLoader(BaseLoader):
    def __init__(self, file_path: str, encoding: str = "utf-8"):
        self.file_path = file_path
        self.encoding = encoding

    def lazy_load(self) -> Iterator[Document]:
        text = Path(self.file_path).read_text(encoding=self.encoding)
        yield Document(page_content=text, metadata={})


class DocDeskCSVLoader(BaseLoader):
    def __init__(self, file_path: str, encoding: str = "utf-8"):
        self.file_path = file_path
        self.encoding = encoding

    def lazy_load(self) -> Iterator[Document]:
        with open(self.file_path, newline="", encoding=self.encoding) as f:
            reader = csv.DictReader(f)
            for i, row in enumerate(reader):
                content = "\n".join(
                    f"{k}: {v}" for k, v in row.items() if k is not None
                )
                yield Document(page_content=content, metadata={"row": i})


class DocDeskDocxLoader(BaseLoader):
    def __init__(self, file_path: str):
        self.file_path = file_path

    def lazy_load(self) -> Iterator[Document]:
        text = docx2txt.process(self.file_path) or ""
        yield Document(page_content=text, metadata={})


class DocDeskExcelLoader(BaseLoader):
    def __init__(self, file_path: str):
        self.file_path = file_path

    def lazy_load(self) -> Iterator[Document]:
        from openpyxl import load_workbook

        wb = load_workbook(self.file_path, read_only=True, data_only=True)
        try:
            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                rows = [
                    " | ".join("" if cell is None else str(cell) for cell in row)
                    for row in ws.iter_rows(values_only=True)
                ]
                content = "\n".join(r for r in rows if r.strip(" |"))
                if content:
                    yield Document(
                        page_content=f"Sheet: {sheet_name}\n{content}",
                        metadata={"sheet": sheet_name},
                    )
        finally:
            wb.close()


LOADERS: dict[str, tuple[type[BaseLoader], dict[str, Any]]] = {
    "pdf": (DocDeskPDFLoader, {}),
    "txt": (DocDeskTextLoader, {"encoding": "utf-8"}),
    "csv": (DocDeskCSVLoader, {"encoding": "utf-8"}),
    "docx": (DocDeskDocxLoader, {}),
    "xlsx": (DocDeskExcelLoader, {}),
}
SUPPORTED_TYPES = (*LOADERS, "json")


def compute_file_hash(file_path: Path) -> str:
    """Return a short SHA-256 hash streamed from disk."""
    with file_path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()[:16]


def clean_pdf_text(text: str) -> str:
    text = re.sub(r"\xad\s*\n\s*", "", text)
    text = re.sub(r"(?<=[A-Za-z])-\s*\n\s*(?=[a-z])", "", text)
    text = HEADER_FOOTER_RE.sub("", text)
    text = re.sub(r"[ \t]+", " ", text).strip()

    lines = text.splitlines()
    if lines and EDGE_PAGE_NUM_RE.fullmatch(lines[-1].strip()):
        lines.pop()
    if lines and EDGE_PAGE_NUM_RE.fullmatch(lines[0].strip()):
        lines.pop(0)

    return "\n".join(lines).strip()


def clean_common_text(text: str) -> str:
    text = text.translate(LIGATURES)
    text = text.replace("\xa0", " ").replace("\xad", "")
    text = re.sub(r"[\u200b\ufeff]", "", text)
    text = re.sub(r"[ \t]+$", "", text, flags=re.MULTILINE)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def is_low_value_page(text: str) -> bool:
    if len(text) < 100:
        return True
    return len(re.findall(r"(?:\.\s){4,}", text)) >= 3


def _load_raw_file(file: Path, ext: str) -> list[Document]:
    if ext == "json":
        data = json.loads(file.read_text(encoding="utf-8"))
        text = json.dumps(data, ensure_ascii=False, indent=2)
        return [Document(page_content=text)] if text.strip() else []

    loader_cls, kwargs = LOADERS[ext]
    return loader_cls(str(file), **kwargs).load()


def _build_metadata(
    raw_meta: dict[str, Any],
    doc_id: str,
    file_name: str,
    ext: str,
    file_hash: str,
) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "doc_id": doc_id,
        "source_file": file_name,
        "file_type": ext,
        "file_hash": file_hash,
    }
    page_idx = raw_meta.get("page")
    row_idx = raw_meta.get("row")

    if isinstance(page_idx, int) and not isinstance(page_idx, bool):
        meta["page"] = page_idx
        meta["pdf_page"] = page_idx + 1
        meta["page_label"] = str(raw_meta.get("page_label") or page_idx + 1)
    elif isinstance(row_idx, int) and not isinstance(row_idx, bool):
        meta["row"] = row_idx
        meta["page_label"] = f"Row {row_idx + 1}"
    else:
        meta["page_label"] = "1"

    return meta


def load_single_file(
    file_path: str | Path, doc_id: str | None = None
) -> list[Document]:
    """Load, clean, and attach metadata for a single uploaded file."""
    file = Path(file_path).resolve()
    if not file.exists() or not file.is_file():
        raise FileNotFoundError(f"File not found: {file}")

    ext = file.suffix.lower().lstrip(".")
    if ext not in SUPPORTED_TYPES:
        raise ValueError(
            f"Unsupported file type {ext!r}. Choose from: {list(SUPPORTED_TYPES)}"
        )

    file_hash = compute_file_hash(file)
    resolved_doc_id = doc_id or file.name
    loaded = _load_raw_file(file, ext)

    documents: list[Document] = []
    for doc in loaded:
        content = doc.page_content.replace("\r\n", "\n").replace("\r", "\n")
        if ext == "pdf":
            content = clean_pdf_text(content)
        content = clean_common_text(content)

        if not content or (ext == "pdf" and is_low_value_page(content)):
            continue

        doc.page_content = content
        doc.metadata = _build_metadata(
            doc.metadata or {}, resolved_doc_id, file.name, ext, file_hash
        )
        documents.append(doc)

    logger.info(
        "%s: kept=%d skipped=%d (raw=%d)",
        file.name,
        len(documents),
        len(loaded) - len(documents),
        len(loaded),
    )
    return documents


def load_files(data_dir: str | Path, file_type: str) -> list[Document]:
    ext = file_type.lower().strip(".")
    if ext not in SUPPORTED_TYPES:
        raise ValueError(
            f"Unsupported file type {file_type!r}. Choose from: {list(SUPPORTED_TYPES)}"
        )

    data_path = Path(data_dir).resolve()
    if not data_path.exists():
        raise FileNotFoundError(f"Data directory not found: {data_path}")

    files = sorted(
        p for p in data_path.rglob("*") if p.is_file() and p.suffix.lower() == f".{ext}"
    )
    if not files:
        return []

    documents: list[Document] = []
    failed = 0

    for file in files:
        try:
            doc_id = file.relative_to(data_path).as_posix()
            documents.extend(load_single_file(file, doc_id=doc_id))
        except Exception as e:  # noqa: BLE001
            failed += 1
            logger.error("Failed to load %s: %s", file.name, e)

    if failed:
        logger.warning("%s load finished with %d failed file(s).", ext.upper(), failed)

    return documents


def load_all_documents(data_dir: str | Path = DEFAULT_DATA_DIR) -> list[Document]:
    documents: list[Document] = []
    for file_type in SUPPORTED_TYPES:
        documents.extend(load_files(data_dir, file_type))
    logger.info("Total clean documents loaded: %d", len(documents))
    return documents

from pathlib import Path

from src.data_loader import (
    clean_common_text,
    clean_pdf_text,
    compute_file_hash,
    is_low_value_page,
)


def test_clean_pdf_text_strips_headers_and_hyphens():
    raw = "Page 2 of 10\nIntroduc-\ntion to secure\nsystems.\n2"
    cleaned = clean_pdf_text(raw)
    assert "Page 2 of 10" not in cleaned
    assert "Introduction to secure" in cleaned
    assert not cleaned.endswith("\n2")


def test_clean_common_text_normalizes_ligatures_and_spaces():
    raw = "ef\ufb01cient\u00a0work\u200b\n\n\n\nnext paragraph   "
    cleaned = clean_common_text(raw)
    assert cleaned == "efficient work\n\nnext paragraph"


def test_is_low_value_page():
    assert is_low_value_page("Too short") is True
    toc = "1. Intro . . . . . . 1\n2. Scope . . . . . . 2\n3. Terms . . . . . . 3\n" + (
        "x" * 100
    )
    assert is_low_value_page(toc) is True
    normal = "Artificial intelligence systems must be designed with clear accountability and transparency across their entire lifecycle."
    assert is_low_value_page(normal) is False


def test_compute_file_hash_is_deterministic(tmp_path: Path):
    f = tmp_path / "sample.txt"
    f.write_text("hello docdesk", encoding="utf-8")
    h1 = compute_file_hash(f)
    h2 = compute_file_hash(f)
    assert h1 == h2
    assert len(h1) == 16

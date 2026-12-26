from __future__ import annotations

from pathlib import Path

import cloudinary
import cloudinary.uploader
from src.config import (
    CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET,
    CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_FOLDER,
)

cloudinary.config(
    cloud_name=CLOUDINARY_CLOUD_NAME,
    api_key=CLOUDINARY_API_KEY,
    api_secret=CLOUDINARY_API_SECRET,
    secure=True,
)


def upload_raw_file(file_path: Path, public_name: str) -> tuple[str, str]:
    """Upload any document type as raw and return (secure_url, public_id)."""
    res = cloudinary.uploader.upload(
        str(file_path),
        resource_type="raw",
        folder=CLOUDINARY_FOLDER,
        public_id=public_name,
        overwrite=True,
    )
    return str(res["secure_url"]), str(res["public_id"])


def delete_raw_file(public_id: str) -> None:
    """Delete a raw file from Cloudinary."""
    cloudinary.uploader.destroy(public_id, resource_type="raw")

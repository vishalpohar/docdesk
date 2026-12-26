import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from src.auth import create_access_token, hash_password, require_admin, verify_password


def test_password_hash_and_verify():
    hashed = hash_password("secret123")
    assert hashed != "secret123"
    assert verify_password("secret123", hashed) is True
    assert verify_password("wrong", hashed) is False


def test_jwt_roundtrip():
    token = create_access_token("admin_user")
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    assert require_admin(creds) == "admin_user"


def test_invalid_jwt_raises_401():
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="not-a-jwt")
    with pytest.raises(HTTPException) as exc:
        require_admin(creds)
    assert exc.value.status_code == 401

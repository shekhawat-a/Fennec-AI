"""Unit tests for password hashing, JWT handling, and input validation.

These complement the end-to-end audit suite in test_phase17_e2e_audit.py with
fast, isolated checks of the security primitives the API relies on.
"""
from __future__ import annotations

import pytest

from app.db_models import User
from app.services import auth_service
from app.services.auth_service import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.services.github_verifier import sanitize_github_username


def _make_user() -> User:
    return User(
        id="USR-TEST-1",
        email="student@example.test",
        full_name="Test Student",
        password_hash="unused",
        role="student",
        is_demo=False,
    )


def test_password_hash_roundtrip_and_rejects_wrong_password():
    stored = hash_password("correct horse battery staple")
    assert stored.startswith("pbkdf2_sha256$")
    assert "correct horse" not in stored
    assert verify_password("correct horse battery staple", stored)
    assert not verify_password("wrong password", stored)
    # Each hash uses a fresh random salt.
    assert hash_password("correct horse battery staple") != stored


def test_verify_password_rejects_malformed_hashes():
    assert not verify_password("anything", "")
    assert not verify_password("anything", "not-a-real-hash")
    assert not verify_password("", "pbkdf2_sha256$260000$salt$digest")
    assert not verify_password("anything", "pbkdf2_sha256$NaN$salt$digest")


def test_jwt_roundtrip_carries_identity_and_role(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-for-unit-tests-only-0123456789")
    token = create_access_token(_make_user())
    payload = decode_access_token(token)
    assert payload["sub"] == "USR-TEST-1"
    assert payload["role"] == "student"
    assert payload["exp"] > payload["iat"]


def test_jwt_secret_fails_closed_in_production(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "production")
    with pytest.raises(RuntimeError, match="JWT_SECRET must be set"):
        auth_service._get_jwt_secret()


def test_jwt_secret_fails_closed_with_postgres_database_url(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.setenv(
        "DATABASE_URL", "postgresql://user:pass@host.example/db"
    )
    with pytest.raises(RuntimeError, match="JWT_SECRET must be set"):
        auth_service._get_jwt_secret()


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("shekhawat-a", "shekhawat-a"),
        ("@shekhawat-a", "shekhawat-a"),
        ("  shekhawat-a  ", "shekhawat-a"),
        ("https://github.com/shekhawat-a", "shekhawat-a"),
        ("https://github.com/shekhawat-a/", "shekhawat-a"),
    ],
)
def test_sanitize_github_username_accepts_valid_forms(raw, expected):
    assert sanitize_github_username(raw) == expected


@pytest.mark.parametrize(
    "raw",
    ["", "   ", None, "not a valid username!", "-leading-hyphen", "a" * 40],
)
def test_sanitize_github_username_rejects_invalid_forms(raw):
    with pytest.raises(ValueError):
        sanitize_github_username(raw)

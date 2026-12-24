"""JWT authentication, PBKDF2 password hashing, and RBAC dependencies."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.db_models import Candidate, JobApplication, JobDrive, User

ENV_PATH = Path(__file__).resolve().parent.parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

PBKDF2_ALGORITHM = "pbkdf2_sha256"
PBKDF2_ITERATIONS = 260_000
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 24
_DEV_JWT_FALLBACK = "skillproof-ai-local-dev-jwt-secret-change-in-prod"

_bearer_scheme = HTTPBearer(auto_error=False)


def _get_jwt_secret() -> str:
    """Return the JWT signing secret.

    The hard-coded fallback exists only so local development works with zero
    setup. In production (a PostgreSQL DATABASE_URL is configured, or
    ENVIRONMENT=production) a missing JWT_SECRET is a startup-time error
    instead of silently signing tokens with a publicly known secret.
    """
    secret = os.getenv("JWT_SECRET", "").strip()
    if secret:
        return secret
    database_url = (
        os.getenv("DATABASE_URL") or os.getenv("DATABASE_URL_POOLED") or ""
    ).strip()
    environment = os.getenv("ENVIRONMENT", "").strip().lower()
    if database_url.startswith(("postgres://", "postgresql://")) or environment in (
        "production",
        "prod",
    ):
        raise RuntimeError(
            "JWT_SECRET must be set in production; refusing to sign tokens "
            "with the local-development fallback secret."
        )
    return _DEV_JWT_FALLBACK


def hash_password(password: str) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with a random salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        PBKDF2_ITERATIONS,
    ).hex()
    return f"{PBKDF2_ALGORITHM}${PBKDF2_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4:
        return False
    algorithm, iter_str, salt, expected_digest = parts
    if algorithm != PBKDF2_ALGORITHM or not salt or not expected_digest:
        return False
    try:
        iterations = int(iter_str)
    except ValueError:
        return False
    if iterations <= 0:
        return False

    computed_digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations,
    ).hex()
    return hmac.compare_digest(computed_digest, expected_digest)


def create_access_token(user: User) -> str:
    """Create an HS256 JWT access token valid for 24 hours."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "is_demo": bool(user.is_demo),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=JWT_EXPIRY_HOURS)).timestamp()),
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate an HS256 JWT access token."""
    return jwt.decode(
        token,
        _get_jwt_secret(),
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "exp"]},
    )


def _unauthorized(detail: str = "Authentication required") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Extract and validate the Bearer JWT and return the corresponding User."""
    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials
    ):
        raise _unauthorized("Missing or invalid authorization header")

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Access token has expired") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid access token") from exc

    user_id = payload.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise _unauthorized("Invalid token subject")

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise _unauthorized("Authenticated user no longer exists")
    return user


def require_roles(*allowed_roles: str) -> Callable[..., User]:
    """FastAPI dependency factory enforcing that the authenticated user has an allowed role."""
    allowed = set(allowed_roles)

    def _role_dependency(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if current_user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied for role '{current_user.role}'",
            )
        return current_user

    return _role_dependency


def assert_candidate_access(
    candidate: Candidate,
    user: User,
    db: Session | None = None,
) -> None:
    """Enforce demo/live isolation, student self-ownership, and recruiter drive-applicant access."""
    if bool(candidate.is_demo) != bool(user.is_demo):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this candidate profile.",
        )
    if user.role == "student" and candidate.owner_user_id == user.id:
        return
    if user.role == "recruiter" and db is not None:
        has_application = db.scalar(
            select(JobApplication.id)
            .join(JobDrive, JobApplication.drive_id == JobDrive.id)
            .where(
                JobApplication.candidate_id == candidate.id,
                JobDrive.recruiter_id == user.id,
                JobDrive.is_demo.is_(bool(user.is_demo)),
            )
            .limit(1)
        )
        if has_application is not None:
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this candidate profile.",
    )


def authenticate_ws_token(token: str | None, db: Session) -> User | None:
    """Validate a WebSocket query token and return the User or None if missing/invalid."""
    if not token or not token.strip():
        return None
    try:
        payload = decode_access_token(token.strip())
    except jwt.PyJWTError:
        return None
    user_id = payload.get("sub")
    if not isinstance(user_id, str) or not user_id:
        return None
    return db.scalar(select(User).where(User.id == user_id))

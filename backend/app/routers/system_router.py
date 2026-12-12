"""System endpoints including admin-only API quota and usage telemetry."""
from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.db_models import User
from app.services.api_telemetry import api_telemetry
from app.services.auth_service import get_current_user

router = APIRouter()


def _get_admin_emails() -> set[str]:
    raw = os.getenv("ADMIN_EMAILS", "")
    return {
        email.strip().lower()
        for email in raw.split(",")
        if email and email.strip()
    }


@router.get("/api-telemetry")
def get_api_telemetry(
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Return process-wide API telemetry strictly for emails listed in ADMIN_EMAILS."""
    admin_emails = _get_admin_emails()
    user_email = (current_user.email or "").strip().lower()
    if not user_email or user_email not in admin_emails:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin authorization required to access API telemetry.",
        )
    return api_telemetry.get_snapshot()

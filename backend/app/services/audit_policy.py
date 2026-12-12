"""Helpers for loading recruiter AuditPolicy and computing dossier audit coverage."""
from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db_models import (
    AuditPolicy,
    JobDrive,
    VerifiedSkill,
    resolve_official_audit_scope,
)
from app.schemas.models import AuditCoveragePayload

__all__ = [
    "build_audit_coverage",
    "get_active_audit_policy",
    "get_or_create_scoped_audit_policy",
    "resolve_official_audit_scope",
]


def _get_global_default_policy(db: Session) -> AuditPolicy:
    """Return the global fallback AuditPolicy (id=1), seeding it idempotently if missing."""
    policy = db.get(AuditPolicy, 1)
    if policy is not None:
        return policy

    policy = db.scalar(
        select(AuditPolicy)
        .where(AuditPolicy.recruiter_id.is_(None), AuditPolicy.drive_id.is_(None))
        .order_by(AuditPolicy.id.asc())
    )
    if policy is not None:
        return policy

    policy = AuditPolicy(
        id=1,
        recruiter_id=None,
        drive_id=None,
        policy_name="Standard Forensic Audit",
        base_question_count=8,
        duration_minutes=15,
        auto_scale_to_claims=True,
        allow_practice_mode=True,
        trap_strictness="standard",
    )
    db.add(policy)
    try:
        db.commit()
        db.refresh(policy)
        return policy
    except IntegrityError:
        db.rollback()
        existing = db.get(AuditPolicy, 1)
        if existing is not None:
            return existing
        raise


def get_active_audit_policy(
    db: Session,
    recruiter_id: str | None = None,
    drive_id: str | None = None,
) -> AuditPolicy:
    """Resolve the active AuditPolicy by drive_id -> recruiter_id -> global default (id=1)."""
    resolved_recruiter_id = recruiter_id

    if drive_id:
        drive_policy = db.scalar(
            select(AuditPolicy)
            .where(AuditPolicy.drive_id == drive_id)
            .order_by(AuditPolicy.id.asc())
        )
        if drive_policy is not None:
            return drive_policy

        if not resolved_recruiter_id:
            resolved_recruiter_id = db.scalar(
                select(JobDrive.recruiter_id).where(JobDrive.id == drive_id)
            )

    if resolved_recruiter_id:
        recruiter_policy = db.scalar(
            select(AuditPolicy)
            .where(
                AuditPolicy.recruiter_id == resolved_recruiter_id,
                AuditPolicy.drive_id.is_(None),
            )
            .order_by(AuditPolicy.id.asc())
        )
        if recruiter_policy is not None:
            return recruiter_policy

    return _get_global_default_policy(db)


def get_or_create_scoped_audit_policy(
    db: Session,
    recruiter_id: str,
    drive_id: str | None = None,
) -> AuditPolicy:
    """Fetch or create a recruiter-scoped (or drive-scoped) AuditPolicy without mutating global id=1."""
    if drive_id:
        existing = db.scalar(
            select(AuditPolicy)
            .where(
                AuditPolicy.recruiter_id == recruiter_id,
                AuditPolicy.drive_id == drive_id,
            )
            .order_by(AuditPolicy.id.asc())
        )
        if existing is not None:
            return existing
        template = get_active_audit_policy(db, recruiter_id=recruiter_id)
    else:
        existing = db.scalar(
            select(AuditPolicy)
            .where(
                AuditPolicy.recruiter_id == recruiter_id,
                AuditPolicy.drive_id.is_(None),
            )
            .order_by(AuditPolicy.id.asc())
        )
        if existing is not None:
            return existing
        template = _get_global_default_policy(db)

    scoped = AuditPolicy(
        recruiter_id=recruiter_id,
        drive_id=drive_id,
        policy_name=template.policy_name,
        base_question_count=template.base_question_count,
        duration_minutes=template.duration_minutes,
        auto_scale_to_claims=template.auto_scale_to_claims,
        allow_practice_mode=template.allow_practice_mode,
        trap_strictness=getattr(template, "trap_strictness", "standard") or "standard",
    )
    db.add(scoped)
    db.flush()
    return scoped


def build_audit_coverage(
    policy: AuditPolicy | None,
    skills: Sequence[VerifiedSkill],
    official_questions_evaluated: int,
) -> AuditCoveragePayload:
    """Compute candidate audit coverage status against active recruiter policy."""
    evaluated = max(0, int(official_questions_evaluated))
    target = int(policy.base_question_count) if policy is not None else 8
    unverified_remaining = sum(1 for skill in skills if not skill.is_verified)

    if evaluated <= 0:
        status = "NOT_AUDITED"
    elif evaluated >= target or unverified_remaining == 0:
        status = "FULL_AUDIT"
    else:
        status = "PARTIAL_AUDIT"

    return AuditCoveragePayload(
        official_questions_evaluated=evaluated,
        policy_target_questions=target,
        unverified_skills_remaining=unverified_remaining,
        status=status,
    )

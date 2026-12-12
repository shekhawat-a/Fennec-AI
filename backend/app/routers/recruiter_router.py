"""Recruiter hiring decision and candidate lifecycle endpoints."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.db_models import Candidate, InterviewLog, JobApplication, JobDrive, User
from app.schemas.models import (
    AuditPolicyResponse,
    AuditPolicyUpdateRequest,
    CandidateDeleteResponse,
    RecruiterDecision,
    RecruiterDecisionRequest,
    RecruiterDecisionResponse,
)
from app.services.audit_policy import get_or_create_scoped_audit_policy
from app.services.auth_service import assert_candidate_access, require_roles

router = APIRouter()


def _map_decision_to_app_status(decision: RecruiterDecision) -> str:
    if decision == "SHORTLISTED":
        return "shortlisted"
    if decision == "REJECTED":
        return "rejected"
    return "applied"


@router.patch(
    "/candidates/{candidate_id}/decision",
    response_model=RecruiterDecisionResponse,
)
def update_candidate_decision(
    candidate_id: str,
    payload: RecruiterDecisionRequest,
    drive_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> RecruiterDecisionResponse:
    """Persist recruiter shortlist/reject/pending decision scoped to owned job drive applications."""
    candidate = db.scalar(select(Candidate).where(Candidate.id == candidate_id))
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    cleaned_drive_id = (drive_id or "").strip() or None
    if cleaned_drive_id is not None:
        drive = db.scalar(select(JobDrive).where(JobDrive.id == cleaned_drive_id))
        if drive is None:
            raise HTTPException(
                status_code=404, detail=f"Job drive '{cleaned_drive_id}' not found"
            )
        if drive.recruiter_id != current_user.id or bool(drive.is_demo) != bool(current_user.is_demo):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to update decisions for this job drive.",
            )

    app_stmt = (
        select(JobApplication)
        .join(JobDrive, JobApplication.drive_id == JobDrive.id)
        .where(
            JobApplication.candidate_id == candidate.id,
            JobDrive.recruiter_id == current_user.id,
            JobDrive.is_demo.is_(bool(current_user.is_demo)),
        )
    )
    if cleaned_drive_id is not None:
        app_stmt = app_stmt.where(JobDrive.id == cleaned_drive_id)

    applications = list(db.scalars(app_stmt).all())
    if cleaned_drive_id is not None and not applications:
        raise HTTPException(
            status_code=404,
            detail=f"Candidate '{candidate_id}' has not applied to drive '{cleaned_drive_id}'.",
        )

    mapped_status = _map_decision_to_app_status(payload.decision)
    for app_row in applications:
        app_row.status = mapped_status
        if "notes" in payload.model_fields_set:
            app_row.recruiter_notes = payload.notes

    db.commit()

    has_human_review = (
        db.scalar(
            select(InterviewLog.id)
            .where(
                InterviewLog.candidate_id == candidate_id,
                InterviewLog.verdict == "HUMAN_REVIEW",
            )
            .limit(1)
        )
        is not None
    )

    return RecruiterDecisionResponse(
        candidate_id=candidate.id,
        recruiter_decision=payload.decision,
        recruiter_notes=(
            payload.notes
            if "notes" in payload.model_fields_set
            else (applications[0].recruiter_notes if applications else None)
        ),
        reviewed_at=None,
        needs_human_review=bool(
            has_human_review and payload.decision == "PENDING"
        ),
    )


@router.delete(
    "/candidates/{candidate_id}",
    response_model=CandidateDeleteResponse,
)
def delete_candidate(
    candidate_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> CandidateDeleteResponse:
    """Permanently delete a candidate accessible to the recruiter and cascaded child records."""
    candidate = db.scalar(select(Candidate).where(Candidate.id == candidate_id))
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    shared_application = db.scalar(
        select(JobApplication.id)
        .join(JobDrive, JobApplication.drive_id == JobDrive.id)
        .where(
            JobApplication.candidate_id == candidate.id,
            or_(
                JobDrive.recruiter_id != current_user.id,
                JobDrive.is_demo.is_not(bool(current_user.is_demo)),
            ),
        )
        .limit(1)
    )
    if shared_application is not None:
        raise HTTPException(
            status_code=403,
            detail="This candidate is shared with another recruiter and cannot be deleted.",
        )

    db.delete(candidate)
    db.commit()
    return CandidateDeleteResponse(deleted=True, candidate_id=candidate_id)


@router.put(
    "/audit-policy",
    response_model=AuditPolicyResponse,
)
def update_audit_policy(
    payload: AuditPolicyUpdateRequest,
    drive_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> AuditPolicyResponse:
    """Update recruiter-scoped (or drive-scoped) forensic audit policy without affecting other recruiters."""
    resolved_drive_id = (payload.drive_id or drive_id or "").strip() or None
    if resolved_drive_id is not None:
        drive = db.scalar(select(JobDrive).where(JobDrive.id == resolved_drive_id))
        if drive is None:
            raise HTTPException(
                status_code=404, detail=f"Job drive '{resolved_drive_id}' not found"
            )
        if drive.recruiter_id != current_user.id or bool(drive.is_demo) != bool(current_user.is_demo):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to configure audit policy for this job drive.",
            )

    policy = get_or_create_scoped_audit_policy(
        db, recruiter_id=current_user.id, drive_id=resolved_drive_id
    )
    if payload.policy_name is not None:
        policy.policy_name = payload.policy_name
    if payload.base_question_count is not None:
        policy.base_question_count = payload.base_question_count
    if payload.duration_minutes is not None:
        policy.duration_minutes = payload.duration_minutes
    if payload.auto_scale_to_claims is not None:
        policy.auto_scale_to_claims = payload.auto_scale_to_claims
    if payload.allow_practice_mode is not None:
        policy.allow_practice_mode = payload.allow_practice_mode
    if payload.trap_strictness is not None:
        policy.trap_strictness = payload.trap_strictness

    policy.updated_by = current_user.email
    policy.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(policy)
    return AuditPolicyResponse.model_validate(policy)

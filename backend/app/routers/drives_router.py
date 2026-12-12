"""Multi-tenant recruiter job drive and student application endpoints."""
from __future__ import annotations

import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.db_models import Candidate, JobApplication, JobDrive, User
from app.schemas.models import (
    DriveApplicationUpdateRequest,
    DriveApplicationUpdateResponse,
    JobApplicationResponse,
    JobDriveApplyRequest,
    JobDriveCreateRequest,
    JobDriveResponse,
    JobDriveUpdateRequest,
    StudentApplicationItem,
)
from app.services.auth_service import require_roles

router = APIRouter()


def _generate_unique_invite_code(db: Session) -> str:
    """Generate a collision-free uppercase invite code like 'FNC-8F3A2C'."""
    for _ in range(16):
        code = f"FNC-{secrets.token_hex(3).upper()}"
        exists = db.scalar(
            select(JobDrive.id).where(func.upper(JobDrive.invite_code) == code).limit(1)
        )
        if exists is None:
            return code
    return f"FNC-{uuid.uuid4().hex[:8].upper()}"


def _drive_counts(db: Session, drive_ids: list[str]) -> dict[str, tuple[int, int]]:
    """Return {drive_id: (applicant_count, shortlisted_count)}."""
    if not drive_ids:
        return {}
    rows = db.execute(
        select(
            JobApplication.drive_id,
            func.count(JobApplication.id),
            func.coalesce(
                func.sum(
                    case(
                        (JobApplication.status == "shortlisted", 1),
                        else_=0,
                    )
                ),
                0,
            ),
        )
        .where(JobApplication.drive_id.in_(drive_ids))
        .group_by(JobApplication.drive_id)
    ).all()
    return {did: (int(total or 0), int(shortlisted or 0)) for did, total, shortlisted in rows}


def _to_drive_response(
    drive: JobDrive,
    applicant_count: int = 0,
    shortlisted_count: int = 0,
    already_applied: bool | None = None,
    application_status: str | None = None,
    applied_candidate_id: str | None = None,
) -> JobDriveResponse:
    return JobDriveResponse(
        id=drive.id,
        recruiter_id=drive.recruiter_id,
        company_name=drive.company_name,
        title=drive.title,
        description=drive.description,
        required_skills=list(drive.required_skills or []),
        invite_code=drive.invite_code,
        is_active=bool(drive.is_active),
        is_demo=bool(drive.is_demo),
        created_at=drive.created_at,
        applicant_count=applicant_count,
        shortlisted_count=shortlisted_count,
        already_applied=already_applied,
        application_status=application_status,
        applied_candidate_id=applied_candidate_id,
    )


@router.post("", response_model=JobDriveResponse, status_code=status.HTTP_201_CREATED)
def create_drive(
    payload: JobDriveCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> JobDriveResponse:
    """Create a new recruiter-owned JobDrive scoped to current_user.is_demo."""
    company_name = (
        payload.company_name
        or (current_user.organization or "").strip()
        or (current_user.full_name or "").strip()
        or "Partner Company"
    )

    if payload.invite_code:
        invite_code = payload.invite_code.strip().upper()
        conflict = db.scalar(
            select(JobDrive.id)
            .where(func.upper(JobDrive.invite_code) == invite_code)
            .limit(1)
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Invite code '{invite_code}' is already in use.",
            )
    else:
        invite_code = _generate_unique_invite_code(db)

    drive = JobDrive(
        id=f"DRV-{uuid.uuid4().hex[:10].upper()}",
        recruiter_id=current_user.id,
        company_name=company_name[:160],
        title=payload.title[:160],
        description=payload.description,
        required_skills=list(payload.required_skills),
        invite_code=invite_code,
        is_active=bool(payload.is_active),
        is_demo=bool(current_user.is_demo),
    )

    try:
        db.add(drive)
        db.commit()
        db.refresh(drive)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Failed to create job drive due to invite code conflict.",
        ) from exc

    return _to_drive_response(drive)


@router.get("", response_model=list[JobDriveResponse])
def list_drives(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> list[JobDriveResponse]:
    """List drives: recruiter sees own drives with counts; student sees active scope drives."""
    is_demo = bool(current_user.is_demo)

    if current_user.role == "recruiter":
        drives = db.scalars(
            select(JobDrive)
            .where(
                JobDrive.recruiter_id == current_user.id,
                JobDrive.is_demo.is_(is_demo),
            )
            .order_by(JobDrive.created_at.desc(), JobDrive.id.asc())
        ).all()
        counts = _drive_counts(db, [d.id for d in drives])
        return [
            _to_drive_response(
                d,
                applicant_count=counts.get(d.id, (0, 0))[0],
                shortlisted_count=counts.get(d.id, (0, 0))[1],
            )
            for d in drives
        ]

    # Student view: active drives in the same demo/live sandbox + application status
    drives = db.scalars(
        select(JobDrive)
        .where(
            JobDrive.is_active.is_(True),
            JobDrive.is_demo.is_(is_demo),
        )
        .order_by(JobDrive.created_at.desc(), JobDrive.id.asc())
    ).all()

    student_candidate_ids = list(
        db.scalars(
            select(Candidate.id).where(
                Candidate.owner_user_id == current_user.id,
                Candidate.is_demo.is_(is_demo),
            )
        ).all()
    )

    app_by_drive: dict[str, JobApplication] = {}
    if drives:
        drive_ids = [d.id for d in drives]
        cond = JobApplication.student_user_id == current_user.id
        if student_candidate_ids:
            cond = cond | JobApplication.candidate_id.in_(student_candidate_ids)
        apps = db.scalars(
            select(JobApplication)
            .where(JobApplication.drive_id.in_(drive_ids), cond)
            .order_by(JobApplication.applied_at.desc())
        ).all()
        for app_row in apps:
            if app_row.drive_id not in app_by_drive:
                app_by_drive[app_row.drive_id] = app_row

    return [
        _to_drive_response(
            d,
            already_applied=(d.id in app_by_drive),
            application_status=(app_by_drive[d.id].status if d.id in app_by_drive else None),
            applied_candidate_id=(
                app_by_drive[d.id].candidate_id if d.id in app_by_drive else None
            ),
        )
        for d in drives
    ]


@router.get("/my-applications", response_model=list[StudentApplicationItem])
def list_my_applications(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
) -> list[StudentApplicationItem]:
    """List all job drives the current student has applied to within their demo/live scope."""
    is_demo = bool(current_user.is_demo)
    student_candidate_ids = list(
        db.scalars(
            select(Candidate.id).where(
                Candidate.owner_user_id == current_user.id,
                Candidate.is_demo.is_(is_demo),
            )
        ).all()
    )
    ownership_filter = JobApplication.student_user_id == current_user.id
    if student_candidate_ids:
        ownership_filter = ownership_filter | JobApplication.candidate_id.in_(
            student_candidate_ids
        )

    rows = db.execute(
        select(JobApplication, JobDrive)
        .join(JobDrive, JobApplication.drive_id == JobDrive.id)
        .where(ownership_filter, JobDrive.is_demo.is_(is_demo))
        .order_by(JobApplication.applied_at.desc())
    ).all()

    return [
        StudentApplicationItem(
            application_id=app_row.id,
            drive_id=drive.id,
            candidate_id=app_row.candidate_id,
            company_name=drive.company_name,
            title=drive.title,
            description=drive.description,
            required_skills=list(drive.required_skills or []),
            invite_code=drive.invite_code,
            is_active=bool(drive.is_active),
            status=app_row.status,  # type: ignore[arg-type]
            applied_at=app_row.applied_at,
        )
        for app_row, drive in rows
    ]


@router.patch("/{drive_id}", response_model=JobDriveResponse)
def update_drive(
    drive_id: str,
    payload: JobDriveUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> JobDriveResponse:
    """Update title, company, description, required skills, or active status for an owned drive."""
    drive = db.scalar(select(JobDrive).where(JobDrive.id == drive_id))
    if drive is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job drive '{drive_id}' not found.",
        )
    if drive.recruiter_id != current_user.id or bool(drive.is_demo) != bool(current_user.is_demo):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to modify this job drive.",
        )

    if payload.title is not None:
        drive.title = payload.title[:160]
    if payload.company_name is not None:
        drive.company_name = payload.company_name[:160]
    if "description" in payload.model_fields_set:
        drive.description = payload.description
    if payload.required_skills is not None:
        drive.required_skills = list(payload.required_skills)
    if payload.is_active is not None:
        drive.is_active = bool(payload.is_active)

    db.commit()
    db.refresh(drive)
    counts = _drive_counts(db, [drive.id])
    return _to_drive_response(
        drive,
        applicant_count=counts.get(drive.id, (0, 0))[0],
        shortlisted_count=counts.get(drive.id, (0, 0))[1],
    )


@router.post("/apply", response_model=JobApplicationResponse)
def apply_to_drive(
    payload: JobDriveApplyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
) -> JobApplicationResponse:
    """Apply the student's candidate profile to an active JobDrive in the same sandbox."""
    if not payload.invite_code and not payload.drive_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either an invite_code or drive_id to apply.",
        )

    is_demo = bool(current_user.is_demo)

    if payload.candidate_id:
        candidate = db.scalar(
            select(Candidate).where(Candidate.id == payload.candidate_id)
        )
        if candidate is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Candidate '{payload.candidate_id}' not found.",
            )
        if candidate.owner_user_id != current_user.id or bool(candidate.is_demo) != is_demo:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to apply with this candidate profile.",
            )
    else:
        candidate = db.scalar(
            select(Candidate)
            .where(
                Candidate.owner_user_id == current_user.id,
                Candidate.is_demo.is_(is_demo),
            )
            .order_by(Candidate.created_at.desc(), Candidate.id.desc())
        )
        if candidate is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please upload a resume to create your candidate profile before applying to a job drive.",
            )

    if payload.invite_code:
        normalized_code = payload.invite_code.strip().upper()
        drive = db.scalar(
            select(JobDrive).where(
                func.upper(JobDrive.invite_code) == normalized_code,
                JobDrive.is_demo.is_(is_demo),
            )
        )
    else:
        drive = db.scalar(
            select(JobDrive).where(
                JobDrive.id == payload.drive_id,
                JobDrive.is_demo.is_(is_demo),
            )
        )

    if drive is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job drive not found or invite code is invalid.",
        )

    if not drive.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This job drive is currently closed and not accepting applications.",
        )

    existing = db.scalar(
        select(JobApplication).where(
            JobApplication.drive_id == drive.id,
            JobApplication.candidate_id == candidate.id,
        )
    )
    if existing is not None:
        return JobApplicationResponse(
            application_id=existing.id,
            drive_id=drive.id,
            candidate_id=candidate.id,
            student_user_id=existing.student_user_id,
            company_name=drive.company_name,
            title=drive.title,
            invite_code=drive.invite_code,
            status=existing.status,  # type: ignore[arg-type]
            applied_at=existing.applied_at,
            already_applied=True,
        )

    application = JobApplication(
        id=f"APP-{uuid.uuid4().hex[:10].upper()}",
        drive_id=drive.id,
        candidate_id=candidate.id,
        student_user_id=current_user.id,
        status="applied",
    )
    db.add(application)
    try:
        db.commit()
        db.refresh(application)
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(JobApplication).where(
                JobApplication.drive_id == drive.id,
                JobApplication.candidate_id == candidate.id,
            )
        )
        if existing is None:
            raise
        return JobApplicationResponse(
            application_id=existing.id,
            drive_id=drive.id,
            candidate_id=candidate.id,
            student_user_id=existing.student_user_id,
            company_name=drive.company_name,
            title=drive.title,
            invite_code=drive.invite_code,
            status=existing.status,  # type: ignore[arg-type]
            applied_at=existing.applied_at,
            already_applied=True,
        )

    return JobApplicationResponse(
        application_id=application.id,
        drive_id=drive.id,
        candidate_id=candidate.id,
        student_user_id=application.student_user_id,
        company_name=drive.company_name,
        title=drive.title,
        invite_code=drive.invite_code,
        status=application.status,  # type: ignore[arg-type]
        applied_at=application.applied_at,
        already_applied=False,
    )


@router.patch(
    "/{drive_id}/applications/{candidate_id}",
    response_model=DriveApplicationUpdateResponse,
)
def update_drive_application(
    drive_id: str,
    candidate_id: str,
    payload: DriveApplicationUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter")),
) -> DriveApplicationUpdateResponse:
    """Update per-drive application status and recruiter notes for an owned drive."""
    drive = db.scalar(select(JobDrive).where(JobDrive.id == drive_id))
    if drive is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job drive '{drive_id}' not found.",
        )
    if drive.recruiter_id != current_user.id or bool(drive.is_demo) != bool(current_user.is_demo):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to update applications for this job drive.",
        )

    application = db.scalar(
        select(JobApplication).where(
            JobApplication.drive_id == drive_id,
            JobApplication.candidate_id == candidate_id,
        )
    )
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Application for candidate '{candidate_id}' in drive '{drive_id}' not found.",
        )

    application.status = payload.status
    if "recruiter_notes" in payload.model_fields_set:
        application.recruiter_notes = payload.recruiter_notes

    db.commit()
    db.refresh(application)

    return DriveApplicationUpdateResponse(
        application_id=application.id,
        drive_id=application.drive_id,
        candidate_id=application.candidate_id,
        status=application.status,  # type: ignore[arg-type]
        recruiter_notes=application.recruiter_notes,
        applied_at=application.applied_at,
    )

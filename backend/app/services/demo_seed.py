"""Idempotent demo sandbox seeder for demo accounts, showcase candidates, and demo job drives."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db_models import (
    Candidate,
    InterviewSession,
    JobApplication,
    JobDrive,
    MarketCurriculumBenchmark,
    User,
)
from app.services.auth_service import hash_password, verify_password
from app.services.proctor_engine import compute_proctor_summary

DEMO_USERS: list[dict[str, str]] = [
    {
        "email": "student@skillproof.dev",
        "full_name": "Demo Student",
        "role": "student",
        "organization": "SkillProof State University",
        "password": "SkillProof123!",
    },
    {
        "email": "recruiter@skillproof.dev",
        "full_name": "Demo Recruiter",
        "role": "recruiter",
        "organization": "Apex Cloud Talent Partners",
        "password": "SkillProof123!",
    },
    {
        "email": "university@skillproof.dev",
        "full_name": "Demo Curriculum Dean",
        "role": "university",
        "organization": "SkillProof State University",
        "password": "SkillProof123!",
    },
]

DEMO_DRIVES: list[dict] = [
    {
        "invite_code": "APEX-AI26",
        "company_name": "Apex Cloud",
        "title": "Backend AI Engineer — Apex Cloud",
        "description": (
            "Build resilient LLM orchestration, RAG evaluation pipelines, "
            "and high-throughput Python/FastAPI backend services."
        ),
        "required_skills": ["Python", "FastAPI", "PostgreSQL", "LLMs & RAG", "Docker"],
    },
    {
        "invite_code": "APEX-FS26",
        "company_name": "Apex Cloud",
        "title": "Full-Stack Platform Intern — Apex Cloud",
        "description": (
            "Ship TypeScript and Next.js product interfaces backed by clean "
            "REST APIs and relational SQL schemas."
        ),
        "required_skills": ["TypeScript", "React", "Next.js", "SQL", "Git"],
    },
]

_LEGACY_SEEDED_BENCHMARK_NAMES: frozenset[str] = frozenset(
    {
        "Python",
        "FastAPI",
        "Java",
        "C++",
        "TypeScript",
        "React",
        "Next.js",
        "Node.js",
        "SQL",
        "PostgreSQL",
        "Docker",
        "Kubernetes",
        "Git",
        "PyTorch",
        "Machine Learning",
        "LLMs & RAG",
        "System Design",
        "REST APIs",
        "AWS",
        "CI/CD",
        "Data Structures & Algorithms",
        "Linux",
        "SOAP / XML Web Services",
        "jQuery",
        "Manual Waterfall Testing",
    }
)


def _map_candidate_decision_to_app_status(decision: str | None) -> str:
    cleaned = (decision or "PENDING").strip().upper()
    if cleaned == "SHORTLISTED":
        return "shortlisted"
    if cleaned == "REJECTED":
        return "rejected"
    return "applied"


def _prefers_fullstack_drive(candidate: Candidate, index: int) -> bool:
    role_lower = (candidate.target_role or "").lower()
    if any(tok in role_lower for tok in ("frontend", "full-stack", "fullstack", "react", "ui")):
        return True
    if any(tok in role_lower for tok in ("backend", "ai", "ml", "data", "cloud", "systems")):
        return False
    if candidate.dataset_source == "behavioral":
        return True
    return index % 2 == 1


def seed_demo_sandbox(db: Session) -> dict[str, int]:
    """Idempotently ensure demo users, showcase is_demo flags, and 2 demo recruiter drives exist."""
    created_users = 0
    updated_users = 0
    users_by_role: dict[str, User] = {}

    for entry in DEMO_USERS:
        email = entry["email"].strip().lower()
        existing = db.scalar(select(User).where(func.lower(User.email) == email))
        if existing is None:
            user = User(
                id=f"USR-{uuid.uuid4().hex[:12].upper()}",
                email=email,
                full_name=entry["full_name"],
                password_hash=hash_password(entry["password"]),
                role=entry["role"],
                organization=entry["organization"],
                is_demo=True,
            )
            db.add(user)
            db.flush()
            users_by_role[entry["role"]] = user
            created_users += 1
        else:
            changed = False
            for field in ("full_name", "role", "organization"):
                if getattr(existing, field) != entry[field]:
                    setattr(existing, field, entry[field])
                    changed = True
            if not existing.is_demo:
                existing.is_demo = True
                changed = True
            if not verify_password(entry["password"], existing.password_hash):
                existing.password_hash = hash_password(entry["password"])
                changed = True
            users_by_role[entry["role"]] = existing
            if changed:
                updated_users += 1

    demo_student = users_by_role["student"]
    demo_recruiter = users_by_role["recruiter"]

    # Mark all seeded showcase candidates (JDS/SDS or owned by demo student) as is_demo=True
    showcase_candidates = db.scalars(
        select(Candidate).where(
            (Candidate.dataset_source.in_(["technical", "behavioral"]))
            | (Candidate.owner_user_id == demo_student.id)
        )
    ).all()
    for cand in showcase_candidates:
        if not cand.is_demo:
            cand.is_demo = True

    # Migrate legacy seeded universal benchmarks to is_demo=True if no demo benchmarks exist yet
    demo_bench_count = int(
        db.scalar(
            select(func.count(MarketCurriculumBenchmark.id)).where(
                MarketCurriculumBenchmark.is_demo.is_(True)
            )
        )
        or 0
    )
    if demo_bench_count == 0:
        legacy_benchmarks = db.scalars(
            select(MarketCurriculumBenchmark).where(
                MarketCurriculumBenchmark.skill_name.in_(_LEGACY_SEEDED_BENCHMARK_NAMES),
                MarketCurriculumBenchmark.is_demo.is_(False),
            )
        ).all()
        for row in legacy_benchmarks:
            row.is_demo = True

    db.flush()

    # Upsert the 2 showcase Demo Drives owned by Demo Recruiter
    drives_by_code: dict[str, JobDrive] = {}
    for spec in DEMO_DRIVES:
        code = spec["invite_code"].upper()
        drive = db.scalar(
            select(JobDrive).where(func.upper(JobDrive.invite_code) == code)
        )
        if drive is None:
            drive = JobDrive(
                id=f"DRV-{uuid.uuid4().hex[:10].upper()}",
                recruiter_id=demo_recruiter.id,
                company_name=spec["company_name"],
                title=spec["title"],
                description=spec["description"],
                required_skills=list(spec["required_skills"]),
                invite_code=code,
                is_active=True,
                is_demo=True,
            )
            db.add(drive)
            db.flush()
        else:
            drive.recruiter_id = demo_recruiter.id
            drive.is_demo = True
        drives_by_code[code] = drive

    ai_drive = drives_by_code["APEX-AI26"]
    fs_drive = drives_by_code["APEX-FS26"]

    # Pre-link existing demo candidates not yet linked to any drive of the demo recruiter
    demo_candidates = db.scalars(
        select(Candidate)
        .where(Candidate.is_demo.is_(True))
        .order_by(Candidate.id.asc())
    ).all()

    linked_candidate_ids = set(
        db.scalars(
            select(JobApplication.candidate_id)
            .join(JobDrive, JobApplication.drive_id == JobDrive.id)
            .where(JobDrive.recruiter_id == demo_recruiter.id)
        ).all()
    )

    linked_count = 0
    unlinked = [c for c in demo_candidates if c.id not in linked_candidate_ids]
    for idx, cand in enumerate(unlinked):
        target_drive = fs_drive if _prefers_fullstack_drive(cand, idx) else ai_drive
        # Ensure at least one applicant goes to AI drive if unlinked has >= 2 and AI drive was skipped
        if len(unlinked) >= 2 and idx == 0:
            target_drive = ai_drive
        elif len(unlinked) >= 2 and idx == 1:
            target_drive = fs_drive

        db.add(
            JobApplication(
                id=f"APP-{uuid.uuid4().hex[:10].upper()}",
                drive_id=target_drive.id,
                candidate_id=cand.id,
                student_user_id=cand.owner_user_id,
                status=_map_candidate_decision_to_app_status(cand.recruiter_decision),
                recruiter_notes=cand.recruiter_notes,
            )
        )
        linked_count += 1

    # Seed backwards-compatible official InterviewSession proctoring timelines for showcase demo candidates
    showcase_demo = [
        c for c in demo_candidates if c.dataset_source in ("technical", "behavioral")
    ]
    if showcase_demo:
        existing_session_cids = set(
            db.scalars(
                select(InterviewSession.candidate_id).where(
                    InterviewSession.candidate_id.in_([c.id for c in showcase_demo]),
                    InterviewSession.session_mode == "official",
                )
            ).all()
        )
        now_utc = datetime.now(timezone.utc)
        for idx, cand in enumerate(showcase_demo):
            if cand.id in existing_session_cids:
                continue
            if idx == 1:
                sample_events = [
                    {
                        "code": "GAZE_DEVIATION",
                        "severity": "low",
                        "timestamp_sec": 44,
                        "duration_ms": 4200,
                        "question_index": 2,
                        "detail": "Sustained off-screen gaze detected during technical explanation.",
                    },
                    {
                        "code": "TAB_SWITCHED",
                        "severity": "high",
                        "timestamp_sec": 118,
                        "duration_ms": 1800,
                        "question_index": 4,
                        "detail": "Browser tab visibility lost during live interrogation.",
                    },
                ]
            else:
                sample_events = []
            summary = compute_proctor_summary(sample_events)
            db.add(
                InterviewSession(
                    id=f"SESS-DEMO-{cand.id}",
                    candidate_id=cand.id,
                    drive_id=None,
                    interview_type=(
                        "behavioral" if cand.dataset_source == "behavioral" else "technical"
                    ),
                    session_mode="official",
                    status="completed",
                    total_questions=8,
                    questions_completed=8,
                    proctor_events=sample_events,
                    proctor_integrity_score=float(summary["integrity_score"]),
                    proctor_summary=summary,
                    completed_at=now_utc,
                )
            )

    db.commit()
    return {
        "created_users": created_users,
        "updated_users": updated_users,
        "linked_applications": linked_count,
    }

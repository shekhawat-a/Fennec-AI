"""Recruiter dashboard endpoints backed by Neon PostgreSQL."""
import json
import logging
import os
import re
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from google import genai
from google.genai import types
from groq import Groq
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.db_models import (
    AuditPolicy,
    Candidate,
    InterviewLog,
    InterviewSession,
    JobApplication,
    JobDrive,
    MarketCurriculumBenchmark,
    User,
    VerifiedSkill,
)
from app.schemas.models import (
    AuditCoveragePayload,
    CandidateDetailResponse,
    CandidateSuitability,
    CurriculumGapItem,
    CurriculumGapSummary,
    GraphLink,
    GraphNode,
    InterviewLogItem,
    PersonalityTraitItem,
    ProposalExportRequest,
    ProposalExportResponse,
    PublicStatsResponse,
    RecruiterDecision,
    SkillGapResponse,
    SkillGraphResponse,
    SkillStatus,
    UniversityCurriculumGapResponse,
    VerifiedSkillItem,
)
from app.services.audit_policy import build_audit_coverage, get_active_audit_policy
from app.services.auth_service import assert_candidate_access, require_roles
from app.services.gemini_router import call_gemini_with_resilience_sync
from app.services.proctor_engine import (
    build_recruiter_proctor_payload,
    select_latest_official_session,
)
from app.services.resume_parser import GROQ_MODELS

router = APIRouter()
logger = logging.getLogger(__name__)

STRENGTH_THRESHOLD = 3.5


def _clamp_score(value: float | None, default: float = 0.0) -> float:
    raw = default if value is None else float(value)
    return round(min(100.0, max(0.0, raw)), 2)


def _parse_claimed_projects(raw_json: str | None) -> list[dict[str, Any]]:
    """Safely parse claimed_projects_json into a list of project dictionaries."""
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
    except (json.JSONDecodeError, TypeError):
        return []
    if not isinstance(parsed, list):
        return []
    return [item for item in parsed if isinstance(item, dict)]


def _normalize_recruiter_decision(value: str | None) -> RecruiterDecision:
    cleaned = (value or "PENDING").strip().upper()
    if cleaned == "SHORTLISTED":
        return "SHORTLISTED"
    if cleaned == "REJECTED":
        return "REJECTED"
    return "PENDING"


def _map_app_status_to_decision(status_val: str | None) -> RecruiterDecision:
    cleaned = (status_val or "applied").strip().lower()
    if cleaned in ("shortlisted", "hired"):
        return "SHORTLISTED"
    if cleaned == "rejected":
        return "REJECTED"
    return "PENDING"


def _build_summary_fields(
    candidate: Candidate,
    has_human_review_override: bool | None = None,
    policy: AuditPolicy | None = None,
    official_questions_evaluated: int | None = None,
    application: JobApplication | None = None,
    drive: JobDrive | None = None,
    proctor_integrity_score: float | None = None,
    proctor_verdict: str | None = None,
    terminated_for_malpractice: bool = False,
    proctor_alert_count: int | None = None,
) -> dict[str, Any]:
    strengths = [
        skill.skill_name
        for skill in candidate.skills
        if skill.is_verified and skill.score >= STRENGTH_THRESHOLD
    ]
    weaknesses = [
        skill.skill_name
        for skill in candidate.skills
        if skill.is_verified and skill.score < STRENGTH_THRESHOLD
    ]
    verified_skill_count = sum(1 for skill in candidate.skills if skill.is_verified)
    claimed_skill_count = sum(1 for skill in candidate.skills if not skill.is_verified)
    if application is not None:
        recruiter_decision = _map_app_status_to_decision(application.status)
        recruiter_notes = application.recruiter_notes
        reviewed_at = None
        application_status: str | None = application.status
        applied_drive_id: str | None = drive.id if drive is not None else application.drive_id
        applied_drive_title: str | None = drive.title if drive is not None else None
    else:
        recruiter_decision = _normalize_recruiter_decision(candidate.recruiter_decision)
        recruiter_notes = candidate.recruiter_notes
        reviewed_at = candidate.reviewed_at
        application_status = None
        applied_drive_id = None
        applied_drive_title = None
    has_human_review = (
        has_human_review_override
        if has_human_review_override is not None
        else any(
            (log.verdict or "").strip().upper() == "HUMAN_REVIEW"
            for log in candidate.interviews
        )
    )
    needs_human_review = bool(has_human_review and recruiter_decision == "PENDING")
    official_count = (
        official_questions_evaluated
        if official_questions_evaluated is not None
        else sum(
            1
            for log in candidate.interviews
            if (log.verdict or "").strip().upper() != "FOLLOW_UP"
        )
    )
    audit_coverage: AuditCoveragePayload = build_audit_coverage(
        policy=policy,
        skills=candidate.skills,
        official_questions_evaluated=official_count,
    )

    return {
        "candidate_id": candidate.id,
        "name": candidate.name,
        "dataset_source": candidate.dataset_source,
        "target_role": candidate.target_role,
        "github_username": candidate.github_username,
        "suitability_score": _clamp_score(candidate.suitability_score, default=0.0),
        "authenticity_score": _clamp_score(candidate.authenticity_score, default=100.0),
        "strengths": strengths,
        "weaknesses": weaknesses,
        "verified_skill_count": verified_skill_count,
        "claimed_skill_count": claimed_skill_count,
        "recruiter_decision": recruiter_decision,
        "recruiter_notes": recruiter_notes,
        "reviewed_at": reviewed_at,
        "needs_human_review": needs_human_review,
        "audit_coverage": audit_coverage,
        "application_status": application_status,
        "applied_drive_id": applied_drive_id,
        "applied_drive_title": applied_drive_title,
        "proctor_integrity_score": proctor_integrity_score,
        "proctor_verdict": proctor_verdict,
        "terminated_for_malpractice": terminated_for_malpractice,
        "proctor_alert_count": proctor_alert_count,
    }


@router.get("/public-stats", response_model=PublicStatsResponse)
def get_public_stats(db: Session = Depends(get_db)) -> PublicStatsResponse:
    """Return aggregate platform statistics without exposing any candidate PII."""
    total_candidates = int(db.scalar(select(func.count(Candidate.id))) or 0)
    total_benchmarks = int(
        db.scalar(select(func.count(MarketCurriculumBenchmark.id))) or 0
    )
    verified_skills_count = int(
        db.scalar(
            select(func.count(VerifiedSkill.id)).where(VerifiedSkill.is_verified.is_(True))
        )
        or 0
    )
    return PublicStatsResponse(
        total_candidates=total_candidates,
        total_benchmarks=total_benchmarks,
        verified_skills_count=verified_skills_count,
    )


@router.get("/candidates", response_model=list[CandidateSuitability])
def list_candidates(
    search: str | None = Query(default=None),
    skill: str | None = Query(default=None),
    min_score: float | None = Query(default=None, ge=0, le=100),
    min_authenticity: float | None = Query(default=None, ge=0, le=100),
    dataset_source: Literal["technical", "behavioral", "resume_upload"] | None = Query(
        default=None
    ),
    drive_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> list[CandidateSuitability]:
    """List candidates strictly scoped by sandbox (is_demo) and recruiter drive ownership."""
    is_demo = bool(current_user.is_demo)
    cleaned_drive_id = (drive_id or "").strip() or None

    def _apply_candidate_filters(stmt):
        stmt = stmt.where(Candidate.is_demo.is_(is_demo))
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    Candidate.id.ilike(pattern),
                    Candidate.name.ilike(pattern),
                    Candidate.target_role.ilike(pattern),
                    Candidate.github_username.ilike(pattern),
                )
            )
        if skill and skill.strip():
            skill_pattern = f"%{skill.strip()}%"
            stmt = stmt.where(
                Candidate.skills.any(VerifiedSkill.skill_name.ilike(skill_pattern))
            )
        if min_score is not None:
            stmt = stmt.where(Candidate.suitability_score >= min_score)
        if min_authenticity is not None:
            stmt = stmt.where(Candidate.authenticity_score >= min_authenticity)
        if dataset_source is not None:
            stmt = stmt.where(Candidate.dataset_source == dataset_source)
        return stmt

    candidates: list[Candidate] = []
    app_map: dict[str, tuple[JobApplication, JobDrive]] = {}

    if current_user.role == "recruiter":
        if cleaned_drive_id is not None:
            target_drive = db.scalar(
                select(JobDrive).where(JobDrive.id == cleaned_drive_id)
            )
            if target_drive is None:
                raise HTTPException(
                    status_code=404, detail=f"Job drive '{cleaned_drive_id}' not found"
                )
            if (
                target_drive.recruiter_id != current_user.id
                or bool(target_drive.is_demo) != is_demo
            ):
                raise HTTPException(
                    status_code=403,
                    detail="You do not have permission to access this job drive.",
                )

        stmt = (
            select(Candidate, JobApplication, JobDrive)
            .join(JobApplication, JobApplication.candidate_id == Candidate.id)
            .join(JobDrive, JobApplication.drive_id == JobDrive.id)
            .options(selectinload(Candidate.skills))
            .where(
                JobDrive.recruiter_id == current_user.id,
                JobDrive.is_demo.is_(is_demo),
            )
        )
        if cleaned_drive_id is not None:
            stmt = stmt.where(JobDrive.id == cleaned_drive_id)
        stmt = _apply_candidate_filters(stmt).order_by(
            Candidate.suitability_score.desc(),
            Candidate.id.asc(),
            JobApplication.applied_at.desc(),
        )
        rows = db.execute(stmt).all()
        seen_candidate_ids: set[str] = set()
        for cand, app_row, drive_row in rows:
            if cand.id in seen_candidate_ids:
                continue
            seen_candidate_ids.add(cand.id)
            candidates.append(cand)
            app_map[cand.id] = (app_row, drive_row)
            if len(candidates) >= limit:
                break

        policy = get_active_audit_policy(
            db, recruiter_id=current_user.id, drive_id=cleaned_drive_id
        )
    else:
        stmt = (
            select(Candidate)
            .options(selectinload(Candidate.skills))
            .where(Candidate.owner_user_id == current_user.id)
        )
        stmt = (
            _apply_candidate_filters(stmt)
            .order_by(Candidate.suitability_score.desc(), Candidate.id.asc())
            .limit(limit)
        )
        candidates = list(db.scalars(stmt).all())
        policy = get_active_audit_policy(db)

    candidate_ids = [c.id for c in candidates]
    human_review_ids: set[str] = set()
    official_counts_map: dict[str, int] = {}
    proctor_by_candidate: dict[str, dict[str, Any]] = {}
    if candidate_ids:
        human_review_ids = set(
            db.scalars(
                select(InterviewLog.candidate_id)
                .where(
                    InterviewLog.candidate_id.in_(candidate_ids),
                    InterviewLog.verdict == "HUMAN_REVIEW",
                )
                .distinct()
            ).all()
        )
        count_rows = db.execute(
            select(InterviewLog.candidate_id, func.count(InterviewLog.id))
            .where(
                InterviewLog.candidate_id.in_(candidate_ids),
                InterviewLog.verdict != "FOLLOW_UP",
            )
            .group_by(InterviewLog.candidate_id)
        ).all()
        official_counts_map = {cid: int(cnt or 0) for cid, cnt in count_rows}
        if current_user.role == "recruiter":
            session_stmt = select(InterviewSession).where(
                InterviewSession.candidate_id.in_(candidate_ids),
                InterviewSession.session_mode == "official",
            )
            if cleaned_drive_id is not None:
                session_stmt = session_stmt.where(
                    InterviewSession.drive_id == cleaned_drive_id
                )
            else:
                owned_drive_ids = select(JobDrive.id).where(
                    JobDrive.recruiter_id == current_user.id,
                    JobDrive.is_demo.is_(is_demo),
                )
                session_stmt = session_stmt.where(
                    InterviewSession.drive_id.in_(owned_drive_ids)
                )
            session_rows = list(db.scalars(session_stmt).all())
            grouped_sessions: dict[str, list[InterviewSession]] = {}
            for sess in session_rows:
                grouped_sessions.setdefault(sess.candidate_id, []).append(sess)
            for cid, sess_list in grouped_sessions.items():
                latest_sess = select_latest_official_session(
                    sess_list, preferred_drive_id=cleaned_drive_id
                )
                if latest_sess is not None:
                    proctor_by_candidate[cid] = build_recruiter_proctor_payload(
                        latest_sess.proctor_events,
                        stored_score=latest_sess.proctor_integrity_score,
                        stored_summary=latest_sess.proctor_summary,
                        terminated_for_malpractice=bool(
                            getattr(latest_sess, "terminated_for_malpractice", False)
                        ),
                        termination_reason=getattr(latest_sess, "termination_reason", None),
                    )
    return [
        CandidateSuitability(
            **_build_summary_fields(
                c,
                has_human_review_override=(c.id in human_review_ids),
                policy=policy,
                official_questions_evaluated=official_counts_map.get(c.id, 0),
                application=app_map[c.id][0] if c.id in app_map else None,
                drive=app_map[c.id][1] if c.id in app_map else None,
                proctor_integrity_score=(
                    proctor_by_candidate[c.id]["proctor_integrity_score"]
                    if c.id in proctor_by_candidate
                    else None
                ),
                proctor_verdict=(
                    proctor_by_candidate[c.id]["proctor_verdict"]
                    if c.id in proctor_by_candidate
                    else None
                ),
                terminated_for_malpractice=(
                    proctor_by_candidate[c.id]["terminated_for_malpractice"]
                    if c.id in proctor_by_candidate
                    else False
                ),
                proctor_alert_count=(
                    proctor_by_candidate[c.id]["proctor_alert_count"]
                    if c.id in proctor_by_candidate
                    else None
                ),
            )
        )
        for c in candidates
    ]


@router.get("/candidate/{candidate_id}", response_model=CandidateDetailResponse)
def get_candidate(
    candidate_id: str,
    drive_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> CandidateDetailResponse:
    """Fetch a single candidate profile with eager-loaded skills, traits, and logs."""
    stmt = (
        select(Candidate)
        .options(
            selectinload(Candidate.skills),
            selectinload(Candidate.traits),
            selectinload(Candidate.interviews),
        )
        .where(Candidate.id == candidate_id)
    )
    candidate = db.scalar(stmt)
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    matched_app: JobApplication | None = None
    matched_drive: JobDrive | None = None
    proctor_data: dict[str, Any] = {
        "proctor_integrity_score": None,
        "proctor_verdict": None,
        "proctor_summary": None,
        "proctor_events": [],
        "terminated_for_malpractice": False,
        "termination_reason": None,
        "proctor_alert_count": None,
    }
    if current_user.role == "recruiter":
        cleaned_drive_id = (drive_id or "").strip() or None
        if cleaned_drive_id is not None:
            target_drive = db.scalar(
                select(JobDrive).where(JobDrive.id == cleaned_drive_id)
            )
            if target_drive is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Job drive '{cleaned_drive_id}' not found",
                )
            if (
                target_drive.recruiter_id != current_user.id
                or bool(target_drive.is_demo) != bool(current_user.is_demo)
            ):
                raise HTTPException(
                    status_code=403,
                    detail="You do not have permission to access this job drive.",
                )
        app_stmt = (
            select(JobApplication, JobDrive)
            .join(JobDrive, JobApplication.drive_id == JobDrive.id)
            .where(
                JobApplication.candidate_id == candidate.id,
                JobDrive.recruiter_id == current_user.id,
                JobDrive.is_demo.is_(bool(current_user.is_demo)),
            )
            .order_by(JobApplication.applied_at.desc())
        )
        if cleaned_drive_id is not None:
            app_stmt = app_stmt.where(JobDrive.id == cleaned_drive_id)
        app_pair = db.execute(app_stmt.limit(1)).first()
        if cleaned_drive_id is not None and app_pair is None:
            raise HTTPException(
                status_code=404,
                detail=f"Candidate '{candidate.id}' has not applied to drive '{cleaned_drive_id}'.",
            )
        if app_pair is not None:
            matched_app, matched_drive = app_pair
        resolved_drive_id = (
            matched_drive.id if matched_drive is not None else cleaned_drive_id
        )
        policy = get_active_audit_policy(
            db,
            recruiter_id=current_user.id,
            drive_id=resolved_drive_id,
        )
        session_stmt = select(InterviewSession).where(
            InterviewSession.candidate_id == candidate.id,
            InterviewSession.session_mode == "official",
        )
        if resolved_drive_id is not None:
            session_stmt = session_stmt.where(
                InterviewSession.drive_id == resolved_drive_id
            )
        else:
            owned_drive_ids = select(JobDrive.id).where(
                JobDrive.recruiter_id == current_user.id,
                JobDrive.is_demo.is_(bool(current_user.is_demo)),
            )
            session_stmt = session_stmt.where(
                InterviewSession.drive_id.in_(owned_drive_ids)
            )
        official_sessions = list(db.scalars(session_stmt).all())
        latest_session = select_latest_official_session(
            official_sessions, preferred_drive_id=resolved_drive_id
        )
        if latest_session is not None:
            proctor_data = build_recruiter_proctor_payload(
                latest_session.proctor_events,
                stored_score=latest_session.proctor_integrity_score,
                stored_summary=latest_session.proctor_summary,
                terminated_for_malpractice=bool(
                    getattr(latest_session, "terminated_for_malpractice", False)
                ),
                termination_reason=getattr(latest_session, "termination_reason", None),
            )
    else:
        policy = get_active_audit_policy(db)

    sorted_skills = sorted(
        candidate.skills, key=lambda s: (-s.score, s.skill_name.lower())
    )
    sorted_traits = sorted(candidate.traits, key=lambda t: t.trait_name.lower())
    sorted_interviews = sorted(
        candidate.interviews, key=lambda i: (i.created_at, i.id)
    )

    return CandidateDetailResponse(
        **_build_summary_fields(
            candidate,
            policy=policy,
            application=matched_app,
            drive=matched_drive,
            proctor_integrity_score=proctor_data["proctor_integrity_score"],
            proctor_verdict=proctor_data["proctor_verdict"],
            terminated_for_malpractice=proctor_data["terminated_for_malpractice"],
            proctor_alert_count=proctor_data["proctor_alert_count"],
        ),
        termination_reason=proctor_data["termination_reason"],
        proctor_summary=proctor_data["proctor_summary"],
        proctor_events=proctor_data["proctor_events"],
        resume_summary=candidate.resume_summary,
        claimed_projects=_parse_claimed_projects(candidate.claimed_projects_json),
        skills=[
            VerifiedSkillItem(
                skill_name=s.skill_name,
                category=s.category,
                score=s.score,
                source=s.source,
                is_verified=s.is_verified,
                proof_url=s.proof_url,
                commit_summary=s.commit_summary,
            )
            for s in sorted_skills
        ],
        traits=[
            PersonalityTraitItem(trait_name=t.trait_name, score=t.score)
            for t in sorted_traits
        ],
        interviews=[
            InterviewLogItem(
                id=log.id,
                interview_type=log.interview_type,
                question_text=log.question_text,
                is_trap=log.is_trap,
                candidate_answer=log.candidate_answer,
                attempt_number=log.attempt_number,
                verdict=log.verdict,
                reasoning=log.reasoning,
                created_at=log.created_at,
            )
            for log in sorted_interviews
        ],
    )


@router.get("/gap/{candidate_id}", response_model=SkillGapResponse)
def get_skill_gap(
    candidate_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> SkillGapResponse:
    """Compare candidate skills against market benchmarks via SQL LEFT OUTER JOIN."""
    candidate = db.scalar(select(Candidate).where(Candidate.id == candidate_id))
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    stmt = (
        select(VerifiedSkill, MarketCurriculumBenchmark)
        .outerjoin(
            MarketCurriculumBenchmark,
            (
                func.lower(VerifiedSkill.skill_name)
                == func.lower(MarketCurriculumBenchmark.skill_name)
            )
            & (MarketCurriculumBenchmark.is_demo.is_(bool(candidate.is_demo))),
        )
        .where(VerifiedSkill.candidate_id == candidate_id)
        .order_by(VerifiedSkill.score.desc(), VerifiedSkill.skill_name.asc())
    )
    rows = db.execute(stmt).all()

    skills: list[SkillStatus] = []
    for skill_row, benchmark_row in rows:
        if not skill_row.is_verified:
            status: Literal["verified_strength", "unverified_claim", "skill_gap"] = (
                "unverified_claim"
            )
        elif skill_row.score >= STRENGTH_THRESHOLD:
            status = "verified_strength"
        else:
            status = "skill_gap"

        benchmark_matched = benchmark_row is not None
        market_demand = benchmark_row.market_demand if benchmark_matched else 50
        in_syllabus = benchmark_row.in_syllabus if benchmark_matched else None

        skills.append(
            SkillStatus(
                skill=skill_row.skill_name,
                category=skill_row.category,
                score=skill_row.score,
                status=status,
                is_verified=skill_row.is_verified,
                market_demand=market_demand,
                in_syllabus=in_syllabus,
                benchmark_matched=benchmark_matched,
            )
        )

    return SkillGapResponse(
        candidate_id=candidate.id,
        target_role=candidate.target_role,
        skills=skills,
    )


@router.get("/graph/{candidate_id}", response_model=SkillGraphResponse)
def get_skill_graph(
    candidate_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> SkillGraphResponse:
    """Return 3D force-graph nodes and links for a candidate's skills and projects."""
    stmt = (
        select(Candidate)
        .options(selectinload(Candidate.skills))
        .where(Candidate.id == candidate_id)
    )
    candidate = db.scalar(stmt)
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    cand_node_id = f"cand:{candidate.id}"
    nodes: list[GraphNode] = [
        GraphNode(
            id=cand_node_id,
            label=candidate.name,
            group="candidate",
            val=18.0,
            color="#38bdf8",
            description=candidate.resume_summary,
        )
    ]
    links: list[GraphLink] = []

    category_node_ids: dict[str, str] = {}
    skill_lookup: dict[str, str] = {}

    for skill in sorted(candidate.skills, key=lambda s: (-s.score, s.skill_name.lower())):
        raw_cat = (skill.category or "General").strip() or "General"
        norm_cat = re.sub(r"[^a-z0-9]+", "_", raw_cat.lower()).strip("_") or "general"

        if norm_cat not in category_node_ids:
            cat_node_id = f"cat:{norm_cat}"
            category_node_ids[norm_cat] = cat_node_id
            nodes.append(
                GraphNode(
                    id=cat_node_id,
                    label=raw_cat,
                    group="category",
                    val=10.0,
                    color="#818cf8",
                    category=raw_cat,
                )
            )
            links.append(
                GraphLink(
                    source=cand_node_id,
                    target=cat_node_id,
                    relation="has_category",
                    strength=1.2,
                )
            )
        else:
            cat_node_id = category_node_ids[norm_cat]

        skill_node_id = f"skill:{skill.id}"
        skill_lookup[skill.skill_name.strip().lower()] = skill_node_id
        nodes.append(
            GraphNode(
                id=skill_node_id,
                label=skill.skill_name,
                group="skill",
                val=round(4.0 + (skill.score * 2.0), 2),
                color="#10b981" if skill.is_verified else "#f59e0b",
                category=raw_cat,
                score=skill.score,
                is_verified=skill.is_verified,
                source=skill.source,
                proof_url=skill.proof_url,
                commit_summary=skill.commit_summary,
            )
        )
        links.append(
            GraphLink(
                source=cat_node_id,
                target=skill_node_id,
                relation="has_skill",
                strength=round(max(0.5, skill.score / 2.5), 2),
            )
        )

    claimed_projects = _parse_claimed_projects(candidate.claimed_projects_json)
    for idx, proj in enumerate(claimed_projects):
        proj_title = str(proj.get("title") or f"Project {idx + 1}").strip()
        proj_desc = str(proj.get("description") or "").strip() or None
        proj_node_id = f"proj:{idx}"
        nodes.append(
            GraphNode(
                id=proj_node_id,
                label=proj_title,
                group="project",
                val=8.0,
                color="#a855f7",
                description=proj_desc,
            )
        )

        raw_stack = proj.get("tech_stack")
        tech_items = raw_stack if isinstance(raw_stack, list) else []
        matched_skill_ids: list[str] = []
        seen_skill_ids: set[str] = set()
        for tech in tech_items:
            if not isinstance(tech, str):
                continue
            skill_id = skill_lookup.get(tech.strip().lower())
            if skill_id and skill_id not in seen_skill_ids:
                seen_skill_ids.add(skill_id)
                matched_skill_ids.append(skill_id)

        if matched_skill_ids:
            for skill_id in matched_skill_ids:
                links.append(
                    GraphLink(
                        source=skill_id,
                        target=proj_node_id,
                        relation="used_in_project",
                        strength=0.9,
                    )
                )
        else:
            links.append(
                GraphLink(
                    source=cand_node_id,
                    target=proj_node_id,
                    relation="built_project",
                    strength=0.8,
                )
            )

    verified_count = sum(1 for s in candidate.skills if s.is_verified)
    unverified_count = sum(1 for s in candidate.skills if not s.is_verified)

    return SkillGraphResponse(
        candidate_id=candidate.id,
        candidate_name=candidate.name,
        target_role=candidate.target_role,
        verified_count=verified_count,
        unverified_count=unverified_count,
        nodes=nodes,
        links=links,
    )


def _compute_curriculum_gap(
    db: Session,
    target_role: str | None = None,
    category: str | None = None,
    is_demo: bool = False,
) -> UniversityCurriculumGapResponse:
    """Aggregate benchmark demand vs. syllabus coverage vs. verified student skills within sandbox."""
    total_candidates = int(
        db.scalar(
            select(func.count(Candidate.id)).where(Candidate.is_demo.is_(is_demo))
        )
        or 0
    )

    scoped_skills_sq = (
        select(
            VerifiedSkill.skill_name.label("skill_name"),
            VerifiedSkill.score.label("score"),
            VerifiedSkill.is_verified.label("is_verified"),
            VerifiedSkill.candidate_id.label("candidate_id"),
        )
        .join(Candidate, VerifiedSkill.candidate_id == Candidate.id)
        .where(Candidate.is_demo.is_(is_demo))
        .subquery()
    )

    avg_all_expr = func.coalesce(func.avg(scoped_skills_sq.c.score), 0.0)
    avg_verified_expr = func.coalesce(
        func.avg(
            case(
                (scoped_skills_sq.c.is_verified.is_(True), scoped_skills_sq.c.score),
                else_=None,
            )
        ),
        0.0,
    )
    total_students_expr = func.count(func.distinct(scoped_skills_sq.c.candidate_id))
    verified_students_expr = func.count(
        func.distinct(
            case(
                (scoped_skills_sq.c.is_verified.is_(True), scoped_skills_sq.c.candidate_id),
                else_=None,
            )
        )
    )

    stmt = (
        select(
            MarketCurriculumBenchmark,
            avg_all_expr.label("avg_student_score"),
            avg_verified_expr.label("avg_verified_score"),
            total_students_expr.label("total_student_count"),
            verified_students_expr.label("verified_student_count"),
        )
        .outerjoin(
            scoped_skills_sq,
            func.lower(MarketCurriculumBenchmark.skill_name)
            == func.lower(scoped_skills_sq.c.skill_name),
        )
        .where(MarketCurriculumBenchmark.is_demo.is_(is_demo))
        .group_by(MarketCurriculumBenchmark.id)
    )

    if target_role and target_role.strip():
        stmt = stmt.where(
            MarketCurriculumBenchmark.target_role.ilike(f"%{target_role.strip()}%")
        )
    if category and category.strip():
        stmt = stmt.where(
            MarketCurriculumBenchmark.category.ilike(f"%{category.strip()}%")
        )

    rows = db.execute(stmt).all()

    items: list[CurriculumGapItem] = []
    for bench, avg_all, avg_verified, total_cnt, verified_cnt in rows:
        avg_all_val = round(float(avg_all or 0.0), 2)
        avg_verified_val = round(float(avg_verified or 0.0), 2)
        gap_score = round(max(0.0, bench.market_demand - (avg_verified_val * 20.0)), 1)

        if bench.in_syllabus and bench.market_demand < 45:
            gap_status: Literal["critical_gap", "outdated_topic", "aligned"] = (
                "outdated_topic"
            )
        elif bench.market_demand >= 75 and (
            not bench.in_syllabus or avg_verified_val < 3.0
        ):
            gap_status = "critical_gap"
        else:
            gap_status = "aligned"

        items.append(
            CurriculumGapItem(
                skill_name=bench.skill_name,
                category=bench.category,
                target_role=bench.target_role,
                market_demand=bench.market_demand,
                in_syllabus=bench.in_syllabus,
                syllabus_topic=bench.syllabus_topic,
                avg_student_score=avg_all_val,
                avg_verified_score=avg_verified_val,
                total_student_count=int(total_cnt or 0),
                verified_student_count=int(verified_cnt or 0),
                gap_score=gap_score,
                gap_status=gap_status,
            )
        )

    def _priority_sort_key(item: CurriculumGapItem) -> tuple[int, int, str]:
        if item.gap_status == "critical_gap":
            return (0, -item.market_demand, item.skill_name.lower())
        if item.gap_status == "outdated_topic":
            return (1, item.market_demand, item.skill_name.lower())
        return (2, -item.market_demand, item.skill_name.lower())

    items.sort(key=_priority_sort_key)

    critical_gaps_count = sum(1 for i in items if i.gap_status == "critical_gap")
    outdated_topics_count = sum(1 for i in items if i.gap_status == "outdated_topic")
    aligned_count = sum(1 for i in items if i.gap_status == "aligned")

    high_demand_items = [i for i in items if i.market_demand >= 70]
    if high_demand_items:
        avg_verified_readiness = round(
            min(
                100.0,
                max(
                    0.0,
                    sum(i.avg_verified_score * 20.0 for i in high_demand_items)
                    / len(high_demand_items),
                ),
            ),
            2,
        )
    else:
        avg_verified_readiness = 0.0

    unbench_stmt = (
        select(VerifiedSkill.skill_name)
        .join(Candidate, VerifiedSkill.candidate_id == Candidate.id)
        .outerjoin(
            MarketCurriculumBenchmark,
            (
                func.lower(VerifiedSkill.skill_name)
                == func.lower(MarketCurriculumBenchmark.skill_name)
            )
            & (MarketCurriculumBenchmark.is_demo.is_(is_demo)),
        )
        .where(
            Candidate.is_demo.is_(is_demo),
            MarketCurriculumBenchmark.id.is_(None),
        )
        .distinct()
        .order_by(VerifiedSkill.skill_name.asc())
        .limit(15)
    )
    unbenchmarked_student_skills = list(db.scalars(unbench_stmt).all())

    summary = CurriculumGapSummary(
        total_candidates=total_candidates,
        total_benchmarks=len(items),
        critical_gaps_count=critical_gaps_count,
        outdated_topics_count=outdated_topics_count,
        aligned_count=aligned_count,
        avg_verified_readiness=avg_verified_readiness,
    )
    return UniversityCurriculumGapResponse(
        summary=summary,
        items=items,
        unbenchmarked_student_skills=unbenchmarked_student_skills,
    )


def _build_proposal_prompts(
    req: ProposalExportRequest,
    gap_data: UniversityCurriculumGapResponse,
) -> tuple[str, str]:
    critical_items = [
        i for i in gap_data.items if i.gap_status == "critical_gap"
    ][:10]
    outdated_items = [
        i for i in gap_data.items if i.gap_status == "outdated_topic"
    ]
    aligned_items = [i for i in gap_data.items if i.gap_status == "aligned"][:8]

    system_prompt = (
        "You are an Academic Curriculum Modernization Advisor for university engineering leadership. "
        "Write an executive-ready, concise Markdown curriculum update proposal based strictly on the "
        "provided live student verification and industry benchmark metrics. Use clear Markdown headings "
        "(# and ##), bullet points, and a concrete module replacement/addition roadmap."
    )
    user_prompt = (
        f"Department: {req.department_name}\n"
        f"Academic Term: {req.academic_term}\n"
        f"Target Role Filter: {req.target_role or 'All Engineering & Tech Roles'}\n\n"
        f"Summary Metrics:\n"
        f"- Total Evaluated Candidates: {gap_data.summary.total_candidates}\n"
        f"- Total Industry Benchmarks: {gap_data.summary.total_benchmarks}\n"
        f"- Critical Gaps: {gap_data.summary.critical_gaps_count}\n"
        f"- Outdated Syllabus Topics: {gap_data.summary.outdated_topics_count}\n"
        f"- Aligned Skills: {gap_data.summary.aligned_count}\n"
        f"- Average Verified Readiness (High-Demand): {gap_data.summary.avg_verified_readiness}%\n\n"
        f"Critical Skill Gaps:\n"
        + "\n".join(
            f"- {i.skill_name} ({i.category}): demand={i.market_demand}/100, "
            f"in_syllabus={i.in_syllabus}, avg_verified_score={i.avg_verified_score}/5.0, gap_score={i.gap_score}"
            for i in critical_items
        )
        + "\n\nOutdated Syllabus Topics to Retire/Refactor:\n"
        + (
            "\n".join(
                f"- {i.skill_name} (topic: {i.syllabus_topic or 'N/A'}): market_demand={i.market_demand}/100"
                for i in outdated_items
            )
            or "- None identified"
        )
        + "\n\nAligned Core Strengths:\n"
        + (
            "\n".join(
                f"- {i.skill_name}: demand={i.market_demand}/100, avg_verified={i.avg_verified_score}/5.0"
                for i in aligned_items
            )
            or "- None identified"
        )
        + "\n\nEmerging Unbenchmarked Student Skills (from uploaded resumes):\n"
        + (", ".join(gap_data.unbenchmarked_student_skills) or "None yet")
    )
    return system_prompt, user_prompt


def _generate_proposal_markdown(
    req: ProposalExportRequest,
    gap_data: UniversityCurriculumGapResponse,
) -> tuple[str, Literal["gemini", "groq", "deterministic_fallback"]]:
    system_prompt, user_prompt = _build_proposal_prompts(req, gap_data)

    gemini_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if gemini_key:
        client = genai.Client(
            api_key=gemini_key,
            http_options=types.HttpOptions(timeout=15000),
        )
        try:
            response = call_gemini_with_resilience_sync(
                "reasoning",
                lambda model_name: client.models.generate_content(
                    model=model_name,
                    contents=user_prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        temperature=0.3,
                    ),
                ),
            )
            if getattr(response, "text", None) and response.text.strip():
                return response.text.strip(), "gemini"
        except Exception as exc:
            logger.warning("Gemini proposal generation failed: %s", exc)

    groq_key = os.getenv("GROQ_API_KEY")
    if groq_key:
        client = Groq(api_key=groq_key, timeout=15.0)
        for model_name in GROQ_MODELS:
            try:
                response = client.chat.completions.create(
                    model=model_name,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.3,
                )
                text = response.choices[0].message.content
                if text and text.strip():
                    return text.strip(), "groq"
            except Exception as exc:
                logger.warning("Groq proposal generation failed on %s: %s", model_name, exc)

    # Deterministic Markdown fallback
    critical_lines = [
        f"- **{i.skill_name}** ({i.category}) — Market Demand: `{i.market_demand}/100`, "
        f"In Syllabus: `{i.in_syllabus}`, Verified Readiness: `{i.avg_verified_score}/5.0`"
        for i in gap_data.items
        if i.gap_status == "critical_gap"
    ][:8]
    outdated_lines = [
        f"- **{i.skill_name}** (`{i.syllabus_topic or 'Legacy Module'}`) — Market Demand: `{i.market_demand}/100`"
        for i in gap_data.items
        if i.gap_status == "outdated_topic"
    ]
    emerging = (
        ", ".join(gap_data.unbenchmarked_student_skills)
        if gap_data.unbenchmarked_student_skills
        else "None observed yet"
    )
    markdown = "\n".join(
        [
            f"# Curriculum Modernization Proposal — {req.department_name}",
            f"**Academic Term:** {req.academic_term} | **Target Role Scope:** {req.target_role or 'All Engineering & Tech Roles'}",
            "",
            "## Executive Summary",
            f"- **Candidates Evaluated:** {gap_data.summary.total_candidates}",
            f"- **Industry Benchmarks Tracked:** {gap_data.summary.total_benchmarks}",
            f"- **Critical Gaps:** {gap_data.summary.critical_gaps_count} | **Outdated Topics:** {gap_data.summary.outdated_topics_count} | **Aligned:** {gap_data.summary.aligned_count}",
            f"- **Average Verified Readiness (High-Demand Skills):** {gap_data.summary.avg_verified_readiness}%",
            "",
            "## Priority Critical Gaps to Add or Strengthen",
            *(critical_lines or ["- No critical gaps detected for the selected filter."]),
            "",
            "## Outdated Syllabus Topics Recommended for Retirement / Refactoring",
            *(outdated_lines or ["- No outdated syllabus topics detected."]),
            "",
            "## Emerging Unbenchmarked Student Skills",
            f"- Observed in uploaded resumes: {emerging}",
            "",
            "## Recommended Action Plan",
            "1. Replace legacy modules listed above with hands-on capstone labs covering the top critical gaps.",
            "2. Require GitHub PR proof and technical verification checkpoints in upper-division project courses.",
            "3. Track emerging student-adopted tools for inclusion in next year's benchmark catalog.",
        ]
    )
    return markdown, "deterministic_fallback"


@router.get(
    "/university/curriculum-gap",
    response_model=UniversityCurriculumGapResponse,
)
def get_university_curriculum_gap(
    target_role: str | None = Query(default=None),
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("university")),
) -> UniversityCurriculumGapResponse:
    """Return aggregated curriculum gaps, outdated syllabus topics, and emerging skills."""
    return _compute_curriculum_gap(
        db,
        target_role=target_role,
        category=category,
        is_demo=bool(current_user.is_demo),
    )


@router.post(
    "/university/export-proposal",
    response_model=ProposalExportResponse,
)
def export_curriculum_proposal(
    payload: ProposalExportRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("university")),
) -> ProposalExportResponse:
    """Generate an executive Markdown curriculum update proposal from live Neon data."""
    req = payload or ProposalExportRequest()
    gap_data = _compute_curriculum_gap(
        db,
        target_role=req.target_role,
        is_demo=bool(current_user.is_demo),
    )
    proposal_markdown, provider = _generate_proposal_markdown(req, gap_data)
    return ProposalExportResponse(
        department_name=req.department_name,
        academic_term=req.academic_term,
        generated_at=datetime.now(timezone.utc),
        provider=provider,
        summary=gap_data.summary,
        proposal_markdown=proposal_markdown,
    )

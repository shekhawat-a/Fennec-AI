"""Ingestion endpoints for universal PDF resumes and GitHub proof verification."""
from __future__ import annotations

import json
import uuid
from typing import Generator

import httpx
from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.db_models import Candidate, MarketCurriculumBenchmark, User, VerifiedSkill
from app.schemas.models import (
    GitHubSkillEvidence,
    GitHubVerifyRequest,
    GitHubVerifyResponse,
    JobDemandIngestRequest,
    JobDemandIngestResponse,
    JobDemandUpdate,
    ResumeUploadResponse,
    SyllabusSkillUpdate,
    SyllabusUploadResponse,
    VerifiedSkillItem,
)
from app.services.auth_service import assert_candidate_access, require_roles
from app.services.curriculum_ingestor import (
    canonicalize_skill,
    extract_job_demand_skills,
    extract_syllabus_skills,
)
from app.services.github_verifier import create_http_client, verify_github_profile
from app.services.resume_parser import ExtractedSkill, parse_resume_pdf

router = APIRouter(prefix="/api/ingest", tags=["Ingestion"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


def get_github_http_client() -> Generator[httpx.Client, None, None]:
    """Provide an httpx.Client dependency for GitHub API calls (overridable in tests)."""
    client = create_http_client()
    try:
        yield client
    finally:
        client.close()


def _compute_initial_suitability(
    skills: list[ExtractedSkill],
    benchmark_demands: dict[str, int],
) -> float:
    """Compute a 0-100 starter suitability score from claimed skills and market benchmarks."""
    if not skills:
        return 0.0
    avg_proficiency_ratio = (sum(s.score for s in skills) / len(skills)) / 5.0
    matched_demands = [
        benchmark_demands[s.skill_name.lower()]
        for s in skills
        if s.skill_name.lower() in benchmark_demands
    ]
    market_ratio = (
        sum(matched_demands) / (len(matched_demands) * 100.0)
        if matched_demands
        else 0.35
    )
    coverage_ratio = min(1.0, len(skills) / 6.0)
    raw_score = (
        avg_proficiency_ratio * 55.0
        + market_ratio * 30.0
        + coverage_ratio * 15.0
    )
    return round(min(100.0, max(0.0, raw_score)), 2)


def _compute_verified_suitability(
    skills: list[VerifiedSkill],
    benchmark_demands: dict[str, int],
    previous_score: float,
) -> float:
    """Recalculate suitability score factoring in verified proof ratio and market demand."""
    if not skills:
        return 0.0
    avg_proficiency_ratio = (sum(s.score for s in skills) / len(skills)) / 5.0
    matched_demands = [
        benchmark_demands[s.skill_name.lower()]
        for s in skills
        if s.skill_name.lower() in benchmark_demands
    ]
    market_ratio = (
        sum(matched_demands) / (len(matched_demands) * 100.0)
        if matched_demands
        else 0.35
    )
    coverage_ratio = min(1.0, len(skills) / 6.0)
    verified_count = sum(1 for s in skills if s.is_verified)
    verified_ratio = verified_count / len(skills)

    computed = (
        avg_proficiency_ratio * 50.0
        + market_ratio * 25.0
        + coverage_ratio * 10.0
        + verified_ratio * 15.0
    )
    if verified_count > 0:
        computed = max(computed, previous_score + max(2.0, verified_ratio * 12.0))
    return round(min(100.0, max(0.0, computed)), 2)


@router.post("/resume", response_model=ResumeUploadResponse, status_code=201)
async def upload_resume(
    file: UploadFile = File(...),
    github_username_override: str | None = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
) -> ResumeUploadResponse:
    """Parse any uploaded PDF resume and persist candidate claims to Neon PostgreSQL."""
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. Only .pdf resume files are accepted.",
        )

    pdf_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(pdf_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Uploaded PDF exceeds the 10 MB size limit.",
        )
    if not pdf_bytes[:1024].lstrip().startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF header. Please upload a valid PDF document.",
        )

    try:
        parsed = parse_resume_pdf(
            pdf_bytes=pdf_bytes,
            filename=filename,
            github_username_override=github_username_override,
        )
    except (TimeoutError, httpx.TimeoutException) as exc:
        raise HTTPException(
            status_code=503,
            detail="AI resume parsing timed out. Please try again later.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    benchmarks = db.scalars(
        select(MarketCurriculumBenchmark).where(
            MarketCurriculumBenchmark.is_demo.is_(bool(current_user.is_demo))
        )
    ).all()
    benchmark_demands = {b.skill_name.lower(): b.market_demand for b in benchmarks}
    suitability_score = _compute_initial_suitability(parsed.skills, benchmark_demands)

    candidate_id = f"RES-{uuid.uuid4().hex[:8].upper()}"
    claimed_projects_dicts = [proj.model_dump() for proj in parsed.claimed_projects]

    candidate = Candidate(
        id=candidate_id,
        owner_user_id=current_user.id,
        name=parsed.name,
        dataset_source="resume_upload",
        github_username=parsed.github_username,
        target_role=parsed.target_role,
        suitability_score=suitability_score,
        authenticity_score=100.0,
        resume_summary=parsed.resume_summary,
        claimed_projects_json=json.dumps(claimed_projects_dicts),
        raw_resume_text=parsed.raw_resume_text,
        is_demo=bool(current_user.is_demo),
    )

    skill_rows = [
        VerifiedSkill(
            candidate_id=candidate_id,
            skill_name=skill.skill_name,
            category=skill.category,
            score=skill.score,
            source="resume_claim",
            is_verified=False,
            proof_url=None,
            commit_summary=None,
        )
        for skill in parsed.skills
    ]

    try:
        db.add(candidate)
        db.add_all(skill_rows)
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Failed to persist parsed resume to database."
        ) from exc

    return ResumeUploadResponse(
        candidate_id=candidate.id,
        name=candidate.name,
        target_role=candidate.target_role,
        github_username=candidate.github_username,
        resume_summary=parsed.resume_summary,
        suitability_score=candidate.suitability_score,
        authenticity_score=candidate.authenticity_score,
        extracted_skills_count=len(skill_rows),
        extracted_projects_count=len(parsed.claimed_projects),
        skills=[
            VerifiedSkillItem(
                skill_name=row.skill_name,
                category=row.category,
                score=row.score,
                source=row.source,
                is_verified=row.is_verified,
                proof_url=row.proof_url,
                commit_summary=row.commit_summary,
            )
            for row in skill_rows
        ],
        claimed_projects=parsed.claimed_projects,
        parser_provider=parsed.parser_provider,
    )


@router.post("/github/{candidate_id}", response_model=GitHubVerifyResponse)
def verify_candidate_github(
    candidate_id: str,
    payload: GitHubVerifyRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    github_client: httpx.Client = Depends(get_github_http_client),
    current_user: User = Depends(require_roles("student")),
) -> GitHubVerifyResponse:
    """Verify candidate resume skills against GitHub repos, commits, diffs, and manifests."""
    req = payload or GitHubVerifyRequest()

    candidate = db.scalar(
        select(Candidate)
        .options(selectinload(Candidate.skills))
        .where(Candidate.id == candidate_id)
    )
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    raw_username = (req.github_username or candidate.github_username or "").strip()
    if not raw_username:
        raise HTTPException(
            status_code=400,
            detail="No GitHub username provided and none found on candidate profile.",
        )

    try:
        verification = verify_github_profile(
            raw_username,
            max_repos=req.max_repos,
            client=github_client,
        )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="GitHub verification timed out. Please try again later.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail="GitHub is temporarily unavailable. Please try again later.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    existing_by_lower = {
        s.skill_name.strip().lower(): s for s in candidate.skills
    }

    verified_claims_count = 0
    newly_discovered_count = 0
    evidences: list[GitHubSkillEvidence] = []

    for skill_proof in verification.skills:
        key = skill_proof.skill_name.strip().lower()
        existing = existing_by_lower.get(key)

        if existing is not None:
            existing.is_verified = True
            existing.source = "github_pr"
            existing.score = round(max(float(existing.score), skill_proof.score), 2)
            existing.proof_url = skill_proof.proof_url
            existing.commit_summary = skill_proof.commit_summary
            verified_claims_count += 1
            ev_status = "verified_claim"
            final_score = existing.score
            final_cat = existing.category
        else:
            new_skill = VerifiedSkill(
                candidate_id=candidate.id,
                skill_name=skill_proof.skill_name,
                category=skill_proof.category,
                score=skill_proof.score,
                source="github_pr",
                is_verified=True,
                proof_url=skill_proof.proof_url,
                commit_summary=skill_proof.commit_summary,
            )
            db.add(new_skill)
            candidate.skills.append(new_skill)
            existing_by_lower[key] = new_skill
            newly_discovered_count += 1
            ev_status = "newly_discovered"
            final_score = skill_proof.score
            final_cat = skill_proof.category

        evidences.append(
            GitHubSkillEvidence(
                skill_name=skill_proof.skill_name,
                category=final_cat,
                score=final_score,
                status=ev_status,
                proof_url=skill_proof.proof_url,
                commit_summary=skill_proof.commit_summary,
                evidence_count=skill_proof.evidence_count,
            )
        )

    candidate.github_username = verification.github_username
    benchmarks = db.scalars(
        select(MarketCurriculumBenchmark).where(
            MarketCurriculumBenchmark.is_demo.is_(bool(candidate.is_demo))
        )
    ).all()
    benchmark_demands = {b.skill_name.lower(): b.market_demand for b in benchmarks}
    previous_score = float(candidate.suitability_score or 0.0)
    candidate.suitability_score = _compute_verified_suitability(
        list(candidate.skills),
        benchmark_demands,
        previous_score=previous_score,
    )

    unverified_remaining_count = sum(
        1 for s in candidate.skills if not s.is_verified
    )

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Failed to persist GitHub verification results."
        ) from exc

    return GitHubVerifyResponse(
        candidate_id=candidate.id,
        github_username=verification.github_username,
        repos_analyzed=verification.repos_analyzed,
        commits_analyzed=verification.commits_analyzed,
        verified_claims_count=verified_claims_count,
        newly_discovered_count=newly_discovered_count,
        unverified_remaining_count=unverified_remaining_count,
        updated_suitability_score=candidate.suitability_score,
        evidences=evidences,
    )


async def _read_validated_pdf(file: UploadFile) -> bytes:
    filename = (file.filename or "").strip()
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. Only .pdf files are accepted.",
        )
    pdf_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(pdf_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Uploaded PDF exceeds the 10 MB size limit.",
        )
    if not pdf_bytes[:1024].lstrip().startswith(b"%PDF-"):
        raise HTTPException(
            status_code=400,
            detail="Invalid PDF header. Please upload a valid PDF document.",
        )
    return pdf_bytes


@router.post("/syllabus", response_model=SyllabusUploadResponse)
async def upload_syllabus(
    file: UploadFile = File(...),
    department_name: str = Form("Computer Science & Engineering"),
    target_role: str = Form("General Tech"),
    reset_missing_in_syllabus: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("university")),
) -> SyllabusUploadResponse:
    """Parse a university syllabus PDF and upsert benchmark syllabus coverage."""
    pdf_bytes = await _read_validated_pdf(file)
    try:
        extraction = extract_syllabus_skills(pdf_bytes, target_role=target_role)
    except (TimeoutError, httpx.TimeoutException) as exc:
        raise HTTPException(
            status_code=503,
            detail="AI syllabus parsing timed out. Please try again later.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    is_demo = bool(current_user.is_demo)
    existing_rows = db.scalars(
        select(MarketCurriculumBenchmark).where(
            MarketCurriculumBenchmark.is_demo.is_(is_demo)
        )
    ).all()
    existing_by_lower = {b.skill_name.strip().lower(): b for b in existing_rows}

    matched_keys: set[str] = set()
    benchmarks_updated_count = 0
    benchmarks_created_count = 0
    updates: list[SyllabusSkillUpdate] = []

    for skill in extraction.skills:
        key = skill.skill_name.strip().lower()
        matched_keys.add(key)
        existing = existing_by_lower.get(key)

        if existing is not None:
            existing.in_syllabus = True
            if skill.syllabus_topic:
                existing.syllabus_topic = skill.syllabus_topic[:255]
            if (existing.category or "General") == "General" and skill.category != "General":
                existing.category = skill.category[:64]
            benchmarks_updated_count += 1
            updates.append(
                SyllabusSkillUpdate(
                    skill_name=existing.skill_name,
                    category=existing.category,
                    syllabus_topic=existing.syllabus_topic,
                    status="matched_updated",
                )
            )
        else:
            new_row = MarketCurriculumBenchmark(
                target_role=target_role.strip()[:100] or "General Tech",
                skill_name=skill.skill_name[:120],
                category=skill.category[:64],
                market_demand=50,
                in_syllabus=True,
                syllabus_topic=skill.syllabus_topic[:255] if skill.syllabus_topic else None,
                is_demo=is_demo,
            )
            db.add(new_row)
            existing_by_lower[key] = new_row
            benchmarks_created_count += 1
            updates.append(
                SyllabusSkillUpdate(
                    skill_name=new_row.skill_name,
                    category=new_row.category,
                    syllabus_topic=new_row.syllabus_topic,
                    status="newly_added",
                )
            )

    if reset_missing_in_syllabus:
        scope_lower = target_role.strip().lower()
        for key, row in existing_by_lower.items():
            if key not in matched_keys:
                if scope_lower in ("", "general tech") or row.target_role.strip().lower() == scope_lower:
                    row.in_syllabus = False

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Failed to persist syllabus benchmarks."
        ) from exc

    return SyllabusUploadResponse(
        department_name=department_name,
        target_role=target_role,
        extracted_topics_count=len(updates),
        benchmarks_updated_count=benchmarks_updated_count,
        benchmarks_created_count=benchmarks_created_count,
        parser_provider=extraction.parser_provider,
        skills=updates,
    )


@router.post("/jobs", response_model=JobDemandIngestResponse)
def ingest_job_demand(
    payload: JobDemandIngestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("university")),
) -> JobDemandIngestResponse:
    """Ingest raw job descriptions and/or explicit skill demand into benchmarks."""
    is_demo = bool(current_user.is_demo)
    clean_postings = [j.strip() for j in payload.job_descriptions if j and j.strip()]
    if not clean_postings and not payload.skill_demands:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one job description or explicit skill_demands entry.",
        )

    merged: dict[str, tuple[str, str, int, str]] = {}
    if clean_postings:
        try:
            extraction = extract_job_demand_skills(
                clean_postings, target_role=payload.target_role
            )
        except (TimeoutError, httpx.TimeoutException) as exc:
            raise HTTPException(
                status_code=503,
                detail="AI job-demand extraction timed out. Please try again later.",
            ) from exc
        parser_provider = extraction.parser_provider
        for item in extraction.skills:
            merged[item.skill_name.lower()] = (
                item.skill_name,
                item.category,
                item.market_demand,
                payload.target_role,
            )
    else:
        parser_provider = "direct_input"

    for explicit in payload.skill_demands:
        canon_name, canon_cat = canonicalize_skill(
            explicit.skill_name, explicit.category
        )
        if not canon_name:
            continue
        demand = min(100, max(0, int(explicit.market_demand)))
        role = (explicit.target_role or payload.target_role).strip() or "General Tech"
        merged[canon_name.lower()] = (canon_name, canon_cat, demand, role)

    existing_rows = db.scalars(
        select(MarketCurriculumBenchmark).where(
            MarketCurriculumBenchmark.is_demo.is_(is_demo)
        )
    ).all()
    existing_by_lower = {b.skill_name.strip().lower(): b for b in existing_rows}

    benchmarks_updated_count = 0
    benchmarks_created_count = 0
    items: list[JobDemandUpdate] = []

    for key, (skill_name, category, demand, role) in merged.items():
        existing = existing_by_lower.get(key)
        if existing is not None:
            existing.market_demand = demand
            if (existing.category or "General") == "General" and category != "General":
                existing.category = category[:64]
            benchmarks_updated_count += 1
            items.append(
                JobDemandUpdate(
                    skill_name=existing.skill_name,
                    category=existing.category,
                    target_role=existing.target_role,
                    market_demand=existing.market_demand,
                    in_syllabus=existing.in_syllabus,
                    status="updated",
                )
            )
        else:
            new_row = MarketCurriculumBenchmark(
                target_role=role[:100],
                skill_name=skill_name[:120],
                category=category[:64],
                market_demand=demand,
                in_syllabus=False,
                syllabus_topic=None,
                is_demo=is_demo,
            )
            db.add(new_row)
            existing_by_lower[key] = new_row
            benchmarks_created_count += 1
            items.append(
                JobDemandUpdate(
                    skill_name=new_row.skill_name,
                    category=new_row.category,
                    target_role=new_row.target_role,
                    market_demand=new_row.market_demand,
                    in_syllabus=new_row.in_syllabus,
                    status="created",
                )
            )

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500, detail="Failed to persist job demand benchmarks."
        ) from exc

    return JobDemandIngestResponse(
        target_role=payload.target_role,
        job_descriptions_processed=len(clean_postings),
        benchmarks_updated_count=benchmarks_updated_count,
        benchmarks_created_count=benchmarks_created_count,
        parser_provider=parser_provider,
        items=items,
    )

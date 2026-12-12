"""Interview / interrogation endpoints backed by Neon PostgreSQL.

Prefix (/api/interview) is applied in main.py.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from typing import Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import SessionLocal, get_db
from app.db_models import (
    Candidate,
    InterviewLog,
    InterviewSession,
    JobApplication,
    JobDrive,
    User,
)
from app.schemas.models import (
    AuditPolicyResponse,
    EvaluationSummaryPayload,
    InterviewAnswerRequest,
    InterviewAnswerResponse,
    InterviewHistoryResponse,
    InterviewLogItem,
    InterviewStartRequest,
    InterviewStartResponse,
    TrapRevealPayload,
    VoiceSessionInitPayload,
    VoiceTurnResultPayload,
)
from app.services.api_telemetry import api_telemetry
from app.services.audio_transcriber import transcribe_audio_bytes
from app.services.audit_policy import (
    get_active_audit_policy,
    resolve_official_audit_scope,
)
from app.services.tts_service import synthesize_speech_b64
from app.services.auth_service import (
    assert_candidate_access,
    authenticate_ws_token,
    require_roles,
)
from app.services.evaluation_engine import evaluate_candidate_response
from app.services.proctor_engine import (
    build_recruiter_proctor_payload,
    select_latest_official_session,
)
from app.services.trap_engine import CandidateNotFoundError, generate_interview_question
from app.services.voice_session import (
    SessionTerminatedError,
    VoiceInterrogationController,
    build_candidate_evaluation_summary,
)

router = APIRouter()
logger = logging.getLogger(__name__)

SESSION_TTL_SECONDS = 2 * 60 * 60  # 2 hours
_ACTIVE_SESSIONS: dict[str, dict[str, Any]] = {}


def _prune_stale_sessions() -> None:
    now = time.monotonic()
    expired_ids = [
        sid
        for sid, data in _ACTIVE_SESSIONS.items()
        if (now - float(data.get("created_at", now))) > SESSION_TTL_SECONDS
    ]
    for sid in expired_ids:
        _ACTIVE_SESSIONS.pop(sid, None)


@router.post("/start", response_model=InterviewStartResponse)
def start_interview(
    payload: InterviewStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
) -> InterviewStartResponse:
    """Start a resume-aware Double-Down interrogation session with strict poker face."""
    _prune_stale_sessions()

    candidate = db.scalar(select(Candidate).where(Candidate.id == payload.candidate_id))
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{payload.candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    session_id = uuid.uuid4().hex
    try:
        generated = generate_interview_question(
            db,
            candidate_id=payload.candidate_id,
            force_trap=payload.force_trap,
            preferred_skill=payload.preferred_skill,
            session_id=session_id,
        )
    except CandidateNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (TimeoutError, httpx.TimeoutException) as exc:
        raise HTTPException(
            status_code=503,
            detail="AI interview service timed out. Please try again later.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Unable to generate interview question: {exc}"
        ) from exc

    _ACTIVE_SESSIONS[session_id] = {
        "candidate_id": candidate.id,
        "interview_type": payload.interview_type,
        "target_skill": generated.target_skill,
        "target_project": generated.target_project,
        "question_text": generated.question_text,
        "follow_up_question": None,
        "is_trap": generated.is_trap,
        "trap_concept": generated.trap_concept,
        "expected_honest_response": generated.expected_honest_response,
        "attempt_number": 1,
        "previous_answer": None,
        "created_at": time.monotonic(),
    }

    return InterviewStartResponse(
        session_id=session_id,
        candidate_id=candidate.id,
        candidate_name=candidate.name,
        interview_type=payload.interview_type,
        target_skill=generated.target_skill,
        target_project=generated.target_project,
        question_text=generated.question_text,
        difficulty=generated.difficulty,
        attempt_number=1,
        provider=generated.provider,
    )


@router.post("/answer", response_model=InterviewAnswerResponse)
def submit_answer(
    payload: InterviewAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
) -> InterviewAnswerResponse:
    """Evaluate a candidate's answer, persist InterviewLog, update authenticity & skills."""
    _prune_stale_sessions()

    session = _ACTIVE_SESSIONS.get(payload.session_id)
    if session is None:
        raise HTTPException(
            status_code=404,
            detail=f"Interview session '{payload.session_id}' not found or expired",
        )

    candidate = db.scalar(
        select(Candidate)
        .options(selectinload(Candidate.skills))
        .where(Candidate.id == session["candidate_id"])
    )
    if candidate is None:
        _ACTIVE_SESSIONS.pop(payload.session_id, None)
        raise HTTPException(
            status_code=404,
            detail=f"Candidate '{session['candidate_id']}' not found",
        )
    assert_candidate_access(candidate, current_user, db)

    attempt_number = int(session["attempt_number"])
    logged_question = (
        session["question_text"]
        if attempt_number == 1
        else (session["follow_up_question"] or session["question_text"])
    )

    result = evaluate_candidate_response(
        question_text=session["question_text"],
        is_trap=bool(session["is_trap"]),
        trap_concept=session["trap_concept"],
        expected_honest_response=session["expected_honest_response"],
        candidate_answer=payload.candidate_answer,
        attempt_number=attempt_number,
        previous_answer=session["previous_answer"],
        session_id=payload.session_id,
    )

    log_entry = InterviewLog(
        candidate_id=candidate.id,
        interview_type=session["interview_type"],
        question_text=logged_question,
        is_trap=bool(session["is_trap"]),
        candidate_answer=payload.candidate_answer,
        attempt_number=attempt_number,
        verdict=result.verdict,
        reasoning=result.reasoning,
    )
    db.add(log_entry)

    if result.verdict == "FOLLOW_UP":
        session["attempt_number"] = 2
        session["previous_answer"] = payload.candidate_answer
        session["follow_up_question"] = result.follow_up_question
        db.commit()

        return InterviewAnswerResponse(
            session_id=payload.session_id,
            candidate_id=candidate.id,
            attempt_number=attempt_number,
            verdict="FOLLOW_UP",
            follow_up_question=result.follow_up_question,
            reasoning=None,
            trap_reveal=None,
            updated_authenticity_score=round(float(candidate.authenticity_score), 2),
            skill_promoted=False,
            is_session_complete=False,
            provider=result.provider,
        )

    # Final verdict: update authenticity score, promote skill if verified, close session
    new_auth = round(
        max(
            0.0,
            min(100.0, float(candidate.authenticity_score) + result.authenticity_delta),
        ),
        2,
    )
    candidate.authenticity_score = new_auth

    skill_promoted = False
    if result.skill_verified:
        target_lower = str(session["target_skill"]).strip().lower()
        matching_skill = next(
            (s for s in candidate.skills if s.skill_name.strip().lower() == target_lower),
            None,
        )
        if matching_skill is not None:
            matching_skill.is_verified = True
            if matching_skill.source != "github_pr":
                matching_skill.source = "interview_verified"
            if not matching_skill.commit_summary:
                matching_skill.commit_summary = (
                    f"Verified via AI Double-Down Interrogation ({session['interview_type']}): "
                    f"{result.reasoning}"
                )
            skill_promoted = True

    db.commit()
    _ACTIVE_SESSIONS.pop(payload.session_id, None)
    logger.info(api_telemetry.format_session_summary(payload.session_id))

    reveal = TrapRevealPayload(
        was_trap=bool(session["is_trap"]),
        trap_concept=session["trap_concept"],
        trap_reveal_summary=result.trap_reveal_summary or result.reasoning,
        target_skill=session["target_skill"],
    )

    return InterviewAnswerResponse(
        session_id=payload.session_id,
        candidate_id=candidate.id,
        attempt_number=attempt_number,
        verdict=result.verdict,
        follow_up_question=None,
        reasoning=result.reasoning,
        trap_reveal=reveal,
        updated_authenticity_score=new_auth,
        skill_promoted=skill_promoted,
        is_session_complete=True,
        provider=result.provider,
    )


@router.get("/history/{candidate_id}", response_model=InterviewHistoryResponse)
def get_interview_history(
    candidate_id: str,
    drive_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "student")),
) -> InterviewHistoryResponse:
    """Return all interview logs and forensic evaluation summary for a candidate."""
    candidate = db.scalar(
        select(Candidate)
        .options(
            selectinload(Candidate.interviews),
            selectinload(Candidate.skills),
        )
        .where(Candidate.id == candidate_id)
    )
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    sorted_logs = sorted(
        candidate.interviews,
        key=lambda log: (log.created_at, log.id),
        reverse=True,
    )

    verified_count = sum(1 for log in sorted_logs if log.verdict == "VERIFIED")
    flagged_count = sum(1 for log in sorted_logs if log.verdict == "FLAGGED")
    human_review_count = sum(1 for log in sorted_logs if log.verdict == "HUMAN_REVIEW")
    cleaned_drive_id = (drive_id or "").strip() or None
    if current_user.role == "recruiter" and cleaned_drive_id is not None:
        drive = db.scalar(select(JobDrive).where(JobDrive.id == cleaned_drive_id))
        if drive is None:
            raise HTTPException(
                status_code=404, detail=f"Job drive '{cleaned_drive_id}' not found"
            )
        if (
            drive.recruiter_id != current_user.id
            or bool(drive.is_demo) != bool(current_user.is_demo)
        ):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this job drive.",
            )
        has_application = db.scalar(
            select(JobApplication.id)
            .where(
                JobApplication.candidate_id == candidate.id,
                JobApplication.drive_id == drive.id,
            )
            .limit(1)
        )
        if has_application is None:
            raise HTTPException(
                status_code=404,
                detail=f"Candidate '{candidate.id}' has not applied to drive '{drive.id}'.",
            )
    policy = get_active_audit_policy(
        db,
        recruiter_id=(current_user.id if current_user.role == "recruiter" else None),
        drive_id=cleaned_drive_id,
    )
    evaluation_summary: EvaluationSummaryPayload = build_candidate_evaluation_summary(
        candidate, sorted_logs, policy=policy
    )

    proctor_integrity_score: float | None = None
    proctor_summary: dict[str, Any] | None = None
    proctor_events: list[dict[str, Any]] = []
    terminated_for_malpractice: bool = False
    termination_reason: str | None = None
    if current_user.role == "recruiter":
        sessions_stmt = select(InterviewSession).where(
            InterviewSession.candidate_id == candidate.id,
            InterviewSession.session_mode == "official",
        )
        if cleaned_drive_id is not None:
            sessions_stmt = sessions_stmt.where(
                InterviewSession.drive_id == cleaned_drive_id
            )
        else:
            owned_drive_ids = select(JobDrive.id).where(
                JobDrive.recruiter_id == current_user.id,
                JobDrive.is_demo.is_(bool(current_user.is_demo)),
            )
            sessions_stmt = sessions_stmt.where(
                InterviewSession.drive_id.in_(owned_drive_ids)
            )
        official_sessions = list(db.scalars(sessions_stmt).all())
        latest_session = select_latest_official_session(
            official_sessions, preferred_drive_id=cleaned_drive_id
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
            proctor_integrity_score = proctor_data["proctor_integrity_score"]
            proctor_summary = proctor_data["proctor_summary"]
            proctor_events = proctor_data["proctor_events"]
            terminated_for_malpractice = proctor_data["terminated_for_malpractice"]
            termination_reason = proctor_data["termination_reason"]

    return InterviewHistoryResponse(
        candidate_id=candidate.id,
        candidate_name=candidate.name,
        authenticity_score=round(float(candidate.authenticity_score), 2),
        total_logs=len(sorted_logs),
        verified_count=verified_count,
        flagged_count=flagged_count,
        human_review_count=human_review_count,
        logs=[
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
            for log in sorted_logs
        ],
        evaluation_summary=evaluation_summary,
        proctor_integrity_score=proctor_integrity_score,
        proctor_summary=proctor_summary,
        proctor_events=proctor_events,
        terminated_for_malpractice=terminated_for_malpractice,
        termination_reason=termination_reason,
    )


@router.get("/policy", response_model=AuditPolicyResponse)
def get_interview_policy(
    candidate_id: str | None = Query(default=None),
    drive_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student", "recruiter", "university")),
) -> AuditPolicyResponse:
    """Return active AuditPolicy (scoped by drive_id or recruiter) and optional candidate scope."""
    cleaned_drive_id = (drive_id or "").strip() or None
    if cleaned_drive_id is not None:
        drive = db.scalar(select(JobDrive).where(JobDrive.id == cleaned_drive_id))
        if drive is None:
            raise HTTPException(
                status_code=404, detail=f"Job drive '{cleaned_drive_id}' not found"
            )
        if bool(drive.is_demo) != bool(current_user.is_demo):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this job drive policy.",
            )
        if current_user.role == "recruiter" and drive.recruiter_id != current_user.id:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this job drive policy.",
            )
        policy = get_active_audit_policy(
            db, recruiter_id=drive.recruiter_id, drive_id=drive.id
        )
    elif current_user.role == "recruiter":
        policy = get_active_audit_policy(db, recruiter_id=current_user.id)
    else:
        policy = get_active_audit_policy(db)

    base_data = AuditPolicyResponse.model_validate(policy).model_dump()

    cleaned_candidate_id = (candidate_id or "").strip()
    if not cleaned_candidate_id:
        return AuditPolicyResponse(**base_data)

    candidate = db.scalar(
        select(Candidate)
        .options(selectinload(Candidate.skills))
        .where(Candidate.id == cleaned_candidate_id)
    )
    if candidate is None:
        raise HTTPException(
            status_code=404, detail=f"Candidate '{cleaned_candidate_id}' not found"
        )
    assert_candidate_access(candidate, current_user, db)

    unverified_skill_count = sum(
        1 for s in (candidate.skills or []) if not s.is_verified
    )
    resolved_questions, resolved_duration, was_auto_scaled = (
        resolve_official_audit_scope(policy, unverified_skill_count)
    )
    base_data.update(
        {
            "resolved_questions": resolved_questions,
            "resolved_duration_minutes": resolved_duration,
            "was_auto_scaled": was_auto_scaled,
            "unverified_skill_count": unverified_skill_count,
        }
    )
    return AuditPolicyResponse(**base_data)


def create_voice_controller(
    candidate_id: str,
    interview_type: Literal["technical", "behavioral"] = "technical",
    force_trap: bool | None = None,
    preferred_skill: str | None = None,
    enable_live_audio: bool = True,
    total_questions: int = 6,
    session_duration_seconds: int = 600,
    is_practice_mode: bool = False,
    session_mode: Literal["official", "practice"] = "official",
    policy_name: str = "Standard Forensic Audit",
    drive_id: str | None = None,
    trap_strictness: str = "standard",
) -> VoiceInterrogationController:
    """Factory helper for VoiceInterrogationController (overridable in tests)."""
    return VoiceInterrogationController(
        candidate_id=candidate_id,
        interview_type=interview_type,
        force_trap=force_trap,
        preferred_skill=preferred_skill,
        enable_live_audio=enable_live_audio,
        total_questions=total_questions,
        session_duration_seconds=session_duration_seconds,
        is_practice_mode=is_practice_mode,
        session_mode=session_mode,
        policy_name=policy_name,
        drive_id=drive_id,
        trap_strictness=trap_strictness,
    )


async def _start_controller(
    controller: VoiceInterrogationController,
) -> VoiceSessionInitPayload:
    with SessionLocal() as db:
        return await controller.start(db)


def _process_turn_with_db(
    controller: VoiceInterrogationController,
    candidate_answer: str,
    time_expired: bool = False,
) -> VoiceTurnResultPayload:
    with SessionLocal() as db:
        return controller.process_candidate_turn(
            db, candidate_answer, time_expired=time_expired
        )


def _finalize_early_with_db(
    controller: VoiceInterrogationController,
) -> VoiceTurnResultPayload:
    with SessionLocal() as db:
        return controller.finalize_early(db)


def _persist_session_on_close(controller: VoiceInterrogationController) -> None:
    with SessionLocal() as db:
        controller.persist_official_session(db, status="disconnected")


def _terminate_malpractice_with_db(controller: VoiceInterrogationController) -> None:
    if controller.is_practice_mode:
        controller.terminate_for_malpractice(None)
        return
    with SessionLocal() as db:
        controller.terminate_for_malpractice(db)


def _authenticate_ws_and_resolve_scope(
    token: str | None,
    candidate_id: str,
    session_mode: Literal["official", "practice"],
    total_questions: int,
    duration_minutes: int,
    drive_id: str | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Run WS auth, candidate ownership check, and audit policy resolution in a worker thread."""
    with SessionLocal() as db:
        user = authenticate_ws_token(token, db)
        if user is None:
            return {
                "code": 401,
                "ws_code": 4401,
                "message": "Missing or invalid authentication token.",
            }, None

        if user.role != "student":
            return {
                "code": 403,
                "ws_code": 4403,
                "message": f"Access denied for role '{user.role}'.",
            }, None

        candidate = db.scalar(
            select(Candidate)
            .options(selectinload(Candidate.skills))
            .where(Candidate.id == candidate_id)
        )
        if candidate is None:
            return {
                "code": 404,
                "ws_code": 4404,
                "message": "Candidate not found",
            }, None

        if candidate.owner_user_id != user.id or bool(candidate.is_demo) != bool(user.is_demo):
            return {
                "code": 403,
                "ws_code": 4403,
                "message": "You do not have permission to access this candidate interview.",
            }, None

        cleaned_drive_id = (drive_id or "").strip() or None
        if cleaned_drive_id is not None:
            drive = db.scalar(select(JobDrive).where(JobDrive.id == cleaned_drive_id))
            if drive is None:
                return {
                    "code": 404,
                    "ws_code": 4404,
                    "message": "Job drive not found",
                }, None
            if bool(drive.is_demo) != bool(user.is_demo):
                return {
                    "code": 403,
                    "ws_code": 4403,
                    "message": "You do not have permission to interview for this job drive.",
                }, None
            policy = get_active_audit_policy(
                db, recruiter_id=drive.recruiter_id, drive_id=drive.id
            )
        else:
            policy = get_active_audit_policy(db)
        policy_name = policy.policy_name
        trap_strictness = getattr(policy, "trap_strictness", "standard") or "standard"

        if session_mode == "practice":
            if not policy.allow_practice_mode:
                return {
                    "code": 403,
                    "ws_code": 4403,
                    "message": "Practice mode is disabled by recruiter audit policy.",
                }, None
            effective_questions = max(3, min(4, int(total_questions)))
            effective_duration_minutes = max(6, min(8, int(duration_minutes)))
            is_practice_mode = True
        else:
            unverified_skill_count = sum(
                1 for s in (candidate.skills or []) if not s.is_verified
            )
            effective_questions, effective_duration_minutes, _ = (
                resolve_official_audit_scope(policy, unverified_skill_count)
            )
            is_practice_mode = False

        return None, {
            "policy_name": policy_name,
            "effective_questions": effective_questions,
            "effective_duration_minutes": effective_duration_minutes,
            "is_practice_mode": is_practice_mode,
            "drive_id": cleaned_drive_id,
            "trap_strictness": trap_strictness,
        }


async def _send_ws_json(
    websocket: WebSocket,
    send_lock: asyncio.Lock,
    payload: dict[str, Any],
) -> bool:
    async with send_lock:
        try:
            await websocket.send_json(payload)
            return True
        except (WebSocketDisconnect, RuntimeError):
            return False
        except Exception as exc:
            logger.warning("WebSocket send_json failed cleanly: %s", exc)
            return False


async def _safe_close_ws(
    websocket: WebSocket, code: int = 1000, reason: str | None = None
) -> None:
    try:
        if reason is not None:
            await websocket.close(code=code, reason=reason)
        else:
            await websocket.close(code=code)
    except (WebSocketDisconnect, RuntimeError):
        pass
    except Exception as exc:
        logger.debug("WebSocket close ignored: %s", exc)


async def _forward_live_events(
    safe_send: Callable[[dict[str, Any]], Awaitable[bool]],
    controller: VoiceInterrogationController,
    on_live_failure: Callable[[str], Awaitable[None]],
) -> None:
    bridge = controller.bridge
    if bridge is None:
        return
    try:
        async for event in bridge.receive_events():
            ev_type = event.get("type")
            if ev_type == "input_transcript" and event.get("text"):
                controller.append_transcript_fragment(str(event["text"]))
            # Do not forward outbound Gemini Live audio_chunk/output_transcript so unified tts_audio stays the sole voice
            if ev_type in ("input_transcript", "turn_complete"):
                sent = await safe_send(event)
                if not sent:
                    return
        if bridge.fallback_reason and controller.mode == "gemini_live":
            await on_live_failure(bridge.fallback_reason)
    except asyncio.CancelledError:
        raise
    except WebSocketDisconnect:
        return
    except Exception as exc:
        logger.warning("Gemini Live event forwarding stopped: %s", exc)
        await on_live_failure(f"{type(exc).__name__}: {exc}")


@router.websocket("/ws/{candidate_id}")
async def voice_interview_ws(
    websocket: WebSocket,
    candidate_id: str,
    token: str | None = Query(default=None),
    interview_type: Literal["technical", "behavioral"] = Query(default="technical"),
    enable_live_audio: bool = Query(default=True),
    force_trap: bool | None = Query(default=None),
    preferred_skill: str | None = Query(default=None),
    total_questions: int = Query(default=6),
    duration_minutes: int = Query(default=10),
    session_mode: Literal["official", "practice"] = Query(default="official"),
    drive_id: str | None = Query(default=None),
) -> None:
    """Real-time Gemini Multimodal Live + text-fallback Double-Down WebSocket."""
    await websocket.accept()
    send_lock = asyncio.Lock()
    controller: VoiceInterrogationController | None = None
    forward_task: asyncio.Task | None = None
    heartbeat_task: asyncio.Task | None = None

    async def safe_send(payload: dict[str, Any]) -> bool:
        return await _send_ws_json(websocket, send_lock, payload)

    async def _heartbeat_loop() -> None:
        try:
            while True:
                await asyncio.sleep(12.0)
                sent = await safe_send({"type": "heartbeat"})
                if not sent:
                    return
        except asyncio.CancelledError:
            raise

    try:
        auth_error, scope = await asyncio.to_thread(
            _authenticate_ws_and_resolve_scope,
            token,
            candidate_id,
            session_mode,
            total_questions,
            duration_minutes,
            drive_id,
        )
        if auth_error is not None or scope is None:
            err = auth_error or {
                "code": 500,
                "ws_code": 1011,
                "message": "Unable to authenticate WebSocket session.",
            }
            await safe_send(
                {"type": "error", "code": err["code"], "message": err["message"]}
            )
            await _safe_close_ws(websocket, code=int(err["ws_code"]))
            return

        policy_name = scope["policy_name"]
        effective_questions = scope["effective_questions"]
        effective_duration_minutes = scope["effective_duration_minutes"]
        is_practice_mode = scope["is_practice_mode"]

        controller = create_voice_controller(
            candidate_id=candidate_id,
            interview_type=interview_type,
            force_trap=force_trap,
            preferred_skill=preferred_skill,
            enable_live_audio=enable_live_audio,
            total_questions=effective_questions,
            session_duration_seconds=effective_duration_minutes * 60,
            is_practice_mode=is_practice_mode,
            session_mode=session_mode,
            policy_name=policy_name,
            drive_id=scope.get("drive_id"),
            trap_strictness=scope.get("trap_strictness", "standard"),
        )

        heartbeat_task = asyncio.create_task(_heartbeat_loop())

        degraded_notified = False
        locked_tts_provider: str | None = None
        last_tts_payload: dict[str, Any] | None = None

        async def degrade_and_notify(reason: str) -> None:
            nonlocal degraded_notified
            await controller.degrade_to_text_fallback(reason)
            if not degraded_notified:
                degraded_notified = True
                await safe_send(
                    {
                        "type": "mode_degraded",
                        "mode": "text_fallback",
                        "reason": reason,
                    }
                )

        async def prepare_spoken_tts(text: str) -> dict[str, Any] | None:
            nonlocal locked_tts_provider, last_tts_payload
            clean = (text or "").strip()
            if not clean:
                return None
            try:
                synthesized = await synthesize_speech_b64(
                    clean,
                    preferred_provider=locked_tts_provider,
                    session_id=controller.session_id,
                )
            except Exception as exc:
                logger.warning("Neural TTS synthesis error: %s", exc)
                return None
            if synthesized is None:
                return None
            audio_b64, mime_type, provider_used = synthesized
            if locked_tts_provider is None:
                locked_tts_provider = provider_used
            tts_event: dict[str, Any] = {
                "type": "tts_audio",
                "audio_b64": audio_b64,
                "mime_type": mime_type,
                "text": clean,
                "provider": provider_used,
            }
            last_tts_payload = tts_event
            return tts_event

        async def emit_spoken_prompt(text: str) -> None:
            tts_event = await prepare_spoken_tts(text)
            if tts_event is not None:
                await safe_send(tts_event)

        async def send_synced_event(
            event_payload: dict[str, Any],
            spoken_text: str | None,
        ) -> None:
            tts_event = (
                await prepare_spoken_tts(spoken_text)
                if spoken_text and spoken_text.strip()
                else None
            )
            if spoken_text and spoken_text.strip():
                event_payload = {**event_payload, "tts_audio": tts_event}
            await safe_send(event_payload)
            if tts_event is not None:
                await safe_send(tts_event)

        async def safe_send_audio(pcm_bytes: bytes) -> None:
            if not pcm_bytes or controller.mode != "gemini_live":
                return
            bridge = controller.bridge
            if bridge is None:
                return
            try:
                sent = await bridge.send_audio_chunk(pcm_bytes)
                if not sent:
                    await degrade_and_notify(
                        bridge.fallback_reason or "Gemini Live audio stream disconnected."
                    )
            except Exception as exc:
                await degrade_and_notify(f"{type(exc).__name__}: {exc}")

        async def complete_intro_and_emit(explicit_text: Any) -> None:
            await safe_send({"type": "status", "state": "preparing_audio"})
            buffered_text = controller.consume_buffered_transcript()
            student_greeting = (
                explicit_text.strip()
                if isinstance(explicit_text, str) and explicit_text.strip()
                else (buffered_text or None)
            )
            q1_payload = controller.complete_intro(student_greeting)
            q1_spoken = f"{q1_payload.acknowledgment_text} {q1_payload.question_text}"
            await send_synced_event(
                {
                    "type": "question_started",
                    "payload": q1_payload.model_dump(mode="json"),
                },
                q1_spoken,
            )

        async def evaluate_and_emit_answer(
            answer_text: str, time_expired: bool = False
        ) -> bool:
            """Evaluate a candidate answer, emit synchronized turn_result + audio, and return whether to close."""
            await safe_send({"type": "status", "state": "preparing_audio"})
            try:
                turn_result = await asyncio.to_thread(
                    _process_turn_with_db,
                    controller,
                    answer_text,
                    time_expired,
                )
            except SessionTerminatedError as exc:
                await safe_send({"type": "error", "code": 409, "message": str(exc)})
                await _safe_close_ws(websocket, code=4409)
                return True
            except Exception as exc:
                logger.exception(
                    "Turn evaluation failed for candidate %s", candidate_id
                )
                await safe_send(
                    {
                        "type": "error",
                        "code": 500,
                        "message": f"Turn evaluation failed: {exc}",
                    }
                )
                return False

            spoken_text: str | None = None
            if (
                turn_result.verdict == "FOLLOW_UP"
                and turn_result.follow_up_question
            ):
                spoken_text = turn_result.follow_up_question
            elif turn_result.next_question is not None:
                next_q_text = str(
                    turn_result.next_question.get("question_text") or ""
                ).strip()
                if next_q_text:
                    spoken_text = f"Thank you. Moving to your next question: {next_q_text}"

            turn_payload = turn_result.model_dump(mode="json")
            await send_synced_event(
                {"type": "turn_result", "payload": turn_payload},
                spoken_text,
            )

            if turn_result.is_session_complete:
                await safe_send(
                    {"type": "session_complete", "payload": turn_payload}
                )
                await _safe_close_ws(websocket, code=1000)
                return True
            return False

        await safe_send({"type": "status", "state": "preparing_audio"})
        try:
            init_payload = await _start_controller(controller)
        except CandidateNotFoundError:
            await safe_send(
                {"type": "error", "code": 404, "message": "Candidate not found"}
            )
            await _safe_close_ws(websocket, code=4404)
            return
        except Exception as exc:
            await safe_send(
                {
                    "type": "error",
                    "code": 500,
                    "message": f"Unable to start session: {exc}",
                }
            )
            await _safe_close_ws(websocket, code=1011)
            return

        if init_payload.mode == "gemini_live" and controller.bridge is not None:
            forward_task = asyncio.create_task(
                _forward_live_events(safe_send, controller, degrade_and_notify)
            )

        await send_synced_event(
            {"type": "session_init", "payload": init_payload.model_dump(mode="json")},
            init_payload.greeting_text,
        )

        while True:
            try:
                message = await websocket.receive()
            except WebSocketDisconnect:
                raise
            except RuntimeError:
                break

            if message.get("type") == "websocket.disconnect":
                break

            try:
                raw_bytes = message.get("bytes")
                if raw_bytes is not None:
                    await safe_send_audio(raw_bytes)
                    continue

                raw_text_frame = message.get("text")
                if raw_text_frame is None:
                    continue

                try:
                    data = json.loads(raw_text_frame)
                except (json.JSONDecodeError, TypeError):
                    await safe_send(
                        {"type": "error", "code": 400, "message": "Invalid JSON payload."}
                    )
                    continue

                if not isinstance(data, dict):
                    await safe_send(
                        {
                            "type": "error",
                            "code": 400,
                            "message": "JSON message must be an object.",
                        }
                    )
                    continue

                msg_type = data.get("type")

                if msg_type == "ping":
                    await safe_send({"type": "pong"})
                    continue

                if msg_type == "proctor_event":
                    outcome = controller.record_proctor_event(data)
                    action = outcome.get("action")
                    if action == "warn":
                        await safe_send(
                            {
                                "type": "proctor_warning",
                                "code": outcome["code"],
                                "strike": outcome["strike"],
                                "max_strikes": outcome["max_strikes"],
                                "grace_seconds": outcome["grace_seconds"],
                                "device_label": outcome.get("device_label"),
                                "message": outcome["message"],
                            }
                        )
                    elif action == "terminate":
                        await asyncio.to_thread(
                            _terminate_malpractice_with_db, controller
                        )
                        await safe_send(
                            {
                                "type": "session_terminated",
                                "code": outcome["code"],
                                "strike": outcome["strike"],
                                "max_strikes": outcome["max_strikes"],
                                "terminated_for_malpractice": True,
                                "reported_to_recruiter": (not controller.is_practice_mode),
                                "device_label": outcome.get("device_label"),
                                "reason": outcome["reason"],
                                "message": outcome["message"],
                            }
                        )
                        await _safe_close_ws(
                            websocket, code=1000, reason="malpractice_terminated"
                        )
                        break
                    elif action == "grace_ignored":
                        await safe_send(
                            {
                                "type": "proctor_ack",
                                "accepted": False,
                                "grace_ignored": True,
                            }
                        )
                    else:
                        await safe_send(
                            {
                                "type": "proctor_ack",
                                "accepted": bool(outcome.get("accepted", False)),
                            }
                        )
                    continue

                if msg_type == "time_up":
                    # Soft time cap: keep socket open so candidate can finish the active question
                    continue

                if msg_type == "replay_audio":
                    req_text = str(data.get("text") or "").strip()
                    if last_tts_payload is not None and (
                        not req_text or req_text == last_tts_payload.get("text")
                    ):
                        await safe_send(last_tts_payload)
                    elif req_text:
                        await emit_spoken_prompt(req_text)
                    continue

                if msg_type == "audio_chunk":
                    audio_b64 = data.get("audio_b64")
                    if not isinstance(audio_b64, str) or not audio_b64.strip():
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Missing base64 audio_b64.",
                            }
                        )
                        continue
                    try:
                        pcm_bytes = base64.b64decode(audio_b64, validate=True)
                    except Exception:
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Invalid base64 audio_b64.",
                            }
                        )
                        continue
                    await safe_send_audio(pcm_bytes)
                    continue

                if msg_type == "intro_reply":
                    if controller.stage != "intro":
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Session is not in the intro stage.",
                            }
                        )
                        continue
                    await complete_intro_and_emit(data.get("text"))
                    continue

                if msg_type == "voice_answer":
                    audio_b64 = data.get("audio_b64")
                    mime_type = (
                        str(data.get("mime_type") or "audio/webm").strip()
                        or "audio/webm"
                    )
                    if not isinstance(audio_b64, str) or not audio_b64.strip():
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Missing base64 audio_b64 for voice_answer.",
                            }
                        )
                        continue
                    try:
                        audio_bytes = base64.b64decode(audio_b64, validate=True)
                    except Exception:
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Invalid base64 audio_b64 for voice_answer.",
                            }
                        )
                        continue

                    try:
                        transcript, stt_provider = await asyncio.to_thread(
                            transcribe_audio_bytes,
                            audio_bytes,
                            mime_type,
                            controller.session_id,
                        )
                    except ValueError as exc:
                        await safe_send(
                            {"type": "error", "code": 400, "message": str(exc)}
                        )
                        continue
                    except Exception as exc:
                        logger.warning(
                            "Voice transcription failed for candidate %s: %s",
                            candidate_id,
                            exc,
                        )
                        await safe_send(
                            {
                                "type": "error",
                                "code": 500,
                                "message": f"Voice transcription failed: {exc}",
                            }
                        )
                        continue

                    transcript = (transcript or "").strip()
                    if len(transcript) < 2:
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Transcribed speech was empty; please speak clearly and try again.",
                            }
                        )
                        continue

                    await safe_send(
                        {
                            "type": "voice_transcribed",
                            "text": transcript,
                            "provider": stt_provider,
                        }
                    )

                    if controller.stage == "intro":
                        await complete_intro_and_emit(transcript)
                        continue

                    time_expired = bool(data.get("time_expired", False))
                    should_close = await evaluate_and_emit_answer(
                        transcript, time_expired=time_expired
                    )
                    if should_close:
                        break
                    continue

                if msg_type in ("text_answer", "end_turn"):
                    if controller.stage == "intro":
                        await complete_intro_and_emit(data.get("text"))
                        continue

                    explicit_text = data.get("text")
                    buffered_text = controller.consume_buffered_transcript()
                    answer_text = (
                        explicit_text.strip()
                        if isinstance(explicit_text, str) and explicit_text.strip()
                        else buffered_text
                    )
                    if not answer_text:
                        await safe_send(
                            {
                                "type": "error",
                                "code": 400,
                                "message": "Empty answer and no buffered transcript available.",
                            }
                        )
                        continue

                    time_expired = bool(data.get("time_expired", False))
                    should_close = await evaluate_and_emit_answer(
                        answer_text, time_expired=time_expired
                    )
                    if should_close:
                        break
                    continue

                if msg_type == "finish_session":
                    try:
                        final_result = await asyncio.to_thread(
                            _finalize_early_with_db, controller
                        )
                    except Exception as exc:
                        logger.exception(
                            "Early session finalization failed for candidate %s",
                            candidate_id,
                        )
                        await safe_send(
                            {
                                "type": "error",
                                "code": 500,
                                "message": f"Unable to finalize session: {exc}",
                            }
                        )
                        continue
                    await safe_send(
                        {
                            "type": "session_complete",
                            "payload": final_result.model_dump(mode="json"),
                        }
                    )
                    await _safe_close_ws(websocket, code=1000)
                    break

                if msg_type == "end_session":
                    await _safe_close_ws(websocket, code=1000)
                    break

                await safe_send(
                    {
                        "type": "error",
                        "code": 400,
                        "message": f"Unknown message type: {msg_type}",
                    }
                )
            except WebSocketDisconnect:
                raise
            except Exception as exc:
                logger.exception(
                    "Unexpected error processing WebSocket frame for candidate %s",
                    candidate_id,
                )
                await safe_send(
                    {
                        "type": "error",
                        "code": 500,
                        "message": f"WebSocket message processing error: {exc}",
                    }
                )

    except WebSocketDisconnect:
        pass
    finally:
        if heartbeat_task is not None:
            if not heartbeat_task.done():
                heartbeat_task.cancel()
            try:
                await heartbeat_task
            except asyncio.CancelledError:
                pass
        if forward_task is not None:
            if not forward_task.done():
                forward_task.cancel()
            try:
                await forward_task
            except asyncio.CancelledError:
                pass
        if controller is not None:
            if (
                controller._started_ok
                and not controller.is_practice_mode
                and not controller._session_persisted
            ):
                try:
                    await asyncio.to_thread(_persist_session_on_close, controller)
                except Exception as exc:
                    logger.warning(
                        "Unable to persist proctoring session on close for %s: %s",
                        candidate_id,
                        exc,
                    )
            await controller.close()

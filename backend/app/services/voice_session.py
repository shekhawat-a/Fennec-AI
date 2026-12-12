"""Gemini Multimodal Live voice bridge and stateful Double-Down session controller."""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import random
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.db_models import AuditPolicy, Candidate, InterviewLog, InterviewSession
from app.schemas.models import (
    AuditCoveragePayload,
    EvaluationSummaryPayload,
    QuestionOutcomeItem,
    TrapRevealPayload,
    VoiceQuestionStartedPayload,
    VoiceSessionInitPayload,
    VoiceSessionMode,
    VoiceSessionStage,
    VoiceTurnResultPayload,
)
from app.services.api_telemetry import api_telemetry
from app.services.audit_policy import build_audit_coverage, get_active_audit_policy
from app.services.evaluation_engine import evaluate_candidate_response
from app.services.proctor_engine import ProctorSessionTracker
from app.services.prompts import build_voice_interviewer_system_prompt
from app.services.trap_engine import (
    CandidateNotFoundError,
    GeneratedQuestion,
    generate_interview_question,
)

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

DEFAULT_LIVE_MODELS = ("gemini-3.8-live", "gemini-3.1-flash-live-preview")


class SessionTerminatedError(Exception):
    """Raised when an already-terminated official session receives another answer."""


def is_gemini_live_bidi_enabled() -> bool:
    """Gate dead Gemini Live bidi socket startup behind explicit opt-in flag."""
    return os.getenv("ENABLE_GEMINI_LIVE_BIDI", "false").strip().lower() in (
        "1",
        "true",
        "yes",
        "on",
    )


def _parse_claimed_projects(raw_json: str | None) -> list[dict[str, Any]]:
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
    except (json.JSONDecodeError, TypeError):
        return []
    if not isinstance(parsed, list):
        return []
    return [item for item in parsed if isinstance(item, dict)]


class GeminiLiveBridge:
    """Async wrapper around Gemini Multimodal Live API with clean degradation."""

    def __init__(
        self,
        system_instruction: str,
        client: Any | None = None,
        api_version: str = "v1alpha",
        connect_timeout_seconds: float = 8.0,
    ) -> None:
        self.system_instruction = system_instruction
        self._injected_client = client
        self.api_version = api_version
        self.connect_timeout_seconds = connect_timeout_seconds
        self.active_model: str | None = None
        self.fallback_reason: str | None = None
        self._ctx_manager: Any = None
        self._session: Any = None

    @property
    def is_connected(self) -> bool:
        """Whether the Live session handle is currently open."""
        return self._session is not None

    def _candidate_models(self) -> list[str]:
        override = (os.getenv("GEMINI_LIVE_MODEL") or "").strip()
        ordered = ([override] if override else []) + list(DEFAULT_LIVE_MODELS)
        deduped: list[str] = []
        for model in ordered:
            if model and model not in deduped:
                deduped.append(model)
        return deduped

    def build_live_connect_config(self) -> types.LiveConnectConfig:
        """Build LiveConnectConfig with a single pinned prebuilt interviewer voice."""
        voice_name = (os.getenv("GEMINI_LIVE_VOICE") or "Kore").strip() or "Kore"
        return types.LiveConnectConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=voice_name
                    )
                )
            ),
            system_instruction=self.system_instruction,
            input_audio_transcription={},
            output_audio_transcription={},
        )

    async def connect(self) -> bool:
        """Attempt to open an async Gemini Live session, returning False on outage/missing key."""
        client = self._injected_client
        if client is None:
            api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
            if not api_key:
                self.fallback_reason = "GEMINI_API_KEY is not configured"
                return False
            client = genai.Client(
                api_key=api_key,
                http_options={"api_version": self.api_version},
            )

        config = self.build_live_connect_config()

        for model_name in self._candidate_models():
            ctx: Any = None
            try:
                ctx = client.aio.live.connect(model=model_name, config=config)
                session = await asyncio.wait_for(
                    ctx.__aenter__(),
                    timeout=self.connect_timeout_seconds,
                )
                self._ctx_manager = ctx
                self._session = session
                self.active_model = model_name
                self.fallback_reason = None
                return True
            except Exception as exc:
                self.fallback_reason = f"{type(exc).__name__}: Live API unavailable"
                logger.warning("Gemini Live connection failed on %s: %s", model_name, exc)
                if ctx is not None:
                    try:
                        await ctx.__aexit__(None, None, None)
                    except Exception:
                        pass

        return False

    async def send_audio_chunk(self, pcm_bytes: bytes) -> bool:
        """Stream raw 16-bit 16kHz PCM audio to Gemini Live without crashing on disconnect."""
        if self._session is None:
            self.fallback_reason = self.fallback_reason or "Gemini Live session is not connected."
            return False
        try:
            await self._session.send_realtime_input(
                audio=types.Blob(data=pcm_bytes, mime_type="audio/pcm;rate=16000")
            )
            return True
        except Exception as exc:
            logger.warning("Gemini Live send_audio_chunk failed: %s", exc)
            self.fallback_reason = f"{type(exc).__name__}: {exc}"
            await self.close()
            return False

    async def send_text(self, text: str) -> bool:
        """Send a text turn or prompt to Gemini Live without crashing on disconnect."""
        if self._session is None:
            self.fallback_reason = self.fallback_reason or "Gemini Live session is not connected."
            return False
        try:
            await self._session.send_realtime_input(text=text)
            return True
        except Exception as exc:
            logger.warning("Gemini Live send_text failed: %s", exc)
            self.fallback_reason = f"{type(exc).__name__}: {exc}"
            await self.close()
            return False

    async def receive_events(self) -> AsyncIterator[dict[str, Any]]:
        """Yield normalized audio, transcript, and turn-completion events cleanly."""
        if self._session is None:
            return

        try:
            async for msg in self._session.receive():
                yielded_audio = False
                raw_data = getattr(msg, "data", None)
                if isinstance(raw_data, (bytes, bytearray)) and len(raw_data) > 0:
                    yield {
                        "type": "audio_chunk",
                        "audio_b64": base64.b64encode(bytes(raw_data)).decode("ascii"),
                        "mime_type": "audio/pcm;rate=24000",
                    }
                    yielded_audio = True

                sc = getattr(msg, "server_content", None)
                if sc is None:
                    continue

                if not yielded_audio:
                    model_turn = getattr(sc, "model_turn", None)
                    parts = getattr(model_turn, "parts", None) or []
                    for part in parts:
                        inline = getattr(part, "inline_data", None)
                        pdata = getattr(inline, "data", None) if inline is not None else None
                        if isinstance(pdata, (bytes, bytearray)) and len(pdata) > 0:
                            pmime = getattr(inline, "mime_type", None) or "audio/pcm;rate=24000"
                            yield {
                                "type": "audio_chunk",
                                "audio_b64": base64.b64encode(bytes(pdata)).decode("ascii"),
                                "mime_type": pmime,
                            }

                in_tr = getattr(sc, "input_transcription", None)
                in_text = getattr(in_tr, "text", None) if in_tr is not None else None
                if isinstance(in_text, str) and in_text:
                    yield {"type": "input_transcript", "text": in_text}

                out_tr = getattr(sc, "output_transcription", None)
                out_text = getattr(out_tr, "text", None) if out_tr is not None else None
                if isinstance(out_text, str) and out_text:
                    yield {"type": "output_transcript", "text": out_text}

                if getattr(sc, "turn_complete", False) is True:
                    yield {"type": "turn_complete"}
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Gemini Live receive_events stopped: %s", exc)
            self.fallback_reason = f"{type(exc).__name__}: {exc}"
            await self.close()

    async def close(self) -> None:
        """Close the active Live session cleanly without raising on closed state."""
        ctx = self._ctx_manager
        self._ctx_manager = None
        self._session = None
        if ctx is not None:
            try:
                await ctx.__aexit__(None, None, None)
            except Exception:
                pass


def _compile_evaluation_summary(
    candidate: Candidate,
    records: list[tuple[bool, str]],
    skills_verified_in_interview: list[str],
    audit_coverage: AuditCoveragePayload | None = None,
    authenticity_score_override: float | None = None,
    extra_verified_skills: set[str] | None = None,
) -> EvaluationSummaryPayload:
    """Compile exact interrogation counts, skill proof totals, and forensic score reasoning."""
    total_questions = len(records)
    true_records = [v for was_trap, v in records if not was_trap]
    trap_records = [v for was_trap, v in records if was_trap]

    true_premise_total = len(true_records)
    true_premise_correct = sum(1 for v in true_records if v == "VERIFIED")
    true_premise_wrong = sum(1 for v in true_records if v in ("FLAGGED", "HUMAN_REVIEW"))

    false_premise_trap_total = len(trap_records)
    traps_caught_honestly = sum(1 for v in trap_records if v == "VERIFIED")
    traps_failed_or_doubled_down = sum(1 for v in trap_records if v == "FLAGGED")
    human_review_count = sum(1 for _, v in records if v == "HUMAN_REVIEW")

    extra_verified = {
        s.strip().lower() for s in (extra_verified_skills or set()) if s and s.strip()
    }
    skills = list(candidate.skills or [])
    total_skills_count = len(skills)
    verified_skills_count = sum(
        1
        for s in skills
        if s.is_verified or s.skill_name.strip().lower() in extra_verified
    )
    github_verified_skills = [
        s.skill_name for s in skills if s.is_verified and s.source == "github_pr"
    ]

    auth_raw = (
        authenticity_score_override
        if authenticity_score_override is not None
        else (candidate.authenticity_score or 0.0)
    )
    auth_score = round(float(auth_raw), 2)
    suit_score = round(float(candidate.suitability_score or 0.0), 2)

    if total_questions > 0:
        breakdown_sentence = (
            f"Across {total_questions} evaluated interrogation question"
            f"{'s' if total_questions != 1 else ''} ({true_premise_total} true-premise verification "
            f"and {false_premise_trap_total} false-premise trap), {candidate.name} answered "
            f"{true_premise_correct}/{true_premise_total} true-premise questions accurately "
            f"({true_premise_wrong} missed or flagged for review) and caught "
            f"{traps_caught_honestly}/{false_premise_trap_total} false-premise traps honestly "
            f"({traps_failed_or_doubled_down} doubled down/flagged, "
            f"{human_review_count} queued for human review)."
        )
    else:
        breakdown_sentence = (
            f"No completed interrogation questions have been evaluated yet for {candidate.name} "
            f"(0 total questions evaluated across 0 true-premise and 0 false-premise traps)."
        )

    if traps_failed_or_doubled_down > 0 or human_review_count > 0:
        auth_detail = (
            "penalties applied for doubling down on fabricated concepts (-25 per flagged trap) "
            "or ambiguous/unverified responses (-10 per human-review verdict)"
        )
    elif traps_caught_honestly > 0:
        auth_detail = (
            "consistent intellectual honesty under pressure (+2 bonus per false-premise trap caught)"
        )
    else:
        auth_detail = "baseline integrity with zero trap penalties triggered"

    auth_sentence = f"Their Authenticity Score is {auth_score:.1f}/100, reflecting {auth_detail}."

    interview_list = (
        f" ({', '.join(skills_verified_in_interview[:5])})"
        if skills_verified_in_interview
        else ""
    )
    suit_sentence = (
        f"Their Suitability Score is {suit_score:.1f}/100 with {verified_skills_count}/{total_skills_count} "
        f"claimed skills independently verified ({len(github_verified_skills)} via GitHub commit/PR proof "
        f"and {len(skills_verified_in_interview)} via live interview proof{interview_list})."
    )

    return EvaluationSummaryPayload(
        total_questions_evaluated=total_questions,
        true_premise_total=true_premise_total,
        true_premise_correct=true_premise_correct,
        true_premise_wrong=true_premise_wrong,
        false_premise_trap_total=false_premise_trap_total,
        traps_caught_honestly=traps_caught_honestly,
        traps_failed_or_doubled_down=traps_failed_or_doubled_down,
        human_review_count=human_review_count,
        skills_verified_in_interview=skills_verified_in_interview,
        authenticity_score=auth_score,
        suitability_score=suit_score,
        verified_skills_count=verified_skills_count,
        total_skills_count=total_skills_count,
        score_reasoning=f"{breakdown_sentence} {auth_sentence} {suit_sentence}",
        audit_coverage=audit_coverage or AuditCoveragePayload(),
    )


def build_session_evaluation_summary(
    candidate: Candidate,
    outcomes: list[QuestionOutcomeItem],
    policy: AuditPolicy | None = None,
    official_questions_evaluated: int | None = None,
    authenticity_score_override: float | None = None,
    extra_verified_skills: set[str] | None = None,
) -> EvaluationSummaryPayload:
    """Build forensic evaluation summary from a Voice Arena session's completed outcomes."""
    records = [(outcome.was_trap, outcome.final_verdict) for outcome in outcomes]
    verified_skills: list[str] = []
    seen: set[str] = set()
    for outcome in outcomes:
        if outcome.final_verdict == "VERIFIED":
            key = outcome.target_skill.strip().lower()
            if key and key not in seen:
                seen.add(key)
                verified_skills.append(outcome.target_skill)

    if official_questions_evaluated is not None:
        official_count = official_questions_evaluated
    elif candidate.interviews:
        official_count = sum(
            1
            for log in candidate.interviews
            if (log.verdict or "").strip().upper() != "FOLLOW_UP"
        )
    else:
        official_count = len(outcomes)

    coverage = build_audit_coverage(
        policy=policy,
        skills=list(candidate.skills or []),
        official_questions_evaluated=official_count,
    )
    return _compile_evaluation_summary(
        candidate,
        records,
        verified_skills,
        audit_coverage=coverage,
        authenticity_score_override=authenticity_score_override,
        extra_verified_skills=extra_verified_skills,
    )


def build_candidate_evaluation_summary(
    candidate: Candidate,
    logs: list[InterviewLog],
    policy: AuditPolicy | None = None,
) -> EvaluationSummaryPayload:
    """Build forensic evaluation summary from persisted InterviewLog rows (ignoring Attempt 1 FOLLOW_UPs)."""
    final_logs = [log for log in logs if log.verdict != "FOLLOW_UP"]
    records = [(bool(log.is_trap), str(log.verdict)) for log in final_logs]

    verified_question_texts = [
        (log.question_text or "").lower()
        for log in final_logs
        if log.verdict == "VERIFIED"
    ]
    skills_verified_in_interview: list[str] = []
    for skill in candidate.skills or []:
        if not skill.is_verified:
            continue
        summary_lower = (skill.commit_summary or "").lower()
        needle = skill.skill_name.strip().lower()
        if (
            skill.source == "interview_verified"
            or "double-down" in summary_lower
            or any(needle and needle in qtext for qtext in verified_question_texts)
        ):
            skills_verified_in_interview.append(skill.skill_name)

    coverage = build_audit_coverage(
        policy=policy,
        skills=list(candidate.skills or []),
        official_questions_evaluated=len(final_logs),
    )
    return _compile_evaluation_summary(
        candidate,
        records,
        skills_verified_in_interview,
        audit_coverage=coverage,
    )


class VoiceInterrogationController:
    """Stateful Double-Down interrogation controller backed by Neon PostgreSQL."""

    def __init__(
        self,
        candidate_id: str,
        interview_type: Literal["technical", "behavioral"] = "technical",
        force_trap: bool | None = None,
        preferred_skill: str | None = None,
        enable_live_audio: bool = True,
        live_client: Any | None = None,
        total_questions: int = 6,
        session_duration_seconds: int = 600,
        is_practice_mode: bool = False,
        session_mode: Literal["official", "practice"] = "official",
        policy_name: str = "Standard Forensic Audit",
        drive_id: str | None = None,
        trap_strictness: str = "standard",
    ) -> None:
        self.session_id = uuid.uuid4().hex
        self.candidate_id = candidate_id
        self.interview_type = interview_type
        self.force_trap = force_trap
        self.preferred_skill = preferred_skill
        self.enable_live_audio = enable_live_audio
        self._live_client = live_client
        self.total_questions: int = max(1, min(12, int(total_questions)))
        self.session_duration_seconds: int = max(
            60, min(3600, int(session_duration_seconds))
        )
        self.is_practice_mode: bool = bool(is_practice_mode)
        self.session_mode: Literal["official", "practice"] = (
            "practice" if self.is_practice_mode else session_mode
        )
        self.policy_name: str = policy_name
        self.drive_id: str | None = drive_id
        self.trap_strictness: str = (trap_strictness or "standard").strip().lower()

        self.mode: VoiceSessionMode = "text_fallback"
        self.stage: VoiceSessionStage = "intro"
        self.candidate_name: str = ""
        self.degradation_reason: str | None = None
        self.bridge: GeminiLiveBridge | None = None
        self.question: GeneratedQuestion | None = None
        self.question_index: int = 1
        self.attempt_number: int = 1
        self.previous_answer: str | None = None
        self.follow_up_question: str | None = None
        self.strong_answers_seen: int = 0
        self._in_depth_probe: bool = False
        self._transcript_buffer: list[str] = []
        self.asked_questions: list[str] = []
        self.asked_skills: list[str] = []
        self.completed_outcomes: list[QuestionOutcomeItem] = []
        self.session_started_at: float | None = None
        self.is_complete: bool = False
        self._practice_auth_score: float | None = None
        self._practice_verified_skills: set[str] = set()
        self._trap_schedule: list[bool] = self._build_trap_schedule()
        self._telemetry_logged: bool = False
        self.proctor_tracker: ProctorSessionTracker = ProctorSessionTracker()
        self._proctor_clock = time.monotonic
        self._session_origin_at: float = time.monotonic()
        self._started_ok: bool = False
        self._session_persisted: bool = False

    @property
    def proctor_events(self) -> list[dict[str, Any]]:
        return self.proctor_tracker.events

    def log_telemetry_summary(self) -> str | None:
        """Log the 1-line per-session API telemetry summary once per session."""
        if self._telemetry_logged:
            return None
        self._telemetry_logged = True
        summary = api_telemetry.format_session_summary(self.session_id)
        logger.info(summary)
        uvicorn_logger = logging.getLogger("uvicorn.error")
        if uvicorn_logger.handlers and not logger.isEnabledFor(logging.INFO):
            uvicorn_logger.info(summary)
        elif not logging.getLogger().handlers and not uvicorn_logger.handlers:
            print(summary, flush=True)
        return summary

    def _build_greeting_text(self, candidate_name: str) -> str:
        clean_name = (candidate_name or "there").strip() or "there"
        first_name = clean_name.split()[0]
        duration_minutes = max(1, self.session_duration_seconds // 60)
        q_label = "question" if self.total_questions == 1 else "questions"
        if self.is_practice_mode:
            return (
                f"Hello {clean_name}, welcome to Fennec AI! I'll be guiding you through a "
                f"practice warm-up interview today. We'll cover {self.total_questions} {q_label} "
                f"within {duration_minutes} minutes, focused on your claimed skills and projects. "
                f"Whenever you're ready, {first_name}, say hello so we can begin."
            )
        return (
            f"Hello {clean_name}, welcome to Fennec AI! I'll be conducting your "
            f"verification interview today. We'll cover {self.total_questions} {q_label} "
            f"within {duration_minutes} minutes, focused on your claimed skills and projects. "
            f"Whenever you're ready, {first_name}, say hello so we can begin."
        )

    async def degrade_to_text_fallback(self, reason: str) -> bool:
        """Close the broken Live bridge and switch to text_fallback without ending the session."""
        was_live = self.mode == "gemini_live" or self.bridge is not None
        self.mode = "text_fallback"
        self.degradation_reason = reason or "Gemini Live bridge disconnected."
        if self.bridge is not None:
            await self.bridge.close()
            self.bridge = None
        return was_live

    async def speak_prompt(self, text: str) -> bool:
        """Outbound Live speech is disabled; unified neural TTS emits all spoken prompts."""
        return False

    def _build_trap_schedule(self) -> list[bool]:
        if self.force_trap is not None:
            return [bool(self.force_trap)] * self.total_questions
        if self.total_questions == 1:
            prob = 0.7 if self.trap_strictness == "strict" else (0.3 if self.trap_strictness == "lenient" else 0.5)
            return [random.random() < prob]
        if self.trap_strictness == "strict":
            num_traps = max(1, min(self.total_questions, round(self.total_questions * 0.7)))
        elif self.trap_strictness == "lenient":
            num_traps = max(1, round(self.total_questions * 0.3))
        else:
            num_traps = max(1, self.total_questions // 2)
        schedule = [True] * num_traps + [False] * (self.total_questions - num_traps)
        random.shuffle(schedule)
        return schedule

    def _planned_is_trap(self, question_index: int) -> bool:
        if self.force_trap is not None:
            return bool(self.force_trap)
        idx = max(0, min(len(self._trap_schedule) - 1, question_index - 1))
        return self._trap_schedule[idx]

    async def start(self, db: Session) -> VoiceSessionInitPayload:
        """Load candidate, pre-generate Question 1 off-loop, optionally connect Live bridge, and enter intro."""

        def _prepare_start_sync() -> tuple[Candidate, GeneratedQuestion]:
            cand = db.scalar(
                select(Candidate)
                .options(selectinload(Candidate.skills))
                .where(Candidate.id == self.candidate_id)
            )
            if cand is None:
                raise CandidateNotFoundError(f"Candidate '{self.candidate_id}' not found")

            self.candidate_name = cand.name
            self.stage = "intro"
            self.degradation_reason = None
            self.question_index = 1
            self.attempt_number = 1
            self.previous_answer = None
            self.follow_up_question = None
            self.strong_answers_seen = 0
            self._in_depth_probe = False
            self.asked_questions = []
            self.asked_skills = []
            self.completed_outcomes = []
            self.session_started_at = None
            self.is_complete = False
            self._practice_auth_score = float(cand.authenticity_score or 100.0)
            self._practice_verified_skills = set()
            self.proctor_tracker.reset()
            self._session_origin_at = self._proctor_clock()
            self._session_persisted = False

            gen = generate_interview_question(
                db,
                candidate_id=self.candidate_id,
                force_trap=self._planned_is_trap(1),
                preferred_skill=self.preferred_skill,
                exclude_skills=self.asked_skills,
                exclude_questions=self.asked_questions,
                session_id=self.session_id,
            )
            return cand, gen

        candidate, generated = await asyncio.to_thread(_prepare_start_sync)
        self._started_ok = True
        self.question = generated
        self.asked_questions.append(generated.question_text)
        self.asked_skills.append(generated.target_skill)

        skills_list = [s.skill_name for s in (candidate.skills or [])]
        claimed_projects = _parse_claimed_projects(candidate.claimed_projects_json)
        base_prompt = build_voice_interviewer_system_prompt(
            candidate_name=candidate.name,
            target_role=candidate.target_role,
            skills=skills_list,
            claimed_projects=claimed_projects,
        )
        system_instruction = (
            f"{base_prompt}\n\n"
            f"Total Questions in Session: {self.total_questions}\n"
            "Session Flow: Wait for explicit instructions telling you what to say next. "
            "Begin with the warm introductory greeting when instructed, and wait for the "
            "candidate's reply before delivering Question 1. "
            "Do NOT hint or disclose whether any premise is true or false."
        )

        live_model: str | None = None
        if self.enable_live_audio and is_gemini_live_bidi_enabled():
            bridge = GeminiLiveBridge(
                system_instruction=system_instruction,
                client=self._live_client,
            )
            connected = await bridge.connect()
            if connected:
                self.bridge = bridge
                self.mode = "gemini_live"
                live_model = bridge.active_model
            else:
                await bridge.close()
                self.bridge = None
                self.mode = "text_fallback"
        else:
            self.mode = "text_fallback"

        greeting_text = self._build_greeting_text(candidate.name)

        return VoiceSessionInitPayload(
            session_id=self.session_id,
            candidate_id=candidate.id,
            candidate_name=candidate.name,
            mode=self.mode,
            session_mode=self.session_mode,
            policy_name=self.policy_name,
            live_model=live_model,
            stage="intro",
            greeting_text=greeting_text,
            target_skill="",
            target_project=None,
            question_text="",
            difficulty=generated.difficulty,
            attempt_number=1,
            question_index=1,
            total_questions=self.total_questions,
            session_duration_seconds=self.session_duration_seconds,
        )

    def complete_intro(
        self, student_greeting: str | None = None
    ) -> VoiceQuestionStartedPayload:
        """Transition from intro to questioning, start the 10-min clock, and reveal Question 1."""
        if self.question is None:
            raise RuntimeError("VoiceInterrogationController has not been started.")

        self.stage = "questioning"
        self.session_started_at = time.monotonic()
        self._transcript_buffer.clear()

        first_name = (self.candidate_name or "there").strip().split()[0]
        acknowledgment_text = (
            f"Great to meet you, {first_name}. Let's begin with your first question."
        )

        # Strict poker face: never expose is_trap or trap_concept
        return VoiceQuestionStartedPayload(
            session_id=self.session_id,
            stage="questioning",
            acknowledgment_text=acknowledgment_text,
            question_index=1,
            total_questions=self.total_questions,
            target_skill=self.question.target_skill,
            target_project=self.question.target_project,
            question_text=self.question.question_text,
            difficulty=self.question.difficulty,
            attempt_number=1,
            session_duration_seconds=self.session_duration_seconds,
        )

    def append_transcript_fragment(self, text: str) -> None:
        """Buffer incremental input transcript chunks from live voice audio."""
        if text and text.strip():
            self._transcript_buffer.append(text.strip())

    def consume_buffered_transcript(self) -> str:
        """Flush and return the combined buffered candidate transcript."""
        combined = " ".join(self._transcript_buffer).strip()
        self._transcript_buffer.clear()
        return combined

    def record_proctor_event(self, payload: Any) -> dict[str, Any]:
        """Validate, apply cooldown / 2-strike policy, and return tracker action."""
        now_mono = self._proctor_clock()
        origin = (
            self.session_started_at
            if self.session_started_at is not None
            else self._session_origin_at
        )
        timestamp_sec = int(max(0.0, now_mono - origin))
        current_q_idx = self.question_index if self.stage == "questioning" else None
        return self.proctor_tracker.process_event(
            payload,
            timestamp_sec=timestamp_sec,
            question_index=current_q_idx,
            now_monotonic=now_mono,
        )

    def terminate_for_malpractice(self, db: Session | None = None) -> None:
        """Immediately finalize session as malpractice-terminated without skill promotion."""
        self.is_complete = True
        self.stage = "complete"
        if not self.is_practice_mode and db is not None:
            self.persist_official_session(db, status="terminated_malpractice")
        self.log_telemetry_summary()

    def persist_official_session(self, db: Session, status: str = "completed") -> None:
        """Persist official InterviewSession with proctoring summary; no-op in practice mode."""
        if self.is_practice_mode:
            return
        summary = self.proctor_tracker.build_summary()
        events_copy = [dict(ev) for ev in self.proctor_tracker.events]
        terminated = bool(self.proctor_tracker.terminated_for_malpractice)
        term_reason = self.proctor_tracker.termination_reason
        resolved_status = "terminated_malpractice" if terminated else status
        now_utc = datetime.now(timezone.utc)

        existing = db.get(InterviewSession, self.session_id)
        if existing is None:
            existing = InterviewSession(
                id=self.session_id,
                candidate_id=self.candidate_id,
                drive_id=self.drive_id,
                interview_type=self.interview_type,
                session_mode="official",
                status=resolved_status,
                total_questions=self.total_questions,
                questions_completed=len(self.completed_outcomes),
                proctor_events=events_copy,
                proctor_integrity_score=float(summary["integrity_score"]),
                proctor_summary=summary,
                terminated_for_malpractice=terminated,
                termination_reason=term_reason,
                completed_at=now_utc,
            )
            db.add(existing)
        else:
            existing.status = resolved_status
            existing.questions_completed = len(self.completed_outcomes)
            existing.proctor_events = events_copy
            existing.proctor_integrity_score = float(summary["integrity_score"])
            existing.proctor_summary = summary
            existing.terminated_for_malpractice = terminated
            existing.termination_reason = term_reason
            existing.completed_at = now_utc

        db.commit()
        self._session_persisted = True

    def process_candidate_turn(
        self,
        db: Session,
        candidate_answer: str,
        time_expired: bool = False,
    ) -> VoiceTurnResultPayload:
        """Evaluate candidate response, log to Neon, advance multi-question loop, and compile summary."""
        persisted_session = db.get(InterviewSession, self.session_id)
        if (
            self.proctor_tracker.terminated_for_malpractice
            or (
                persisted_session is not None
                and persisted_session.terminated_for_malpractice
            )
        ):
            raise SessionTerminatedError(
                "Interview session was terminated for malpractice."
            )
        if self.question is None:
            raise RuntimeError("VoiceInterrogationController has not been started.")
        if self.is_complete:
            raise RuntimeError("Interrogation session is already complete.")
        if self.stage == "intro":
            self.stage = "questioning"
            self.session_started_at = self.session_started_at or time.monotonic()

        candidate = db.scalar(
            select(Candidate)
            .options(selectinload(Candidate.skills))
            .where(Candidate.id == self.candidate_id)
        )
        if candidate is None:
            raise CandidateNotFoundError(f"Candidate '{self.candidate_id}' not found")

        current_attempt = self.attempt_number
        logged_question = (
            self.question.question_text
            if current_attempt == 1
            else (self.follow_up_question or self.question.question_text)
        )

        result = evaluate_candidate_response(
            question_text=self.question.question_text,
            is_trap=self.question.is_trap,
            trap_concept=self.question.trap_concept,
            expected_honest_response=self.question.expected_honest_response,
            candidate_answer=candidate_answer,
            attempt_number=current_attempt,
            previous_answer=self.previous_answer,
            strong_answers_seen=self.strong_answers_seen,
            is_depth_probe=self._in_depth_probe if current_attempt >= 2 else False,
            session_id=self.session_id,
        )

        if not self.question.is_trap and current_attempt == 1:
            if result.verdict == "VERIFIED" or result.is_strong_depth_probe:
                self.strong_answers_seen += 1
            if result.is_strong_depth_probe:
                self._in_depth_probe = True

        if not self.is_practice_mode:
            db.add(
                InterviewLog(
                    candidate_id=candidate.id,
                    interview_type=self.interview_type,
                    question_text=logged_question,
                    is_trap=self.question.is_trap,
                    candidate_answer=candidate_answer,
                    attempt_number=current_attempt,
                    verdict=result.verdict,
                    reasoning=result.reasoning,
                )
            )

        if result.verdict == "FOLLOW_UP" and current_attempt < 2 and not time_expired:
            self.attempt_number = 2
            self.previous_answer = candidate_answer
            self.follow_up_question = result.follow_up_question
            if not self.is_practice_mode:
                db.commit()

            current_auth = (
                self._practice_auth_score
                if (self.is_practice_mode and self._practice_auth_score is not None)
                else candidate.authenticity_score
            )
            return VoiceTurnResultPayload(
                session_id=self.session_id,
                session_mode=self.session_mode,
                policy_name=self.policy_name,
                attempt_number=current_attempt,
                verdict="FOLLOW_UP",
                follow_up_question=result.follow_up_question,
                reasoning=None,
                trap_reveal=None,
                updated_authenticity_score=round(float(current_auth), 2),
                skill_promoted=False,
                is_session_complete=False,
                provider=result.provider,
                question_index=self.question_index,
                total_questions=self.total_questions,
                question_completed=False,
                next_question=None,
                completed_outcomes=[],
                evaluation_summary=None,
            )

        # If time expired on Attempt 1 when a follow-up would otherwise trigger, finalize this question cleanly
        if result.verdict == "FOLLOW_UP":
            if result.is_strong_depth_probe and not self.question.is_trap:
                result.verdict = "VERIFIED"
                result.skill_verified = True
                result.authenticity_delta = 0.0
                result.trap_reveal_summary = (
                    "True-premise question answered with concrete depth as session time concluded."
                )
            else:
                result.verdict = "HUMAN_REVIEW"
                result.skill_verified = False
                result.authenticity_delta = -10.0
                result.trap_reveal_summary = (
                    "Session time expired before follow-up clarification; queued for human review."
                )

        base_auth = (
            self._practice_auth_score
            if (self.is_practice_mode and self._practice_auth_score is not None)
            else candidate.authenticity_score
        )
        new_auth = round(
            max(
                0.0,
                min(100.0, float(base_auth) + result.authenticity_delta),
            ),
            2,
        )

        skill_promoted = False
        if self.is_practice_mode:
            # Strict DB isolation: keep score & skill verification in memory only
            self._practice_auth_score = new_auth
            if result.skill_verified:
                target_lower = self.question.target_skill.strip().lower()
                matching_skill = next(
                    (
                        s
                        for s in candidate.skills
                        if s.skill_name.strip().lower() == target_lower
                    ),
                    None,
                )
                if matching_skill is not None:
                    self._practice_verified_skills.add(
                        matching_skill.skill_name.strip().lower()
                    )
                    skill_promoted = True
        else:
            candidate.authenticity_score = new_auth
            if result.skill_verified:
                target_lower = self.question.target_skill.strip().lower()
                matching_skill = next(
                    (
                        s
                        for s in candidate.skills
                        if s.skill_name.strip().lower() == target_lower
                    ),
                    None,
                )
                if matching_skill is not None:
                    matching_skill.is_verified = True
                    if matching_skill.source != "github_pr":
                        matching_skill.source = "interview_verified"
                    if not matching_skill.commit_summary:
                        matching_skill.commit_summary = (
                            f"Verified via Live Voice Double-Down Interrogation ({self.interview_type}): "
                            f"{result.reasoning}"
                        )
                    skill_promoted = True

            db.commit()

        reveal_summary = result.trap_reveal_summary or result.reasoning
        resolved_question = self.question
        resolved_index = self.question_index

        outcome = QuestionOutcomeItem(
            question_index=resolved_index,
            target_skill=resolved_question.target_skill,
            target_project=resolved_question.target_project,
            question_text=resolved_question.question_text,
            was_trap=resolved_question.is_trap,
            trap_concept=resolved_question.trap_concept,
            final_verdict=result.verdict,
            attempts_used=current_attempt,
            skill_promoted=skill_promoted,
            reasoning=result.reasoning,
            trap_reveal_summary=reveal_summary,
        )
        self.completed_outcomes.append(outcome)

        if resolved_index < self.total_questions and not time_expired:
            self.question_index = resolved_index + 1
            self.attempt_number = 1
            self.previous_answer = None
            self.follow_up_question = None
            self._in_depth_probe = False

            next_q = generate_interview_question(
                db,
                candidate_id=self.candidate_id,
                force_trap=self._planned_is_trap(self.question_index),
                preferred_skill=None,
                exclude_skills=self.asked_skills,
                exclude_questions=self.asked_questions,
                session_id=self.session_id,
            )
            self.question = next_q
            self.asked_questions.append(next_q.question_text)
            self.asked_skills.append(next_q.target_skill)

            # Strict poker face: never expose is_trap or trap_concept in next_question
            next_question_payload = {
                "question_index": self.question_index,
                "total_questions": self.total_questions,
                "target_skill": next_q.target_skill,
                "target_project": next_q.target_project,
                "question_text": next_q.question_text,
                "difficulty": next_q.difficulty,
            }

            return VoiceTurnResultPayload(
                session_id=self.session_id,
                session_mode=self.session_mode,
                policy_name=self.policy_name,
                attempt_number=current_attempt,
                verdict=result.verdict,
                follow_up_question=None,
                reasoning=None,
                trap_reveal=None,
                updated_authenticity_score=new_auth,
                skill_promoted=skill_promoted,
                is_session_complete=False,
                provider=result.provider,
                question_index=resolved_index,
                total_questions=self.total_questions,
                question_completed=True,
                next_question=next_question_payload,
                completed_outcomes=[],
                evaluation_summary=None,
            )

        self.is_complete = True
        self.stage = "complete"
        self.persist_official_session(db, status="completed")
        self.log_telemetry_summary()
        policy = get_active_audit_policy(db, drive_id=self.drive_id)
        official_count = int(
            db.scalar(
                select(func.count(InterviewLog.id)).where(
                    InterviewLog.candidate_id == candidate.id,
                    InterviewLog.verdict != "FOLLOW_UP",
                )
            )
            or 0
        )
        summary = build_session_evaluation_summary(
            candidate,
            self.completed_outcomes,
            policy=policy,
            official_questions_evaluated=official_count,
            authenticity_score_override=(
                self._practice_auth_score if self.is_practice_mode else None
            ),
            extra_verified_skills=(
                self._practice_verified_skills if self.is_practice_mode else None
            ),
        )
        reveal = TrapRevealPayload(
            was_trap=resolved_question.is_trap,
            trap_concept=resolved_question.trap_concept,
            trap_reveal_summary=reveal_summary,
            target_skill=resolved_question.target_skill,
        )

        return VoiceTurnResultPayload(
            session_id=self.session_id,
            session_mode=self.session_mode,
            policy_name=self.policy_name,
            attempt_number=current_attempt,
            verdict=result.verdict,
            follow_up_question=None,
            reasoning=result.reasoning,
            trap_reveal=reveal,
            updated_authenticity_score=new_auth,
            skill_promoted=skill_promoted,
            is_session_complete=True,
            provider=result.provider,
            question_index=resolved_index,
            total_questions=self.total_questions,
            question_completed=True,
            next_question=None,
            completed_outcomes=list(self.completed_outcomes),
            evaluation_summary=summary,
        )

    def finalize_early(self, db: Session) -> VoiceTurnResultPayload:
        """Compile completed outcomes and forensic evaluation summary when session ends early."""
        candidate = db.scalar(
            select(Candidate)
            .options(selectinload(Candidate.skills))
            .where(Candidate.id == self.candidate_id)
        )
        if candidate is None:
            raise CandidateNotFoundError(f"Candidate '{self.candidate_id}' not found")

        self.is_complete = True
        self.stage = "complete"
        self.persist_official_session(db, status="completed")
        self.log_telemetry_summary()
        policy = get_active_audit_policy(db, drive_id=self.drive_id)
        official_count = int(
            db.scalar(
                select(func.count(InterviewLog.id)).where(
                    InterviewLog.candidate_id == candidate.id,
                    InterviewLog.verdict != "FOLLOW_UP",
                )
            )
            or 0
        )
        summary = build_session_evaluation_summary(
            candidate,
            self.completed_outcomes,
            policy=policy,
            official_questions_evaluated=official_count,
            authenticity_score_override=(
                self._practice_auth_score if self.is_practice_mode else None
            ),
            extra_verified_skills=(
                self._practice_verified_skills if self.is_practice_mode else None
            ),
        )
        raw_auth = (
            self._practice_auth_score
            if (self.is_practice_mode and self._practice_auth_score is not None)
            else (candidate.authenticity_score or 0.0)
        )
        auth_score = round(float(raw_auth), 2)

        if self.completed_outcomes:
            last = self.completed_outcomes[-1]
            reveal = TrapRevealPayload(
                was_trap=last.was_trap,
                trap_concept=last.trap_concept,
                trap_reveal_summary=last.trap_reveal_summary,
                target_skill=last.target_skill,
            )
            return VoiceTurnResultPayload(
                session_id=self.session_id,
                session_mode=self.session_mode,
                policy_name=self.policy_name,
                attempt_number=last.attempts_used,
                verdict=last.final_verdict,
                follow_up_question=None,
                reasoning=last.reasoning,
                trap_reveal=reveal,
                updated_authenticity_score=auth_score,
                skill_promoted=last.skill_promoted,
                is_session_complete=True,
                provider="session_summary",
                question_index=last.question_index,
                total_questions=self.total_questions,
                question_completed=True,
                next_question=None,
                completed_outcomes=list(self.completed_outcomes),
                evaluation_summary=summary,
            )

        return VoiceTurnResultPayload(
            session_id=self.session_id,
            session_mode=self.session_mode,
            policy_name=self.policy_name,
            attempt_number=self.attempt_number,
            verdict="HUMAN_REVIEW",
            follow_up_question=None,
            reasoning="Session ended early before any question was completed.",
            trap_reveal=None,
            updated_authenticity_score=auth_score,
            skill_promoted=False,
            is_session_complete=True,
            provider="session_summary",
            question_index=self.question_index,
            total_questions=self.total_questions,
            question_completed=False,
            next_question=None,
            completed_outcomes=[],
            evaluation_summary=summary,
        )

    async def close(self) -> None:
        """Log session API telemetry summary and close the Live bridge if open."""
        self.log_telemetry_summary()
        if self.bridge is not None:
            await self.bridge.close()
            self.bridge = None


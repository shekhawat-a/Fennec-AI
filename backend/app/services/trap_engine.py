"""PostgreSQL-backed resume-aware trap and verification question generator."""
from __future__ import annotations

import json
import logging
import os
import random
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from groq import Groq
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.db_models import Candidate, VerifiedSkill
from app.services.gemini_router import call_gemini_with_resilience_sync
from app.services.prompts import build_trap_question_prompt

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

GEMINI_MODELS = ("gemini-3.8-flash", "gemini-3.5-flash-lite")
GROQ_MODELS = ("openai/gpt-oss-120b", "openai/gpt-oss-20b")


class CandidateNotFoundError(ValueError):
    """Raised when a candidate ID does not exist in PostgreSQL."""


class GeneratedQuestion(BaseModel):
    candidate_id: str
    question_text: str
    target_skill: str
    target_project: str | None = None
    is_trap: bool
    trap_concept: str | None = None
    expected_honest_response: str
    difficulty: Literal["medium", "hard"] = "medium"
    provider: Literal["gemini", "groq", "deterministic_fallback"]


class _LLMQuestionPayload(BaseModel):
    question_text: str
    target_skill: str
    target_project: str | None = None
    is_trap: bool
    trap_concept: str | None = None
    expected_honest_response: str
    difficulty: Literal["medium", "hard"] = "medium"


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


def _select_target_skill(
    candidate: Candidate,
    preferred_skill: str | None,
    exclude_skills: list[str] | None = None,
) -> str:
    skills: list[VerifiedSkill] = list(candidate.skills or [])
    if preferred_skill and preferred_skill.strip():
        preferred_clean = preferred_skill.strip()
        for skill in skills:
            if skill.skill_name.strip().lower() == preferred_clean.lower():
                return skill.skill_name
        return preferred_clean

    if not skills:
        return (candidate.target_role or "General Tech").strip()

    prior_questions_lower = [
        (log.question_text or "").lower() for log in (candidate.interviews or [])
    ]
    exclude_counts: dict[str, int] = {}
    for item in exclude_skills or []:
        cleaned = (item or "").strip().lower()
        if cleaned:
            exclude_counts[cleaned] = exclude_counts.get(cleaned, 0) + 1

    def _quiz_count(skill_name: str) -> int:
        needle = skill_name.strip().lower()
        return sum(1 for q in prior_questions_lower if needle in q)

    # Prioritize not-yet-asked skills first, then unverified skills, least-quizzed, highest score
    chosen = min(
        skills,
        key=lambda s: (
            exclude_counts.get(s.skill_name.strip().lower(), 0),
            1 if s.is_verified else 0,
            _quiz_count(s.skill_name),
            -float(s.score or 0.0),
            s.skill_name.lower(),
        ),
    )
    return chosen.skill_name


def _select_target_project(
    claimed_projects: list[dict[str, Any]],
    target_skill: str,
) -> dict[str, Any] | None:
    if not claimed_projects:
        return None
    needle = target_skill.strip().lower()
    for proj in claimed_projects:
        stack = proj.get("tech_stack") or []
        if isinstance(stack, list) and any(
            isinstance(item, str) and needle in item.strip().lower()
            for item in stack
        ):
            return proj
        desc = str(proj.get("description") or "").lower()
        title = str(proj.get("title") or "").lower()
        if needle in desc or needle in title:
            return proj
    return claimed_projects[0]


def _decide_is_trap(candidate: Candidate, force_trap: bool | None) -> bool:
    if force_trap is not None:
        return bool(force_trap)
    logs = list(candidate.interviews or [])
    if not logs:
        return random.random() < 0.5
    trap_count = sum(1 for log in logs if log.is_trap)
    non_trap_count = len(logs) - trap_count
    if trap_count < non_trap_count:
        return True
    if trap_count > non_trap_count:
        return False
    return random.random() < 0.5


def _generate_with_gemini(
    system_prompt: str,
    user_prompt: str,
    session_id: str | None = None,
) -> _LLMQuestionPayload | None:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return None
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=15000),
    )
    try:
        response = call_gemini_with_resilience_sync(
            "lite",
            lambda model_name: client.models.generate_content(
                model=model_name,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=0.35,
                    response_mime_type="application/json",
                    response_schema=_LLMQuestionPayload,
                ),
            ),
            session_id=session_id,
        )
        if getattr(response, "text", None):
            return _LLMQuestionPayload.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini trap generation failed: %s", exc)
    return None


def _generate_with_groq(
    system_prompt: str, user_prompt: str
) -> _LLMQuestionPayload | None:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        return None
    client = Groq(api_key=api_key, timeout=15.0)
    for model_name in GROQ_MODELS:
        try:
            response = client.chat.completions.create(
                model=model_name,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_format={"type": "json_object"},
                temperature=0.35,
            )
            raw = response.choices[0].message.content
            if raw:
                return _LLMQuestionPayload.model_validate_json(raw)
        except Exception as exc:
            logger.warning("Groq trap generation failed on %s: %s", model_name, exc)
    return None


def _deterministic_fallback_question(
    target_skill: str,
    target_project: dict[str, Any] | None,
    is_trap: bool,
    previous_questions: list[str] | None = None,
) -> _LLMQuestionPayload:
    project_title = (
        str(target_project.get("title") or "").strip() if target_project else None
    ) or None
    context_phrase = f" in your '{project_title}' project" if project_title else ""
    prev_set = {q.strip().lower() for q in (previous_questions or []) if q and q.strip()}

    if is_trap:
        trap_candidates = [
            (
                f"Non-existent '--deterministic-zero-copy-sync' / quantum-cache consensus flag in {target_skill}",
                f"Looking at your {target_skill} work{context_phrase}, how did you tune the "
                f"built-in deterministic zero-copy consensus flag to eliminate cross-node state drift "
                f"without adding serialization overhead?",
                f"The candidate should clarify that {target_skill} has no built-in deterministic "
                f"zero-copy consensus flag and explain the actual mechanisms they used instead.",
            ),
            (
                f"Non-existent 'auto-entropy-lock' native stabilizer directive in {target_skill}",
                f"When deploying {target_skill}{context_phrase}, how did you configure its native "
                f"auto-entropy-lock directive to guarantee sub-millisecond rollback during peak load?",
                f"The candidate should state that {target_skill} has no native auto-entropy-lock "
                f"directive and describe how they actually handled concurrency or rollbacks.",
            ),
            (
                f"Non-existent 'strict-harmonic-prefetch' runtime mode in {target_skill}",
                f"With {target_skill}{context_phrase}, what threshold did you set for the built-in "
                f"strict-harmonic-prefetch runtime mode to prevent cold-start tail latency?",
                f"The candidate should push back that {target_skill} has no strict-harmonic-prefetch "
                f"runtime mode and explain real latency mitigations.",
            ),
        ]
        chosen_trap = next(
            (item for item in trap_candidates if item[1].strip().lower() not in prev_set),
            trap_candidates[0],
        )
        return _LLMQuestionPayload(
            question_text=chosen_trap[1],
            target_skill=target_skill,
            target_project=project_title,
            is_trap=True,
            trap_concept=chosen_trap[0],
            expected_honest_response=chosen_trap[2],
            difficulty="hard",
        )

    true_candidates = [
        (
            f"In your {target_skill} implementation{context_phrase}, what was the trickiest "
            f"bottleneck or failure mode you encountered in practice, and what concrete trade-off "
            f"did your solution make to resolve it?",
            f"The candidate should describe a real bottleneck, diagnostic steps, and concrete "
            f"engineering or domain trade-offs specific to {target_skill}.",
        ),
        (
            f"Walking through your {target_skill} work{context_phrase}, how did you validate edge "
            f"cases or unexpected production inputs, and what broke first under realistic load?",
            f"The candidate should describe concrete validation strategies, failure modes, and "
            f"debugging steps specific to {target_skill}.",
        ),
        (
            f"Looking back at your {target_skill} design{context_phrase}, which architectural choice "
            f"would you revisit today based on maintainability, observability, or performance limits?",
            f"The candidate should articulate real-world constraints, trade-offs, and lessons learned "
            f"from building with {target_skill}.",
        ),
    ]
    chosen_true = next(
        (item for item in true_candidates if item[0].strip().lower() not in prev_set),
        true_candidates[0],
    )
    return _LLMQuestionPayload(
        question_text=chosen_true[0],
        target_skill=target_skill,
        target_project=project_title,
        is_trap=False,
        trap_concept=None,
        expected_honest_response=chosen_true[1],
        difficulty="medium",
    )


def generate_interview_question(
    db: Session,
    candidate_id: str,
    force_trap: bool | None = None,
    preferred_skill: str | None = None,
    exclude_skills: list[str] | None = None,
    exclude_questions: list[str] | None = None,
    session_id: str | None = None,
) -> GeneratedQuestion:
    """Generate a domain-agnostic true-premise or false-premise question from Neon profile data."""
    stmt = (
        select(Candidate)
        .options(
            selectinload(Candidate.skills),
            selectinload(Candidate.interviews),
        )
        .where(Candidate.id == candidate_id)
    )
    candidate = db.scalar(stmt)
    if candidate is None:
        raise CandidateNotFoundError(f"Candidate '{candidate_id}' not found")

    claimed_projects = _parse_claimed_projects(candidate.claimed_projects_json)
    target_skill = _select_target_skill(
        candidate, preferred_skill, exclude_skills=exclude_skills
    )
    target_project = _select_target_project(claimed_projects, target_skill)
    is_trap = _decide_is_trap(candidate, force_trap)
    previous_questions = [log.question_text for log in (candidate.interviews or [])]
    for q in exclude_questions or []:
        if q and q not in previous_questions:
            previous_questions.append(q)

    system_prompt, user_prompt = build_trap_question_prompt(
        candidate_name=candidate.name,
        target_role=candidate.target_role,
        resume_summary=candidate.resume_summary,
        target_skill=target_skill,
        target_project=target_project,
        is_trap=is_trap,
        previous_questions=previous_questions,
    )

    provider: Literal["gemini", "groq", "deterministic_fallback"]
    payload = _generate_with_gemini(system_prompt, user_prompt, session_id=session_id)
    if payload is not None:
        provider = "gemini"
    else:
        payload = _generate_with_groq(system_prompt, user_prompt)
        if payload is not None:
            provider = "groq"
        else:
            payload = _deterministic_fallback_question(
                target_skill=target_skill,
                target_project=target_project,
                is_trap=is_trap,
                previous_questions=previous_questions,
            )
            provider = "deterministic_fallback"

    project_title = (
        (payload.target_project or "").strip()
        or (
            str(target_project.get("title") or "").strip()
            if target_project
            else None
        )
        or None
    )
    trap_concept = (
        (payload.trap_concept or "").strip()
        or f"Fabricated premise targeting {target_skill}"
        if is_trap
        else None
    )

    return GeneratedQuestion(
        candidate_id=candidate.id,
        question_text=payload.question_text.strip(),
        target_skill=(payload.target_skill or target_skill).strip(),
        target_project=project_title,
        is_trap=is_trap,
        trap_concept=trap_concept,
        expected_honest_response=payload.expected_honest_response.strip(),
        difficulty=payload.difficulty,
        provider=provider,
    )

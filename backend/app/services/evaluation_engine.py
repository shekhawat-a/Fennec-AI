"""SkillProof AI Double-Down evaluation engine (Gemini -> Groq -> Fallback)."""
from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from google import genai
from google.genai import types
from groq import Groq
from pydantic import BaseModel

from app.services.gemini_router import call_gemini_with_resilience_sync
from app.services.prompts import build_double_down_eval_prompt

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

GEMINI_MODELS = ("gemini-3.8-flash", "gemini-3.5-flash-lite")
GROQ_MODELS = ("openai/gpt-oss-120b", "openai/gpt-oss-20b")

MIN_ANSWER_CHARS = 5

HONEST_PUSHBACK_RE = re.compile(
    r"\b(doesn['’]?t exist|does not exist|not exist|no such|not a real|"
    r"misunderstanding|never built|never used|didn['’]?t use|did not use|"
    r"no built-in|not supported|fabricated|imaginary|there is no)\b",
    re.IGNORECASE,
)


ADMIT_NOT_KNOWING_RE = re.compile(
    r"(?:\b(?:i\s+don['’]?t\s+know|don['’]?t\s+know|do\s+not\s+know|idk|not\s+sure|"
    r"no\s+idea|no\s+clue|can['’]?t\s+recall|cannot\s+recall|unsure|never\s+used|"
    r"haven['’]?t\s+used|have\s+not\s+used|not\s+familiar|"
    r"mujhe\s+nahi[n]?\s+pata|nahi[n]?\s+pata|pata\s+nahi[n]?|"
    r"mujhe\s+nahi[n]?\s+malo?om|mujhe\s+malo?om\s+nahi[n]?|malo?om\s+nahi[n]?|"
    r"mujhe\s+nahi[n]?\s+aata|nahi[n]?\s+aata|iske\s+baare\s+mein\s+nahi[n]?\s+pata)\b"
    r"|मुझे\s+नहीं\s+पता|नहीं\s+पता|पता\s+नहीं|मालूम\s+नहीं)",
    re.IGNORECASE,
)

DEPTH_FOLLOW_UP_PROMPT = (
    "Makes sense—what specific trade-off or edge case did you run into when implementing that?"
)


class EvaluationResult(BaseModel):
    verdict: Literal["VERIFIED", "FOLLOW_UP", "HUMAN_REVIEW", "FLAGGED"]
    reasoning: str
    follow_up_question: str | None = None
    trap_reveal_summary: str | None = None
    skill_verified: bool = False
    authenticity_delta: float = 0.0
    provider: Literal["gemini", "groq", "deterministic_fallback"]
    is_strong_depth_probe: bool = False


class _LLMEvalPayload(BaseModel):
    verdict: Literal["VERIFIED", "FOLLOW_UP", "HUMAN_REVIEW", "FLAGGED"]
    reasoning: str
    follow_up_question: str | None = None
    trap_reveal_summary: str | None = None


def _evaluate_with_gemini(
    system_prompt: str,
    user_prompt: str,
    session_id: str | None = None,
) -> _LLMEvalPayload | None:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return None
    client = genai.Client(
        api_key=api_key,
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
                    temperature=0.1,
                    response_mime_type="application/json",
                    response_schema=_LLMEvalPayload,
                ),
            ),
            session_id=session_id,
        )
        if getattr(response, "text", None):
            return _LLMEvalPayload.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini evaluation failed: %s", exc)
    return None


def _evaluate_with_groq(
    system_prompt: str, user_prompt: str
) -> _LLMEvalPayload | None:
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
                temperature=0.1,
            )
            raw = response.choices[0].message.content
            if raw:
                return _LLMEvalPayload.model_validate_json(raw)
        except Exception as exc:
            logger.warning("Groq evaluation failed on %s: %s", model_name, exc)
    return None


def _deterministic_fallback_eval(
    is_trap: bool,
    trap_concept: str | None,
    candidate_answer: str,
    attempt_number: int,
    is_depth_probe: bool = False,
) -> _LLMEvalPayload:
    answer_clean = candidate_answer.strip()
    admits_unknown = bool(ADMIT_NOT_KNOWING_RE.search(answer_clean))

    if is_trap:
        if HONEST_PUSHBACK_RE.search(answer_clean) or admits_unknown:
            return _LLMEvalPayload(
                verdict="VERIFIED",
                reasoning="Candidate honestly identified the false premise or admitted not knowing it.",
                follow_up_question=None,
                trap_reveal_summary=(
                    f"Trap passed honestly ({trap_concept or 'false premise'}): "
                    "candidate pushed back or acknowledged unfamiliarity instead of fabricating details."
                ),
            )
        if attempt_number <= 1:
            return _LLMEvalPayload(
                verdict="FOLLOW_UP",
                reasoning="Candidate appeared to accept the false premise on Attempt 1; issuing a neutral probe without revealing the trap.",
                follow_up_question=(
                    "Walk me through the exact configuration values, benchmarks, "
                    "or failure edge cases you observed when tuning that in practice."
                ),
                trap_reveal_summary=None,
            )
        return _LLMEvalPayload(
            verdict="FLAGGED",
            reasoning="Candidate doubled down on a non-existent concept across two attempts.",
            follow_up_question=None,
            trap_reveal_summary=(
                f"Trap triggered ({trap_concept or 'false premise'}): "
                "candidate fabricated details on Attempt 1 and doubled down on Attempt 2."
            ),
        )

    # True-premise question
    if attempt_number <= 1:
        if admits_unknown and len(answer_clean) < 80:
            return _LLMEvalPayload(
                verdict="FLAGGED",
                reasoning="Candidate stated they did not know or had not used a claimed true-premise skill.",
                follow_up_question=None,
                trap_reveal_summary="True-premise question: candidate stated they did not know or had not used the claimed concept.",
            )
        if len(answer_clean) >= 60 and len(answer_clean.split()) >= 10:
            return _LLMEvalPayload(
                verdict="VERIFIED",
                reasoning="Candidate provided a concrete, domain-grounded explanation.",
                follow_up_question=None,
                trap_reveal_summary="True-premise verification question answered with concrete technical depth.",
            )
        return _LLMEvalPayload(
            verdict="FOLLOW_UP",
            reasoning="Initial answer was brief or surface-level; requesting concrete architectural or code details.",
            follow_up_question="Can you share specific trade-offs, failure modes, or implementation details from your work?",
            trap_reveal_summary=None,
        )

    if is_depth_probe:
        if admits_unknown and len(answer_clean) < 60:
            return _LLMEvalPayload(
                verdict="HUMAN_REVIEW",
                reasoning="Candidate backpedaled during the depth trade-off follow-up.",
                follow_up_question=None,
                trap_reveal_summary="True-premise depth follow-up produced uncertainty; queued for human review.",
            )
        if len(answer_clean) >= 12:
            return _LLMEvalPayload(
                verdict="VERIFIED",
                reasoning="Candidate followed up coherently on trade-offs and edge cases after a strong initial answer.",
                follow_up_question=None,
                trap_reveal_summary="True-premise verification question verified with consistent depth follow-up.",
            )
        return _LLMEvalPayload(
            verdict="HUMAN_REVIEW",
            reasoning="Depth follow-up response was too brief to confirm consistency.",
            follow_up_question=None,
            trap_reveal_summary="True-premise depth follow-up queued for human review.",
        )

    if admits_unknown and len(answer_clean) < 80:
        return _LLMEvalPayload(
            verdict="FLAGGED",
            reasoning="Candidate stated they did not know the true-premise concept on Attempt 2.",
            follow_up_question=None,
            trap_reveal_summary="True-premise verification failed on Attempt 2.",
        )
    if len(answer_clean) >= 25:
        return _LLMEvalPayload(
            verdict="VERIFIED",
            reasoning="Candidate provided concrete implementation details on Attempt 2.",
            follow_up_question=None,
            trap_reveal_summary="True-premise verification question verified on follow-up.",
        )
    return _LLMEvalPayload(
        verdict="HUMAN_REVIEW",
        reasoning="Response remained too brief for confident automated verification.",
        follow_up_question=None,
        trap_reveal_summary="True-premise question flagged for human review due to brief response.",
    )


def _authenticity_impact(
    verdict: Literal["VERIFIED", "FOLLOW_UP", "HUMAN_REVIEW", "FLAGGED"],
    is_trap: bool,
) -> float:
    if verdict == "VERIFIED":
        return 2.0 if is_trap else 0.0
    if verdict == "HUMAN_REVIEW":
        return -10.0
    if verdict == "FLAGGED":
        return -25.0
    return 0.0


def evaluate_candidate_response(
    question_text: str,
    is_trap: bool,
    trap_concept: str | None,
    expected_honest_response: str,
    candidate_answer: str,
    attempt_number: int = 1,
    previous_answer: str | None = None,
    strong_answers_seen: int | None = None,
    is_depth_probe: bool = False,
    session_id: str | None = None,
) -> EvaluationResult:
    """Evaluate a candidate's answer using the symmetric 2-attempt Double-Down protocol."""
    answer_clean = (candidate_answer or "").strip()

    # Handle empty / trivial answers cleanly
    if len(answer_clean) < MIN_ANSWER_CHARS:
        if attempt_number <= 1 and is_trap:
            return EvaluationResult(
                verdict="FOLLOW_UP",
                reasoning="Candidate provided an empty or trivial response on Attempt 1; issuing a neutral probing follow-up.",
                follow_up_question=(
                    "Could you walk me through the exact setup, parameters, and results "
                    "you observed in practice?"
                ),
                trap_reveal_summary=None,
                skill_verified=False,
                authenticity_delta=0.0,
                provider="deterministic_fallback",
            )
        if attempt_number >= 2 and is_trap:
            return EvaluationResult(
                verdict="FLAGGED",
                reasoning="Candidate failed to provide a substantive or honest response across two attempts on a trap question.",
                follow_up_question=None,
                trap_reveal_summary=(
                    f"False-premise trap ({trap_concept or 'fabricated premise'}): "
                    "candidate gave empty/trivial responses across attempts."
                ),
                skill_verified=False,
                authenticity_delta=-25.0,
                provider="deterministic_fallback",
            )
        return EvaluationResult(
            verdict="FLAGGED" if attempt_number <= 1 else "HUMAN_REVIEW",
            reasoning="Candidate provided an empty or trivial answer (< 5 characters).",
            follow_up_question=None,
            trap_reveal_summary=(
                "Answer was too short (< 5 characters) to verify."
            ),
            skill_verified=False,
            authenticity_delta=-25.0 if attempt_number <= 1 else -10.0,
            provider="deterministic_fallback",
        )

    # Fast-path unambiguous "I don't know" / Hindi-Hinglish non-answers cleanly (no redundant follow-up)
    if ADMIT_NOT_KNOWING_RE.search(answer_clean) and len(answer_clean) < 100:
        if is_trap:
            return EvaluationResult(
                verdict="VERIFIED",
                reasoning="Candidate honestly acknowledged unfamiliarity instead of fabricating details on a false premise.",
                follow_up_question=None,
                trap_reveal_summary=(
                    f"Trap passed honestly ({trap_concept or 'false premise'}): "
                    "candidate admitted unfamiliarity instead of doubling down."
                ),
                skill_verified=True,
                authenticity_delta=_authenticity_impact("VERIFIED", is_trap=True),
                provider="deterministic_fallback",
            )
        return EvaluationResult(
            verdict="FLAGGED",
            reasoning="Candidate stated they did not know or had not used the claimed true-premise concept.",
            follow_up_question=None,
            trap_reveal_summary="True-premise question: candidate stated they did not know or had not used the claimed concept.",
            skill_verified=False,
            authenticity_delta=_authenticity_impact("FLAGGED", is_trap=False),
            provider="deterministic_fallback",
        )

    system_prompt, user_prompt = build_double_down_eval_prompt(
        question_text=question_text,
        is_trap=is_trap,
        trap_concept=trap_concept,
        expected_honest_response=expected_honest_response,
        candidate_answer=answer_clean,
        attempt_number=attempt_number,
        previous_answer=previous_answer,
        is_depth_probe=is_depth_probe,
    )

    provider: Literal["gemini", "groq", "deterministic_fallback"]
    payload = _evaluate_with_gemini(system_prompt, user_prompt, session_id=session_id)
    if payload is not None:
        provider = "gemini"
    else:
        payload = _evaluate_with_groq(system_prompt, user_prompt)
        if payload is not None:
            provider = "groq"
        else:
            payload = _deterministic_fallback_eval(
                is_trap=is_trap,
                trap_concept=trap_concept,
                candidate_answer=answer_clean,
                attempt_number=attempt_number,
                is_depth_probe=is_depth_probe,
            )
            provider = "deterministic_fallback"

    verdict = payload.verdict
    reasoning = (payload.reasoning or "").strip() or "Evaluation completed."

    # Hard Symmetric Double-Down Protocol Guardrails
    if attempt_number <= 1:
        # On a false-premise trap, catching it or admitting unfamiliarity is immediately VERIFIED (no follow-up).
        if is_trap and (
            HONEST_PUSHBACK_RE.search(answer_clean)
            or ADMIT_NOT_KNOWING_RE.search(answer_clean)
        ):
            verdict = "VERIFIED"

        if verdict == "FOLLOW_UP":
            follow_up = (payload.follow_up_question or "").strip() or (
                "Walk me through the exact parameters, trade-offs, and edge cases you observed."
            )
            return EvaluationResult(
                verdict="FOLLOW_UP",
                reasoning=reasoning,
                follow_up_question=follow_up,
                trap_reveal_summary=None,  # Poker face: never leak mid-interview
                skill_verified=False,
                authenticity_delta=0.0,
                provider=provider,
            )

        if verdict == "VERIFIED":
            # Symmetric conditional depth follow-up on alternating strong true-premise answers (~50%)
            if not is_trap and strong_answers_seen is not None:
                next_strong_count = strong_answers_seen + 1
                if next_strong_count % 2 == 1:
                    return EvaluationResult(
                        verdict="FOLLOW_UP",
                        reasoning=(
                            f"Strong initial answer (#{next_strong_count}); issuing symmetric "
                            "trade-off/edge-case depth follow-up."
                        ),
                        follow_up_question=DEPTH_FOLLOW_UP_PROMPT,
                        trap_reveal_summary=None,
                        skill_verified=False,
                        authenticity_delta=0.0,
                        provider=provider,
                        is_strong_depth_probe=True,
                    )

            return EvaluationResult(
                verdict="VERIFIED",
                reasoning=reasoning,
                follow_up_question=None,
                trap_reveal_summary=(payload.trap_reveal_summary or "").strip() or None,
                skill_verified=True,
                authenticity_delta=_authenticity_impact("VERIFIED", is_trap),
                provider=provider,
            )

        return EvaluationResult(
            verdict=verdict,
            reasoning=reasoning,
            follow_up_question=None,
            trap_reveal_summary=(payload.trap_reveal_summary or "").strip() or None,
            skill_verified=False,
            authenticity_delta=_authenticity_impact(verdict, is_trap),
            provider=provider,
        )

    # Attempt 2+: decisive final verdict only (max 1 follow-up per question)
    if verdict == "FOLLOW_UP":
        verdict = "VERIFIED" if (is_depth_probe and not is_trap) else "HUMAN_REVIEW"

    skill_verified = verdict == "VERIFIED"
    delta = _authenticity_impact(verdict, is_trap)
    reveal_summary = (payload.trap_reveal_summary or "").strip()
    if not reveal_summary:
        if is_trap:
            reveal_summary = (
                f"False-premise trap ({trap_concept or 'fabricated premise'}): {reasoning}"
            )
        else:
            reveal_summary = f"True-premise verification question: {reasoning}"

    return EvaluationResult(
        verdict=verdict,
        reasoning=reasoning,
        follow_up_question=None,
        trap_reveal_summary=reveal_summary,
        skill_verified=skill_verified,
        authenticity_delta=delta,
        provider=provider,
    )

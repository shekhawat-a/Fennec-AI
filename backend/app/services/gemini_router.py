"""2-tier Gemini model routing with 429/503 retry, Retry-After handling, and lite fallback."""
from __future__ import annotations

import asyncio
import inspect
import logging
import os
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv

from app.services.api_telemetry import GeminiTier, api_telemetry

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_REASONING_MODEL = "gemini-3.8-flash"
DEFAULT_GEMINI_LITE_MODEL = "gemini-3.5-flash-lite"
DEFAULT_GEMINI_LITE_FALLBACK_MODEL = "gemini-3.1-flash-lite"
DEFAULT_RETRY_BACKOFF_SECONDS = 1.2
MAX_RETRY_AFTER_SECONDS = 4.0


def get_gemini_reasoning_model() -> str:
    """Resolve reasoning tier model, honoring GEMINI_REASONING_MODEL or legacy GEMINI_MODEL."""
    return (
        os.getenv("GEMINI_REASONING_MODEL")
        or os.getenv("GEMINI_MODEL")
        or DEFAULT_GEMINI_REASONING_MODEL
    ).strip() or DEFAULT_GEMINI_REASONING_MODEL


def get_gemini_lite_model() -> str:
    """Resolve high-RPM lite tier model."""
    return (
        os.getenv("GEMINI_LITE_MODEL") or DEFAULT_GEMINI_LITE_MODEL
    ).strip() or DEFAULT_GEMINI_LITE_MODEL


def get_gemini_lite_fallback_model() -> str:
    """Resolve secondary lite fallback model."""
    return (
        os.getenv("GEMINI_LITE_FALLBACK_MODEL") or DEFAULT_GEMINI_LITE_FALLBACK_MODEL
    ).strip() or DEFAULT_GEMINI_LITE_FALLBACK_MODEL


def _extract_status_code(exc: Exception) -> int | None:
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int):
            return val
        try:
            if val is not None:
                return int(val)
        except (TypeError, ValueError):
            pass
    resp = getattr(exc, "response", None)
    if resp is not None:
        sc = getattr(resp, "status_code", None)
        if isinstance(sc, int):
            return sc
    return None


def is_rate_limit_error(exc: Exception) -> bool:
    """Return True if exception represents HTTP 429 / ResourceExhausted / quota exhaustion."""
    if _extract_status_code(exc) == 429:
        return True
    status = str(getattr(exc, "status", "") or "").upper()
    if status in ("RESOURCE_EXHAUSTED", "RATE_LIMIT_EXCEEDED", "TOO_MANY_REQUESTS"):
        return True
    cls_name = type(exc).__name__.lower()
    if any(tok in cls_name for tok in ("resourceexhausted", "toomanyrequests", "ratelimit")):
        return True
    msg = str(exc).lower()
    return any(
        tok in msg
        for tok in ("429", "resource_exhausted", "resource exhausted", "quota", "rate limit")
    )


def is_transient_server_error(exc: Exception) -> bool:
    """Return True if exception represents a transient HTTP 503 / UNAVAILABLE error."""
    if _extract_status_code(exc) == 503:
        return True
    status = str(getattr(exc, "status", "") or "").upper()
    if status == "UNAVAILABLE":
        return True
    cls_name = type(exc).__name__.lower()
    if "serviceunavailable" in cls_name:
        return True
    msg = str(exc).lower()
    return "503" in msg or "unavailable" in msg


def is_retryable_gemini_error(exc: Exception) -> bool:
    return is_rate_limit_error(exc) or is_transient_server_error(exc)


def extract_retry_after_seconds(
    exc: Exception,
    default: float = DEFAULT_RETRY_BACKOFF_SECONDS,
) -> float:
    """Extract Retry-After header/attribute clamped to <= 4.0s, or return default backoff."""
    raw_val: Any = getattr(exc, "retry_after", None)
    if raw_val is None:
        resp = getattr(exc, "response", None)
        headers = getattr(resp, "headers", None) if resp is not None else None
        if isinstance(headers, dict) or hasattr(headers, "items"):
            for k, v in headers.items():
                if str(k).lower() == "retry-after":
                    raw_val = v
                    break
    if raw_val is not None:
        try:
            parsed = float(str(raw_val).strip())
            if parsed > 0:
                return min(MAX_RETRY_AFTER_SECONDS, parsed)
        except (TypeError, ValueError):
            pass
    return default


def _invoke_call_fn(call_fn: Callable[..., Any], model_name: str) -> Any:
    """Invoke call_fn(model_name) or call_fn() if call_fn takes zero parameters."""
    try:
        sig = inspect.signature(call_fn)
        positional = [
            p
            for p in sig.parameters.values()
            if p.kind
            in (
                inspect.Parameter.POSITIONAL_ONLY,
                inspect.Parameter.POSITIONAL_OR_KEYWORD,
                inspect.Parameter.VAR_POSITIONAL,
            )
        ]
        if not positional:
            return call_fn()
    except (TypeError, ValueError):
        pass
    return call_fn(model_name)


async def call_gemini_with_resilience(
    tier: Literal["reasoning", "lite"],
    call_fn: Callable[..., Any],
    session_id: str | None = None,
    telemetry_tier: GeminiTier | None = None,
) -> Any:
    """Async Gemini call wrapper with 1 short 429/503 retry and reasoning->lite fallback."""
    primary_model = (
        get_gemini_reasoning_model()
        if tier == "reasoning"
        else get_gemini_lite_model()
    )
    primary_telemetry_tier: GeminiTier = telemetry_tier or tier

    async def _run(model_name: str) -> Any:
        if inspect.iscoroutinefunction(call_fn):
            result = _invoke_call_fn(call_fn, model_name)
        else:
            result = await asyncio.to_thread(_invoke_call_fn, call_fn, model_name)
        if inspect.isawaitable(result):
            return await result
        return result

    try:
        response = await _run(primary_model)
        api_telemetry.record_gemini_call(
            primary_telemetry_tier,
            primary_model,
            usage_metadata=getattr(response, "usage_metadata", None),
            session_id=session_id,
        )
        return response
    except Exception as first_exc:
        if not is_retryable_gemini_error(first_exc):
            raise

        delay = extract_retry_after_seconds(first_exc)
        api_telemetry.record_rate_limit("retry", "gemini", session_id=session_id)
        logger.warning(
            "Gemini %s call hit %s on %s; retrying once in %.2fs",
            tier,
            type(first_exc).__name__,
            primary_model,
            delay,
        )
        await asyncio.sleep(delay)

        try:
            response = await _run(primary_model)
            api_telemetry.record_gemini_call(
                primary_telemetry_tier,
                primary_model,
                usage_metadata=getattr(response, "usage_metadata", None),
                session_id=session_id,
            )
            return response
        except Exception as second_exc:
            if not is_retryable_gemini_error(second_exc):
                raise

            fallback_model: str | None = None
            fallback_telemetry_tier: GeminiTier = telemetry_tier or "lite"
            if tier == "reasoning":
                candidate_lite = get_gemini_lite_model()
                if candidate_lite != primary_model:
                    fallback_model = candidate_lite
                else:
                    sec_lite = get_gemini_lite_fallback_model()
                    if sec_lite != primary_model:
                        fallback_model = sec_lite
            else:
                sec_lite = get_gemini_lite_fallback_model()
                if sec_lite != primary_model:
                    fallback_model = sec_lite

            if not fallback_model:
                raise

            api_telemetry.record_rate_limit("fallback", "gemini", session_id=session_id)
            logger.warning(
                "Gemini %s model %s still rate-limited (%s); falling back once to %s",
                tier,
                primary_model,
                type(second_exc).__name__,
                fallback_model,
            )
            response = await _run(fallback_model)
            api_telemetry.record_gemini_call(
                fallback_telemetry_tier,
                fallback_model,
                usage_metadata=getattr(response, "usage_metadata", None),
                session_id=session_id,
            )
            return response


def call_gemini_with_resilience_sync(
    tier: Literal["reasoning", "lite"],
    call_fn: Callable[..., Any],
    session_id: str | None = None,
    telemetry_tier: GeminiTier | None = None,
) -> Any:
    """Synchronous Gemini call wrapper with 1 short 429/503 retry and reasoning->lite fallback."""
    primary_model = (
        get_gemini_reasoning_model()
        if tier == "reasoning"
        else get_gemini_lite_model()
    )
    primary_telemetry_tier: GeminiTier = telemetry_tier or tier

    try:
        response = _invoke_call_fn(call_fn, primary_model)
        api_telemetry.record_gemini_call(
            primary_telemetry_tier,
            primary_model,
            usage_metadata=getattr(response, "usage_metadata", None),
            session_id=session_id,
        )
        return response
    except Exception as first_exc:
        if not is_retryable_gemini_error(first_exc):
            raise

        delay = extract_retry_after_seconds(first_exc)
        api_telemetry.record_rate_limit("retry", "gemini", session_id=session_id)
        logger.warning(
            "Gemini %s call hit %s on %s; retrying once in %.2fs",
            tier,
            type(first_exc).__name__,
            primary_model,
            delay,
        )
        time.sleep(delay)

        try:
            response = _invoke_call_fn(call_fn, primary_model)
            api_telemetry.record_gemini_call(
                primary_telemetry_tier,
                primary_model,
                usage_metadata=getattr(response, "usage_metadata", None),
                session_id=session_id,
            )
            return response
        except Exception as second_exc:
            if not is_retryable_gemini_error(second_exc):
                raise

            fallback_model: str | None = None
            fallback_telemetry_tier: GeminiTier = telemetry_tier or "lite"
            if tier == "reasoning":
                candidate_lite = get_gemini_lite_model()
                if candidate_lite != primary_model:
                    fallback_model = candidate_lite
                else:
                    sec_lite = get_gemini_lite_fallback_model()
                    if sec_lite != primary_model:
                        fallback_model = sec_lite
            else:
                sec_lite = get_gemini_lite_fallback_model()
                if sec_lite != primary_model:
                    fallback_model = sec_lite

            if not fallback_model:
                raise

            api_telemetry.record_rate_limit("fallback", "gemini", session_id=session_id)
            logger.warning(
                "Gemini %s model %s still rate-limited (%s); falling back once to %s",
                tier,
                primary_model,
                type(second_exc).__name__,
                fallback_model,
            )
            response = _invoke_call_fn(call_fn, fallback_model)
            api_telemetry.record_gemini_call(
                fallback_telemetry_tier,
                fallback_model,
                usage_metadata=getattr(response, "usage_metadata", None),
                session_id=session_id,
            )
            return response

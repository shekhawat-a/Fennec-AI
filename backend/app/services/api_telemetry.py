"""Lightweight thread-safe in-memory API usage, token, and rate-limit telemetry."""
from __future__ import annotations

import os
import threading
import time
from collections import OrderedDict
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from typing import Any, Literal

MAX_TRACKED_SESSIONS = 100

GeminiTier = Literal["reasoning", "lite", "tts", "stt_fallback"]
RateLimitEvent = Literal["retry", "fallback"]


@dataclass
class TelemetryCounters:
    gemini_reasoning_calls: int = 0
    gemini_lite_calls: int = 0
    gemini_tts_calls: int = 0
    gemini_stt_fallback_calls: int = 0
    edge_tts_calls: int = 0
    edge_tts_cache_hits: int = 0
    groq_stt_calls: int = 0
    rate_limit_retries: int = 0
    rate_limit_fallbacks: int = 0
    prompt_tokens: int = 0
    output_tokens: int = 0

    def to_dict(self) -> dict[str, int]:
        return asdict(self)


def _to_non_negative_int(value: Any) -> int:
    if value is None:
        return 0
    try:
        parsed = int(value)
        return max(0, parsed)
    except (TypeError, ValueError):
        return 0


def _extract_token_counts(usage_metadata: Any) -> tuple[int, int]:
    """Safely extract (prompt_tokens, output_tokens) from Gemini usage_metadata."""
    if usage_metadata is None:
        return 0, 0

    if isinstance(usage_metadata, Mapping):
        prompt_raw = (
            usage_metadata.get("prompt_token_count")
            or usage_metadata.get("input_tokens")
            or usage_metadata.get("prompt_tokens")
        )
        output_raw = (
            usage_metadata.get("candidates_token_count")
            or usage_metadata.get("output_token_count")
            or usage_metadata.get("output_tokens")
        )
    else:
        prompt_raw = (
            getattr(usage_metadata, "prompt_token_count", None)
            or getattr(usage_metadata, "input_tokens", None)
            or getattr(usage_metadata, "prompt_tokens", None)
        )
        output_raw = (
            getattr(usage_metadata, "candidates_token_count", None)
            or getattr(usage_metadata, "output_token_count", None)
            or getattr(usage_metadata, "output_tokens", None)
        )

    return _to_non_negative_int(prompt_raw), _to_non_negative_int(output_raw)


def _parse_int_header(headers: Mapping[str, Any], key: str) -> int | None:
    for k, v in headers.items():
        if str(k).lower() == key:
            try:
                return int(str(v).strip())
            except (TypeError, ValueError):
                return None
    return None


def _parse_str_header(headers: Mapping[str, Any], key: str) -> str | None:
    for k, v in headers.items():
        if str(k).lower() == key:
            cleaned = str(v).strip()
            return cleaned or None
    return None


class APITelemetryTracker:
    """Thread-safe and async-safe tracker for process totals and recent sessions."""

    def __init__(self, max_sessions: int = MAX_TRACKED_SESSIONS) -> None:
        self._max_sessions = max(1, int(max_sessions))
        self._lock = threading.Lock()
        self._started_monotonic = time.monotonic()
        self._totals = TelemetryCounters()
        self._sessions: OrderedDict[str, TelemetryCounters] = OrderedDict()
        self._groq_remaining_requests: int | None = None
        self._groq_remaining_tokens: int | None = None
        self._groq_reset_requests: str | None = None

    def reset(self) -> None:
        """Reset all tracked counters and header snapshots (primarily for tests)."""
        with self._lock:
            self._started_monotonic = time.monotonic()
            self._totals = TelemetryCounters()
            self._sessions.clear()
            self._groq_remaining_requests = None
            self._groq_remaining_tokens = None
            self._groq_reset_requests = None

    def _get_or_create_session_locked(self, session_id: str) -> TelemetryCounters:
        existing = self._sessions.get(session_id)
        if existing is not None:
            self._sessions.move_to_end(session_id)
            return existing
        created = TelemetryCounters()
        self._sessions[session_id] = created
        while len(self._sessions) > self._max_sessions:
            self._sessions.popitem(last=False)
        return created

    def record_gemini_call(
        self,
        tier: GeminiTier,
        model: str,
        usage_metadata: Any = None,
        session_id: str | None = None,
    ) -> None:
        """Record a successful Gemini call, tier counter, and optional token counts."""
        _ = model  # Accepted for structured call tracking without storing sensitive metadata
        in_tokens, out_tokens = _extract_token_counts(usage_metadata)

        field_map = {
            "reasoning": "gemini_reasoning_calls",
            "lite": "gemini_lite_calls",
            "tts": "gemini_tts_calls",
            "stt_fallback": "gemini_stt_fallback_calls",
        }
        field_name = field_map.get(tier, "gemini_lite_calls")

        with self._lock:
            setattr(self._totals, field_name, getattr(self._totals, field_name) + 1)
            self._totals.prompt_tokens += in_tokens
            self._totals.output_tokens += out_tokens
            if session_id:
                session = self._get_or_create_session_locked(session_id)
                setattr(session, field_name, getattr(session, field_name) + 1)
                session.prompt_tokens += in_tokens
                session.output_tokens += out_tokens

    def record_edge_tts(
        self,
        cache_hit: bool = False,
        session_id: str | None = None,
    ) -> None:
        """Record an Edge-TTS synthesis call and whether it hit the phrase cache."""
        with self._lock:
            self._totals.edge_tts_calls += 1
            if cache_hit:
                self._totals.edge_tts_cache_hits += 1
            if session_id:
                session = self._get_or_create_session_locked(session_id)
                session.edge_tts_calls += 1
                if cache_hit:
                    session.edge_tts_cache_hits += 1

    def update_groq_headers(self, headers: Mapping[str, Any] | None) -> None:
        """Capture latest Groq x-ratelimit-* response headers if present."""
        if not headers:
            return
        rem_req = _parse_int_header(headers, "x-ratelimit-remaining-requests")
        rem_tok = _parse_int_header(headers, "x-ratelimit-remaining-tokens")
        reset_req = _parse_str_header(headers, "x-ratelimit-reset-requests")
        with self._lock:
            if rem_req is not None:
                self._groq_remaining_requests = rem_req
            if rem_tok is not None:
                self._groq_remaining_tokens = rem_tok
            if reset_req is not None:
                self._groq_reset_requests = reset_req

    def record_groq_stt(
        self,
        headers: Mapping[str, Any] | None = None,
        session_id: str | None = None,
    ) -> None:
        """Record a Groq Whisper STT call and update rate-limit header snapshot."""
        rem_req = (
            _parse_int_header(headers, "x-ratelimit-remaining-requests")
            if headers
            else None
        )
        rem_tok = (
            _parse_int_header(headers, "x-ratelimit-remaining-tokens")
            if headers
            else None
        )
        reset_req = (
            _parse_str_header(headers, "x-ratelimit-reset-requests")
            if headers
            else None
        )

        with self._lock:
            self._totals.groq_stt_calls += 1
            if rem_req is not None:
                self._groq_remaining_requests = rem_req
            if rem_tok is not None:
                self._groq_remaining_tokens = rem_tok
            if reset_req is not None:
                self._groq_reset_requests = reset_req
            if session_id:
                session = self._get_or_create_session_locked(session_id)
                session.groq_stt_calls += 1

    def record_rate_limit(
        self,
        event: RateLimitEvent,
        provider: str,
        session_id: str | None = None,
    ) -> None:
        """Record a rate-limit retry or fallback event."""
        _ = provider
        with self._lock:
            if event == "retry":
                self._totals.rate_limit_retries += 1
            elif event == "fallback":
                self._totals.rate_limit_fallbacks += 1
            if session_id:
                session = self._get_or_create_session_locked(session_id)
                if event == "retry":
                    session.rate_limit_retries += 1
                elif event == "fallback":
                    session.rate_limit_fallbacks += 1

    def get_session_counters(self, session_id: str) -> dict[str, int]:
        """Return a copy of the counters for a given session ID."""
        with self._lock:
            s = self._sessions.get(session_id)
            return s.to_dict() if s is not None else TelemetryCounters().to_dict()

    def format_session_summary(self, session_id: str) -> str:
        """Format a crisp 1-line telemetry summary for a completed or cleaned-up session."""
        with self._lock:
            s = self._sessions.get(session_id)
            snapshot = TelemetryCounters(**asdict(s)) if s is not None else TelemetryCounters()

        summary = (
            f"[API TELEMETRY] session={session_id} | "
            f"Gemini Flash: {snapshot.gemini_reasoning_calls} | "
            f"Gemini Lite: {snapshot.gemini_lite_calls} | "
            f"Edge-TTS: {snapshot.edge_tts_calls} ({snapshot.edge_tts_cache_hits} cached, 0 quota) | "
            f"Groq STT: {snapshot.groq_stt_calls} | "
            f"Tokens: {snapshot.prompt_tokens} in / {snapshot.output_tokens} out | "
            f"429 Retries/Fallbacks: {snapshot.rate_limit_retries}/{snapshot.rate_limit_fallbacks}"
        )
        if snapshot.gemini_tts_calls > 0 or snapshot.gemini_stt_fallback_calls > 0:
            summary += (
                f" | Gemini TTS: {snapshot.gemini_tts_calls}"
                f" | Gemini STT Fallback: {snapshot.gemini_stt_fallback_calls}"
            )
        return summary

    def get_snapshot(self) -> dict[str, Any]:
        """Return process-wide telemetry counters, active model names, and Groq limits (zero secrets)."""
        reasoning_model = (
            os.getenv("GEMINI_REASONING_MODEL")
            or os.getenv("GEMINI_MODEL")
            or "gemini-3.8-flash"
        ).strip() or "gemini-3.8-flash"
        lite_model = (
            os.getenv("GEMINI_LITE_MODEL") or "gemini-3.5-flash-lite"
        ).strip() or "gemini-3.5-flash-lite"
        lite_fallback_model = (
            os.getenv("GEMINI_LITE_FALLBACK_MODEL") or "gemini-3.1-flash-lite"
        ).strip() or "gemini-3.1-flash-lite"
        tts_model = (
            os.getenv("GEMINI_TTS_MODEL") or "gemini-3.8-flash-lite-tts"
        ).strip() or "gemini-3.8-flash-lite-tts"

        raw_order = (os.getenv("TTS_PROVIDER_ORDER") or "edge,gemini").strip()
        provider_order = [
            item.strip().lower() for item in raw_order.split(",") if item.strip()
        ] or ["edge", "gemini"]
        first_tts = provider_order[0]
        primary_tts_provider = "edge_tts" if first_tts in ("edge", "edge_tts") else "gemini_tts"

        with self._lock:
            totals_dict = self._totals.to_dict()
            tracked_sessions = len(self._sessions)
            uptime_seconds = round(max(0.0, time.monotonic() - self._started_monotonic), 2)
            groq_rem_req = self._groq_remaining_requests
            groq_rem_tok = self._groq_remaining_tokens
            groq_reset_req = self._groq_reset_requests

        return {
            "uptime_seconds": uptime_seconds,
            "tracked_sessions_count": tracked_sessions,
            "primary_tts_provider": primary_tts_provider,
            "tts_provider_order": provider_order,
            "active_models": {
                "gemini_reasoning": reasoning_model,
                "gemini_lite": lite_model,
                "gemini_lite_fallback": lite_fallback_model,
                "gemini_tts": tts_model,
                "groq_stt": "whisper-large-v3-turbo",
            },
            "totals": totals_dict,
            "groq_remaining_requests": groq_rem_req,
            "groq_remaining_tokens": groq_rem_tok,
            "groq_reset_requests": groq_reset_req,
        }


api_telemetry = APITelemetryTracker()

"""Deterministic proctoring telemetry, unified strike escalation, and integrity scoring engine."""
from __future__ import annotations

import math
import os
from datetime import datetime, timezone
from typing import Any, Literal, Sequence

ProctorSeverity = Literal["low", "medium", "high"]
ProctorVerdict = Literal[
    "CLEAN",
    "REVIEW_RECOMMENDED",
    "HIGH_RISK",
    "TERMINATED_MALPRACTICE",
]

MAX_PROCTOR_EVENTS = 100
PROCTOR_COOLDOWN_SECONDS = 4.0
MAX_DEVICE_STRIKES = 2
DEVICE_GRACE_COOLDOWN_SEC = 10.0
FACE_ABSENT_MIN_DURATION_MS = 3000
GAZE_MEDIUM_THRESHOLD_MS = 6000
MAX_DETAIL_LENGTH = 300
MAX_DEVICE_LABEL_LENGTH = 100


def _load_max_total_strikes() -> int:
    raw = (os.getenv("PROCTOR_MAX_STRIKES") or "").strip()
    if not raw:
        return 3
    try:
        return max(1, int(raw))
    except ValueError:
        return 3


MAX_TOTAL_STRIKES = _load_max_total_strikes()

PER_CODE_GRACE_COOLDOWNS: dict[str, float] = {
    "PROHIBITED_DEVICE": 10.0,
    "MULTIPLE_FACES": 10.0,
    "CAMERA_BLOCKED": 10.0,
    "FACE_ABSENT": 10.0,
    "GAZE_DEVIATION": 10.0,
    "TAB_SWITCHED": 6.0,
    "WINDOW_BLUR": 6.0,
}

COOLDOWN_GROUPS: dict[str, str] = {
    "TAB_SWITCHED": "FOCUS_LOSS",
    "WINDOW_BLUR": "FOCUS_LOSS",
}

MALPRACTICE_STRIKE_CODES: frozenset[str] = frozenset(PER_CODE_GRACE_COOLDOWNS.keys())

ALLOWED_PROCTOR_CODES: frozenset[str] = frozenset(
    set(PER_CODE_GRACE_COOLDOWNS.keys()) | {"PROCTOR_UNAVAILABLE"}
)


def _coerce_non_negative_int(value: Any, default: int = 0) -> int:
    if isinstance(value, bool) or value is None:
        return default
    try:
        parsed = float(value)
        if not math.isfinite(parsed):
            return default
        return max(0, int(parsed))
    except (TypeError, ValueError):
        return default


def _coerce_positive_int(value: Any) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed >= 1 else None


def _coerce_confidence(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(parsed):
        return None
    return round(max(0.0, min(1.0, parsed)), 3)


def _coerce_device_label(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return cleaned[:MAX_DEVICE_LABEL_LENGTH]


def _coerce_detail(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if len(text) > MAX_DETAIL_LENGTH:
        return text[:MAX_DETAIL_LENGTH]
    return text


def evaluate_event_rule(code: str, duration_ms: int) -> tuple[ProctorSeverity, float]:
    """Return canonical (severity, penalty_points) for a validated proctor event code."""
    clean_duration = max(0, int(duration_ms))
    if code == "PROHIBITED_DEVICE":
        return ("high", 35.0)
    if code == "MULTIPLE_FACES":
        return ("high", 22.0)
    if code == "TAB_SWITCHED":
        return ("high", 15.0)
    if code == "CAMERA_BLOCKED":
        return ("high", 20.0)
    if code == "FACE_ABSENT":
        penalty = 10.0 if clean_duration >= FACE_ABSENT_MIN_DURATION_MS else 0.0
        return ("medium", penalty)
    if code == "GAZE_DEVIATION":
        if clean_duration >= GAZE_MEDIUM_THRESHOLD_MS:
            return ("medium", 8.0)
        return ("low", 4.0)
    if code == "WINDOW_BLUR":
        return ("medium", 8.0)
    if code == "PROCTOR_UNAVAILABLE":
        return ("low", 0.0)
    raise ValueError(f"Unsupported proctor event code: {code}")


def _build_normalized_event(
    raw_payload: Any,
    *,
    timestamp_sec: int | None = None,
    question_index: int | None = None,
    strike_number: int | None = None,
) -> dict[str, Any] | None:
    if not isinstance(raw_payload, dict):
        return None

    raw_code = raw_payload.get("code")
    if not isinstance(raw_code, str):
        return None
    code = raw_code.strip().upper()
    if code not in ALLOWED_PROCTOR_CODES:
        return None

    duration_ms = _coerce_non_negative_int(raw_payload.get("duration_ms"), default=0)
    resolved_ts = (
        max(0, int(timestamp_sec))
        if timestamp_sec is not None
        else _coerce_non_negative_int(raw_payload.get("timestamp_sec"), default=0)
    )
    resolved_q_idx = (
        _coerce_positive_int(question_index)
        if question_index is not None
        else _coerce_positive_int(raw_payload.get("question_index"))
    )
    resolved_strike = (
        _coerce_positive_int(strike_number)
        if strike_number is not None
        else _coerce_positive_int(raw_payload.get("strike_number"))
    )
    device_label = _coerce_device_label(raw_payload.get("device_label"))
    confidence = _coerce_confidence(raw_payload.get("confidence"))
    detail = _coerce_detail(raw_payload.get("detail"))
    severity, _ = evaluate_event_rule(code, duration_ms)

    return {
        "code": code,
        "severity": severity,
        "timestamp_sec": resolved_ts,
        "duration_ms": duration_ms,
        "question_index": resolved_q_idx,
        "detail": detail,
        "device_label": device_label,
        "confidence": confidence,
        "strike_number": resolved_strike,
    }


def record_event(
    events: list[dict[str, Any]],
    raw_payload: Any,
    *,
    timestamp_sec: int | None = None,
    question_index: int | None = None,
    strike_number: int | None = None,
    cooldown_seconds: float = PROCTOR_COOLDOWN_SECONDS,
    max_events: int = MAX_PROCTOR_EVENTS,
    now_monotonic: float | None = None,
    last_mono_by_code: dict[str, float] | None = None,
) -> dict[str, Any] | None:
    """Validate, deduplicate (cooldown per code), cap at 100, and append an event."""
    if len(events) >= max_events:
        return None

    normalized = _build_normalized_event(
        raw_payload,
        timestamp_sec=timestamp_sec,
        question_index=question_index,
        strike_number=strike_number,
    )
    if normalized is None:
        return None

    code = normalized["code"]
    if now_monotonic is not None and last_mono_by_code is not None:
        prev_mono = last_mono_by_code.get(code)
        if prev_mono is not None and (now_monotonic - prev_mono) < cooldown_seconds:
            return None
    else:
        for existing in reversed(events):
            if isinstance(existing, dict) and existing.get("code") == code:
                prev_ts = _coerce_non_negative_int(existing.get("timestamp_sec"), default=0)
                if abs(normalized["timestamp_sec"] - prev_ts) < cooldown_seconds:
                    return None
                break

    events.append(normalized)
    if now_monotonic is not None and last_mono_by_code is not None:
        last_mono_by_code[code] = now_monotonic
    return normalized


def normalize_proctor_events(
    raw_events: Any,
    *,
    cooldown_seconds: float = PROCTOR_COOLDOWN_SECONDS,
    max_events: int = MAX_PROCTOR_EVENTS,
) -> list[dict[str, Any]]:
    """Sanitize, deduplicate, and cap a list of raw proctor event dictionaries."""
    if not isinstance(raw_events, list):
        return []
    normalized: list[dict[str, Any]] = []
    for item in raw_events:
        record_event(
            normalized,
            item,
            cooldown_seconds=cooldown_seconds,
            max_events=max_events,
        )
    return normalized


def _format_warning_message(
    code: str,
    strike: int,
    max_strikes: int,
    device_label: str | None,
    device_strikes: int,
    max_device_strikes: int,
) -> str:
    reminder = (
        "repeated violations will terminate your interview and notify the recruiter."
    )
    if code == "PROHIBITED_DEVICE":
        device_desc = device_label or "smart device"
        return (
            f"Warning {strike} of {max_strikes}: Unauthorized smart device ({device_desc}) "
            f"detected (device strike {device_strikes}/{max_device_strikes}). Remove it from "
            f"camera view immediately—{reminder}"
        )
    descriptions: dict[str, str] = {
        "MULTIPLE_FACES": "Multiple faces detected in camera frame. Ensure you are alone",
        "CAMERA_BLOCKED": "Camera feed blocked or obstructed. Uncover your webcam immediately",
        "TAB_SWITCHED": "Tab switch detected. Keep the interview tab active at all times",
        "WINDOW_BLUR": "Window focus lost. Stay focused on the interview window",
        "FACE_ABSENT": "Face absent from camera view. Stay centered in front of your webcam",
        "GAZE_DEVIATION": "Sustained off-screen gaze detected. Keep your eyes on the screen",
    }
    detail_msg = descriptions.get(code, f"Proctoring violation ({code}) detected")
    return f"Warning {strike} of {max_strikes}: {detail_msg}—{reminder}"


class ProctorSessionTracker:
    """Per-session proctoring tracker enforcing per-code grace cooldowns and unified strikes."""

    def __init__(
        self,
        *,
        cooldown_seconds: float | None = None,
        max_total_strikes: int | None = None,
        max_device_strikes: int = MAX_DEVICE_STRIKES,
        max_events: int = MAX_PROCTOR_EVENTS,
    ) -> None:
        self._cooldown_seconds = cooldown_seconds
        self._max_total_strikes = max_total_strikes
        self.max_device_strikes = max(1, int(max_device_strikes))
        self.max_events = max(1, int(max_events))
        self.events: list[dict[str, Any]] = []
        self.total_strikes: int = 0
        self.device_strikes: int = 0
        self.terminated_for_malpractice: bool = False
        self.termination_reason: str | None = None
        self._last_mono_by_code: dict[str, float] = {}
        self._last_strike_mono_by_code: dict[str, float] = {}
        self._last_strike_ts_by_code: dict[str, int] = {}

    @property
    def cooldown_seconds(self) -> float:
        return (
            PROCTOR_COOLDOWN_SECONDS
            if self._cooldown_seconds is None
            else self._cooldown_seconds
        )

    @property
    def max_total_strikes(self) -> int:
        if self._max_total_strikes is not None:
            return max(1, int(self._max_total_strikes))
        return _load_max_total_strikes()

    def reset(self) -> None:
        self.events = []
        self.total_strikes = 0
        self.device_strikes = 0
        self.terminated_for_malpractice = False
        self.termination_reason = None
        self._last_mono_by_code = {}
        self._last_strike_mono_by_code = {}
        self._last_strike_ts_by_code = {}

    def _grace_for_code(self, code: str) -> float:
        return PER_CODE_GRACE_COOLDOWNS.get(code, self.cooldown_seconds)

    @staticmethod
    def _cooldown_key(code: str) -> str:
        return COOLDOWN_GROUPS.get(code, code)

    def _is_within_code_grace(
        self, code: str, now_monotonic: float | None, timestamp_sec: int
    ) -> bool:
        grace = self._grace_for_code(code)
        key = self._cooldown_key(code)
        if now_monotonic is not None and key in self._last_strike_mono_by_code:
            return (now_monotonic - self._last_strike_mono_by_code[key]) < grace
        if key in self._last_strike_ts_by_code:
            return abs(timestamp_sec - self._last_strike_ts_by_code[key]) < grace
        return False

    def process_event(
        self,
        raw_payload: Any,
        *,
        timestamp_sec: int | None = None,
        question_index: int | None = None,
        now_monotonic: float | None = None,
    ) -> dict[str, Any]:
        """Process a proctoring telemetry frame and return the deterministic action."""
        if self.terminated_for_malpractice:
            return {"action": "ignored", "accepted": False, "reason": "already_terminated"}

        normalized = _build_normalized_event(
            raw_payload,
            timestamp_sec=timestamp_sec,
            question_index=question_index,
        )
        if normalized is None:
            return {"action": "ignored", "accepted": False, "reason": "invalid_payload"}

        code = normalized["code"]
        if code == "PROCTOR_UNAVAILABLE":
            recorded = record_event(
                self.events,
                raw_payload,
                timestamp_sec=timestamp_sec,
                question_index=question_index,
                cooldown_seconds=self.cooldown_seconds,
                max_events=self.max_events,
                now_monotonic=now_monotonic,
                last_mono_by_code=self._last_mono_by_code,
            )
            return {
                "action": "recorded",
                "accepted": recorded is not None,
                "code": code,
                "event": recorded,
            }

        if self._is_within_code_grace(code, now_monotonic, normalized["timestamp_sec"]):
            return {
                "action": "grace_ignored",
                "accepted": False,
                "code": code,
                "strike": self.total_strikes,
                "max_strikes": self.max_total_strikes,
                "device_strikes": self.device_strikes,
                "max_device_strikes": self.max_device_strikes,
                "device_label": normalized["device_label"],
            }

        self.total_strikes += 1
        if code == "PROHIBITED_DEVICE":
            self.device_strikes += 1

        normalized["strike_number"] = self.total_strikes
        if len(self.events) < self.max_events:
            self.events.append(normalized)
        elif self.events:
            self.events[-1] = normalized

        cooldown_key = self._cooldown_key(code)
        if now_monotonic is not None:
            self._last_strike_mono_by_code[cooldown_key] = now_monotonic
        self._last_strike_ts_by_code[cooldown_key] = normalized["timestamp_sec"]

        max_total = self.max_total_strikes
        if (
            self.device_strikes >= self.max_device_strikes
            or self.total_strikes >= max_total
        ):
            self.terminated_for_malpractice = True
            if code == "PROHIBITED_DEVICE" and self.device_strikes >= self.max_device_strikes:
                device_desc = normalized["device_label"] or "smart device"
                self.termination_reason = (
                    f"Session terminated: repeated unauthorized smart device detected "
                    f"({device_desc}, {self.device_strikes}/{self.max_device_strikes} strikes)"
                )
            else:
                self.termination_reason = (
                    f"Session terminated after {self.total_strikes} repeated proctoring "
                    f"violations (latest: {code})"
                )
            return {
                "action": "terminate",
                "accepted": True,
                "event": normalized,
                "code": code,
                "strike": self.total_strikes,
                "max_strikes": max_total,
                "device_strikes": self.device_strikes,
                "max_device_strikes": self.max_device_strikes,
                "device_label": normalized["device_label"],
                "reason": self.termination_reason,
                "message": (
                    "Interview terminated due to repeated malpractice activity. "
                    "This incident has been logged and reported to the recruiter."
                ),
            }

        grace_int = int(round(self._grace_for_code(code)))
        return {
            "action": "warn",
            "accepted": True,
            "event": normalized,
            "code": code,
            "strike": self.total_strikes,
            "max_strikes": max_total,
            "device_strikes": self.device_strikes,
            "max_device_strikes": self.max_device_strikes,
            "grace_seconds": grace_int,
            "device_label": normalized["device_label"],
            "message": _format_warning_message(
                code=code,
                strike=self.total_strikes,
                max_strikes=max_total,
                device_label=normalized["device_label"],
                device_strikes=self.device_strikes,
                max_device_strikes=self.max_device_strikes,
            ),
        }

    def build_summary(self) -> dict[str, Any]:
        return compute_proctor_summary(
            self.events,
            terminated_for_malpractice=self.terminated_for_malpractice,
            termination_reason=self.termination_reason,
            total_strikes=self.total_strikes,
            max_total_strikes=self.max_total_strikes,
            device_strikes=self.device_strikes,
        )


def compute_proctor_summary(
    events: list[dict[str, Any]] | None,
    *,
    terminated_for_malpractice: bool = False,
    termination_reason: str | None = None,
    total_strikes: int | None = None,
    max_total_strikes: int | None = None,
    device_strikes: int | None = None,
) -> dict[str, Any]:
    """Compute deterministic integrity score, verdict, strike counts, and aggregate metrics."""
    score = 100.0
    total_events = 0
    high_severity_count = 0
    counts_by_code: dict[str, int] = {}
    max_strike_seen = 0
    non_exempt_count = 0

    for item in events or []:
        normalized = _build_normalized_event(item)
        if normalized is None:
            continue
        code = normalized["code"]
        duration_ms = normalized["duration_ms"]
        severity, penalty = evaluate_event_rule(code, duration_ms)

        score -= penalty
        total_events += 1
        counts_by_code[code] = counts_by_code.get(code, 0) + 1
        if severity == "high":
            high_severity_count += 1
        if code != "PROCTOR_UNAVAILABLE":
            non_exempt_count += 1
        if normalized["strike_number"]:
            max_strike_seen = max(max_strike_seen, int(normalized["strike_number"]))

    resolved_max_strikes = (
        max(1, int(max_total_strikes))
        if max_total_strikes is not None
        else _load_max_total_strikes()
    )
    resolved_total_strikes = (
        max(0, int(total_strikes))
        if total_strikes is not None
        else max(non_exempt_count, max_strike_seen)
    )
    resolved_device_strikes = (
        max(0, int(device_strikes))
        if device_strikes is not None
        else counts_by_code.get("PROHIBITED_DEVICE", 0)
    )
    is_terminated = bool(terminated_for_malpractice)

    if is_terminated:
        integrity_score = round(max(0.0, min(15.0, score)), 2)
        verdict: ProctorVerdict = "TERMINATED_MALPRACTICE"
    else:
        integrity_score = round(max(0.0, min(100.0, score)), 2)
        if integrity_score < 60.0 or high_severity_count >= 2:
            verdict = "HIGH_RISK"
        elif integrity_score < 85.0 or high_severity_count == 1:
            verdict = "REVIEW_RECOMMENDED"
        else:
            verdict = "CLEAN"

    return {
        "integrity_score": integrity_score,
        "verdict": verdict,
        "total_events": total_events,
        "high_severity_count": high_severity_count,
        "total_strikes": resolved_total_strikes,
        "max_total_strikes": resolved_max_strikes,
        "device_strikes": resolved_device_strikes,
        "terminated_for_malpractice": is_terminated,
        "termination_reason": termination_reason if is_terminated else None,
        "counts_by_code": counts_by_code,
    }


def count_proctor_alerts(counts_by_code: dict[str, int] | None) -> int:
    """Count actionable proctoring alerts (excluding technical PROCTOR_UNAVAILABLE notes)."""
    if not isinstance(counts_by_code, dict):
        return 0
    return sum(
        int(cnt or 0)
        for code, cnt in counts_by_code.items()
        if code != "PROCTOR_UNAVAILABLE"
    )


def build_recruiter_proctor_payload(
    events: list[dict[str, Any]] | None,
    stored_score: float | None = None,
    stored_summary: dict[str, Any] | None = None,
    terminated_for_malpractice: bool = False,
    termination_reason: str | None = None,
) -> dict[str, Any]:
    """Normalize persisted proctoring telemetry for recruiter-only API responses."""
    normalized_events = [
        ev
        for ev in (_build_normalized_event(item) for item in (events or []))
        if ev is not None
    ]
    is_terminated = bool(
        terminated_for_malpractice
        or (
            isinstance(stored_summary, dict)
            and stored_summary.get("terminated_for_malpractice")
        )
    )
    resolved_reason = termination_reason or (
        stored_summary.get("termination_reason")
        if isinstance(stored_summary, dict)
        else None
    )
    computed = compute_proctor_summary(
        normalized_events,
        terminated_for_malpractice=is_terminated,
        termination_reason=resolved_reason,
    )
    if isinstance(stored_summary, dict) and "verdict" in stored_summary:
        score = (
            round(float(stored_score), 2)
            if stored_score is not None
            else round(
                float(stored_summary.get("integrity_score", computed["integrity_score"])),
                2,
            )
        )
        counts = dict(stored_summary.get("counts_by_code", computed["counts_by_code"]))
        summary = {
            "integrity_score": score,
            "verdict": (
                "TERMINATED_MALPRACTICE"
                if is_terminated
                else str(stored_summary["verdict"])
            ),
            "total_events": int(stored_summary.get("total_events", computed["total_events"])),
            "high_severity_count": int(
                stored_summary.get("high_severity_count", computed["high_severity_count"])
            ),
            "total_strikes": int(
                stored_summary.get("total_strikes", computed["total_strikes"])
            ),
            "max_total_strikes": int(
                stored_summary.get("max_total_strikes", computed["max_total_strikes"])
            ),
            "device_strikes": int(
                stored_summary.get("device_strikes", computed["device_strikes"])
            ),
            "terminated_for_malpractice": is_terminated,
            "termination_reason": resolved_reason if is_terminated else None,
            "counts_by_code": counts,
        }
    else:
        score = (
            round(float(stored_score), 2)
            if stored_score is not None
            else float(computed["integrity_score"])
        )
        summary = {**computed, "integrity_score": score}

    return {
        "proctor_integrity_score": score,
        "proctor_verdict": summary["verdict"],
        "proctor_summary": summary,
        "proctor_events": normalized_events,
        "terminated_for_malpractice": is_terminated,
        "termination_reason": resolved_reason if is_terminated else None,
        "proctor_alert_count": count_proctor_alerts(summary["counts_by_code"]),
    }


def _utc_timestamp(dt: datetime | None) -> float:
    if dt is None:
        return 0.0
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).timestamp()
    return dt.timestamp()


def select_latest_official_session(
    sessions: Sequence[Any],
    preferred_drive_id: str | None = None,
) -> Any | None:
    """Pick the most relevant official InterviewSession (preferring matching drive_id, then newest)."""
    if not sessions:
        return None

    def _sort_key(sess: Any) -> tuple[float, float]:
        drive_match = (
            1.0
            if (preferred_drive_id and getattr(sess, "drive_id", None) == preferred_drive_id)
            else 0.0
        )
        ts_dt = getattr(sess, "completed_at", None) or getattr(sess, "started_at", None)
        return (drive_match, _utc_timestamp(ts_dt))

    return max(sessions, key=_sort_key)

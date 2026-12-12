"""Server-side audio transcription service (Groq Whisper -> Gemini Audio fallback)."""
from __future__ import annotations

import logging
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import types

from app.services.api_telemetry import api_telemetry
from app.services.gemini_router import (
    call_gemini_with_resilience_sync,
    get_gemini_lite_model,
)

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

MIN_AUDIO_BYTES = 500
GROQ_TRANSCRIPTIONS_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_WHISPER_MODEL = "whisper-large-v3-turbo"
GROQ_CONNECT_TIMEOUT_SECONDS = 3.5
GROQ_READ_TIMEOUT_SECONDS = 7.0
GEMINI_STT_TIMEOUT_MS = 10000
GEMINI_AUDIO_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
)

_MIME_EXTENSION_MAP: dict[str, str] = {
    "audio/webm": ".webm",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
    "audio/x-wav": ".wav",
    "audio/mp4": ".mp4",
    "audio/m4a": ".mp4",
    "audio/x-m4a": ".mp4",
    "audio/ogg": ".ogg",
    "audio/opus": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
}


def _normalize_mime_and_ext(mime_type: str | None) -> tuple[str, str]:
    raw = (mime_type or "audio/webm").strip().lower()
    base_mime = raw.split(";", 1)[0].strip() or "audio/webm"
    ext = _MIME_EXTENSION_MAP.get(base_mime, ".webm")
    return base_mime, ext


def _transcribe_with_groq(
    audio_bytes: bytes,
    base_mime: str,
    ext: str,
    session_id: str | None = None,
) -> tuple[str | None, bool]:
    """Attempt transcription with Groq Whisper; returns (transcript_or_None, attempted_ok)."""
    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not api_key:
        return None, False

    try:
        timeout = httpx.Timeout(
            timeout=GROQ_READ_TIMEOUT_SECONDS,
            connect=GROQ_CONNECT_TIMEOUT_SECONDS,
            read=GROQ_READ_TIMEOUT_SECONDS,
            write=GROQ_READ_TIMEOUT_SECONDS,
            pool=GROQ_CONNECT_TIMEOUT_SECONDS,
        )
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                GROQ_TRANSCRIPTIONS_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                data={
                    "model": GROQ_WHISPER_MODEL,
                    "response_format": "json",
                },
                files={
                    "file": (f"candidate_answer{ext}", audio_bytes, base_mime),
                },
            )
        if resp.status_code == 429:
            api_telemetry.update_groq_headers(resp.headers)
            api_telemetry.record_rate_limit(
                "fallback", "groq_stt", session_id=session_id
            )
            logger.warning(
                "Groq Whisper hit HTTP 429; falling back to Gemini Lite audio transcription"
            )
            return None, False
        if resp.status_code != 200:
            logger.warning(
                "Groq Whisper transcription failed with HTTP %s", resp.status_code
            )
            return None, False

        api_telemetry.record_groq_stt(headers=resp.headers, session_id=session_id)
        payload = resp.json()
        transcript = str(payload.get("text") or "").strip()
        return (transcript or None), True
    except (httpx.ConnectError, httpx.TimeoutException) as exc:
        api_telemetry.record_rate_limit("fallback", "groq_stt", session_id=session_id)
        logger.warning(
            "Groq Whisper unavailable (%s); falling back to Gemini Lite",
            type(exc).__name__,
        )
        return None, False
    except Exception as exc:
        logger.warning(
            "Groq Whisper transcription failed (%s)", type(exc).__name__
        )
        return None, False


def _gemini_model_candidates() -> list[str]:
    override = (os.getenv("GEMINI_AUDIO_MODEL") or "").strip()
    lite_model = get_gemini_lite_model()
    ordered = ([override] if override else []) + [lite_model] + list(GEMINI_AUDIO_MODELS)
    deduped: list[str] = []
    for model in ordered:
        if model and model not in deduped:
            deduped.append(model)
    return deduped


def _transcribe_with_gemini(
    audio_bytes: bytes,
    base_mime: str,
    session_id: str | None = None,
) -> tuple[str | None, bool]:
    """Attempt transcription with Gemini Lite multimodal audio; returns (transcript_or_None, attempted_ok)."""
    api_key = (
        os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    ).strip()
    if not api_key:
        return None, False

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=GEMINI_STT_TIMEOUT_MS),
    )
    prompt = (
        "Transcribe the candidate's spoken technical interview response accurately "
        "(preserving English, Hindi, or Hinglish phrasing naturally). "
        "Return ONLY the plain transcript text."
    )

    override = (os.getenv("GEMINI_AUDIO_MODEL") or "").strip()
    if override:
        try:
            response = client.models.generate_content(
                model=override,
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=base_mime),
                    prompt,
                ],
            )
            api_telemetry.record_gemini_call(
                "stt_fallback",
                override,
                usage_metadata=getattr(response, "usage_metadata", None),
                session_id=session_id,
            )
            transcript = (getattr(response, "text", None) or "").strip()
            if transcript:
                return transcript, True
            return None, True
        except Exception as exc:
            logger.warning(
                "Gemini audio transcription failed on %s (%s)",
                override,
                type(exc).__name__,
            )

    try:
        response = call_gemini_with_resilience_sync(
            "lite",
            lambda model_name: client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=base_mime),
                    prompt,
                ],
            ),
            session_id=session_id,
            telemetry_tier="stt_fallback",
        )
        transcript = (getattr(response, "text", None) or "").strip()
        return (transcript or None), True
    except Exception as exc:
        logger.warning(
            "Gemini Lite audio transcription failed (%s)",
            type(exc).__name__,
        )
        return None, False


def transcribe_audio_bytes(
    audio_bytes: bytes,
    mime_type: str = "audio/webm",
    session_id: str | None = None,
) -> tuple[str, str]:
    """Transcribe recorded candidate audio via Groq Whisper with Gemini Lite Audio fallback."""
    if not audio_bytes or len(audio_bytes) < MIN_AUDIO_BYTES:
        raise ValueError(
            "Audio recording too short; please speak clearly and try again."
        )

    base_mime, ext = _normalize_mime_and_ext(mime_type)

    groq_text, groq_ok = _transcribe_with_groq(
        audio_bytes, base_mime, ext, session_id=session_id
    )
    if groq_text:
        return groq_text, "groq_whisper"

    gemini_text, gemini_ok = _transcribe_with_gemini(
        audio_bytes, base_mime, session_id=session_id
    )
    if gemini_text:
        return gemini_text, "gemini_audio"

    if groq_ok or gemini_ok:
        raise ValueError(
            "No speech detected in audio recording; please speak clearly and try again."
        )

    raise RuntimeError(
        "Unable to transcribe audio via Groq Whisper or Gemini Audio."
    )

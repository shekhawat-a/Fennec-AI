"""Dual neural TTS service (Edge-TTS primary with phrase cache -> Gemini TTS fallback)."""
from __future__ import annotations

import asyncio
import base64
import io
import logging
import os
import re
import threading
import time
import wave
from collections import OrderedDict
from pathlib import Path

import edge_tts
from dotenv import load_dotenv
from google import genai
from google.genai import types

from app.services.api_telemetry import api_telemetry
from app.services.gemini_router import (
    extract_retry_after_seconds,
    is_retryable_gemini_error,
)

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts"
FALLBACK_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts"
DEFAULT_GEMINI_VOICE = "Kore"
DEFAULT_EDGE_VOICE = "en-US-AvaMultilingualNeural"
DEFAULT_TTS_PROVIDER_ORDER = "edge,gemini"
EDGE_TTS_TIMEOUT_SECONDS = 10.0
GEMINI_TTS_TIMEOUT_SECONDS = 12.0
TTS_TIMEOUT_SECONDS = GEMINI_TTS_TIMEOUT_SECONDS
EDGE_TTS_CACHE_MAX_ENTRIES = 128


def get_edge_tts_timeout_seconds() -> float:
    """Resolve Edge-TTS timeout in seconds (env-overridable via EDGE_TTS_TIMEOUT_SECONDS)."""
    raw = (os.getenv("EDGE_TTS_TIMEOUT_SECONDS") or "").strip()
    if raw:
        try:
            val = float(raw)
            if val > 0:
                return val
        except ValueError:
            pass
    return EDGE_TTS_TIMEOUT_SECONDS

_MARKDOWN_NOISE_RE = re.compile(r"[*_`#~]+")
_EDGE_TTS_CACHE: OrderedDict[tuple[str, str], bytes] = OrderedDict()
_EDGE_TTS_CACHE_LOCK = threading.Lock()


def _clean_tts_text(text: str) -> str:
    stripped = _MARKDOWN_NOISE_RE.sub("", text or "")
    return " ".join(stripped.split()).strip()


def _parse_pcm_sample_rate(mime_type: str) -> int:
    match = re.search(r"rate=(\d+)", mime_type, flags=re.IGNORECASE)
    if match:
        try:
            rate = int(match.group(1))
            if 8000 <= rate <= 96000:
                return rate
        except ValueError:
            pass
    return 24000


def _wrap_pcm16_in_wav(pcm_bytes: bytes, sample_rate: int = 24000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _extract_inline_audio(response: object) -> tuple[bytes, str] | None:
    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline = getattr(part, "inline_data", None)
            if inline is None:
                continue
            raw_data = getattr(inline, "data", None)
            mime_type = str(getattr(inline, "mime_type", None) or "").strip()
            if isinstance(raw_data, (bytes, bytearray)) and len(raw_data) > 0:
                return bytes(raw_data), mime_type
            if isinstance(raw_data, str) and raw_data.strip():
                try:
                    decoded = base64.b64decode(raw_data)
                    if decoded:
                        return decoded, mime_type
                except Exception:
                    continue
    return None


def clear_edge_tts_cache() -> None:
    """Clear the bounded Edge-TTS phrase cache (useful in isolated tests)."""
    with _EDGE_TTS_CACHE_LOCK:
        _EDGE_TTS_CACHE.clear()


def get_tts_provider_order(preferred_provider: str | None = None) -> list[str]:
    """Resolve ordered TTS provider sequence from TTS_PROVIDER_ORDER and session voice lock."""
    raw_order = (
        os.getenv("TTS_PROVIDER_ORDER") or DEFAULT_TTS_PROVIDER_ORDER
    ).strip()
    parsed: list[str] = []
    for token in raw_order.split(","):
        norm = token.strip().lower()
        if norm in ("edge", "edge_tts"):
            canonical = "edge_tts"
        elif norm in ("gemini", "gemini_tts"):
            canonical = "gemini_tts"
        else:
            continue
        if canonical not in parsed:
            parsed.append(canonical)
    if not parsed:
        parsed = ["edge_tts", "gemini_tts"]

    if preferred_provider in ("edge_tts", "gemini_tts"):
        reordered = [preferred_provider] + [p for p in parsed if p != preferred_provider]
        if len(reordered) == 1:
            reordered.append("gemini_tts" if preferred_provider == "edge_tts" else "edge_tts")
        return reordered
    return parsed


def _synthesize_gemini_sync(
    clean_text: str,
    session_id: str | None = None,
) -> tuple[str, str] | None:
    api_key = (
        os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    ).strip()
    if not api_key:
        return None

    primary_model = (
        os.getenv("GEMINI_TTS_MODEL") or DEFAULT_GEMINI_TTS_MODEL
    ).strip() or DEFAULT_GEMINI_TTS_MODEL
    models: list[str] = []
    for candidate_model in (
        primary_model,
        DEFAULT_GEMINI_TTS_MODEL,
        FALLBACK_GEMINI_TTS_MODEL,
    ):
        if candidate_model and candidate_model not in models:
            models.append(candidate_model)

    voice_name = (
        os.getenv("INTERVIEW_GEMINI_VOICE") or DEFAULT_GEMINI_VOICE
    ).strip() or DEFAULT_GEMINI_VOICE

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            api_version="v1beta",
            timeout=int(GEMINI_TTS_TIMEOUT_SECONDS * 1000),
        ),
    )
    config = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name=voice_name
                )
            )
        ),
    )

    for model_name in models:
        for attempt in range(2):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=clean_text,
                    config=config,
                )
                extracted = _extract_inline_audio(response)
                if extracted is None:
                    break
                api_telemetry.record_gemini_call(
                    "tts",
                    model_name,
                    usage_metadata=getattr(response, "usage_metadata", None),
                    session_id=session_id,
                )
                raw_audio, raw_mime = extracted
                lower_mime = raw_mime.lower()
                if (
                    lower_mime.startswith("audio/l16")
                    or lower_mime.startswith("audio/pcm")
                ) and not raw_audio.startswith(b"RIFF"):
                    sample_rate = _parse_pcm_sample_rate(raw_mime)
                    wav_bytes = _wrap_pcm16_in_wav(raw_audio, sample_rate=sample_rate)
                    return base64.b64encode(wav_bytes).decode("ascii"), "audio/wav"
                out_mime = raw_mime.split(";", 1)[0].strip() or "audio/wav"
                return base64.b64encode(raw_audio).decode("ascii"), out_mime
            except Exception as exc:
                if attempt == 0 and is_retryable_gemini_error(exc):
                    delay = extract_retry_after_seconds(exc)
                    api_telemetry.record_rate_limit(
                        "retry", "gemini_tts", session_id=session_id
                    )
                    logger.warning(
                        "Gemini TTS hit %s on %s; retrying once in %.2fs",
                        type(exc).__name__,
                        model_name,
                        delay,
                    )
                    time.sleep(delay)
                    continue
                logger.warning(
                    "Gemini TTS failed on %s (%s status=%s msg=%s)",
                    model_name,
                    type(exc).__name__,
                    getattr(exc, "code", None),
                    str(exc)[:180],
                )
                break

    return None


async def _synthesize_with_gemini_tts(
    clean_text: str,
    session_id: str | None = None,
) -> tuple[str, str, str] | None:
    try:
        res = await asyncio.wait_for(
            asyncio.to_thread(_synthesize_gemini_sync, clean_text, session_id),
            timeout=GEMINI_TTS_TIMEOUT_SECONDS,
        )
        if res is None:
            return None
        audio_b64, mime_type = res
        return audio_b64, mime_type, "gemini_tts"
    except Exception as exc:
        logger.warning("Gemini TTS timed out or failed (%s)", type(exc).__name__)
        return None


async def _stream_edge_tts_mp3(text: str, voice: str) -> bytes:
    communicate = edge_tts.Communicate(
        text,
        voice=voice,
        rate="+0%",
        connect_timeout=8,
        receive_timeout=10,
    )
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            chunks.append(chunk["data"])
    return b"".join(chunks)


async def _synthesize_with_edge_tts(
    clean_text: str,
    session_id: str | None = None,
) -> tuple[str, str, str] | None:
    voice = (
        os.getenv("INTERVIEW_EDGE_VOICE")
        or os.getenv("INTERVIEW_TTS_VOICE")
        or DEFAULT_EDGE_VOICE
    ).strip() or DEFAULT_EDGE_VOICE
    normalized_text = " ".join(clean_text.split())
    cache_key = (normalized_text, voice)

    with _EDGE_TTS_CACHE_LOCK:
        cached_bytes = _EDGE_TTS_CACHE.get(cache_key)
        if cached_bytes is not None:
            _EDGE_TTS_CACHE.move_to_end(cache_key)

    if cached_bytes is not None:
        api_telemetry.record_edge_tts(cache_hit=True, session_id=session_id)
        return base64.b64encode(cached_bytes).decode("ascii"), "audio/mpeg", "edge_tts"

    edge_timeout = get_edge_tts_timeout_seconds()
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            mp3_bytes = await asyncio.wait_for(
                _stream_edge_tts_mp3(clean_text, voice),
                timeout=edge_timeout,
            )
            if not mp3_bytes:
                if attempt == 0:
                    await asyncio.sleep(0.15)
                    continue
                return None

            with _EDGE_TTS_CACHE_LOCK:
                _EDGE_TTS_CACHE[cache_key] = mp3_bytes
                _EDGE_TTS_CACHE.move_to_end(cache_key)
                while len(_EDGE_TTS_CACHE) > EDGE_TTS_CACHE_MAX_ENTRIES:
                    _EDGE_TTS_CACHE.popitem(last=False)

            api_telemetry.record_edge_tts(cache_hit=False, session_id=session_id)
            return base64.b64encode(mp3_bytes).decode("ascii"), "audio/mpeg", "edge_tts"
        except (asyncio.TimeoutError, TimeoutError):
            logger.warning(
                "Edge neural TTS timed out after %.1fs; falling back to Gemini TTS",
                edge_timeout,
            )
            return None
        except Exception as exc:
            last_exc = exc
            if attempt == 0:
                logger.info(
                    "Edge neural TTS transient error (%s); retrying once",
                    type(exc).__name__,
                )
                await asyncio.sleep(0.15)
                continue

    if last_exc is not None:
        logger.warning(
            "Edge neural TTS failed (%s): %s",
            type(last_exc).__name__,
            last_exc,
        )
    return None


async def synthesize_speech_b64(
    text: str,
    preferred_provider: str | None = None,
    session_id: str | None = None,
) -> tuple[str, str, str] | None:
    """Synthesize clean interviewer speech via Edge-TTS primary (with LRU cache) -> Gemini TTS fallback."""
    clean_text = _clean_tts_text(text)
    if not clean_text:
        return None

    provider_map = {
        "edge_tts": _synthesize_with_edge_tts,
        "gemini_tts": _synthesize_with_gemini_tts,
    }
    ordered_names = get_tts_provider_order(preferred_provider=preferred_provider)

    for provider_name in ordered_names:
        synth = provider_map.get(provider_name)
        if synth is None:
            continue
        result = await synth(clean_text, session_id=session_id)
        if result is not None:
            return result

    return None

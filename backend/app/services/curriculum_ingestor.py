"""University syllabus PDF and job demand ingestion service."""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import pandas as pd
import pymupdf
from dotenv import load_dotenv
from google import genai
from google.genai import types
from groq import Groq
from pydantic import BaseModel, Field

from app.services.gemini_router import call_gemini_with_resilience_sync
from app.services.github_verifier import SKILL_ALIAS_MAP

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

GEMINI_MODELS = ("gemini-3.8-flash", "gemini-3.5-flash-lite")
GROQ_MODELS = ("openai/gpt-oss-120b", "openai/gpt-oss-20b")
MIN_TEXT_LENGTH = 30

# Merge GitHub canonical aliases with broader curriculum & benchmark aliases
CURRICULUM_ALIAS_MAP: dict[str, tuple[str, str]] = {
    **SKILL_ALIAS_MAP,
    "ml": ("Machine Learning", "AI & ML"),
    "machine learning": ("Machine Learning", "AI & ML"),
    "llm": ("LLMs & RAG", "AI & ML"),
    "llms": ("LLMs & RAG", "AI & ML"),
    "rag": ("LLMs & RAG", "AI & ML"),
    "llms & rag": ("LLMs & RAG", "AI & ML"),
    "aws": ("AWS", "Cloud & DevOps"),
    "amazon web services": ("AWS", "Cloud & DevOps"),
    "ci/cd": ("CI/CD", "Cloud & DevOps"),
    "cicd": ("CI/CD", "Cloud & DevOps"),
    "linux": ("Linux", "Systems"),
    "git": ("Git", "Systems"),
    "system design": ("System Design", "Systems"),
    "rest api": ("REST APIs", "Backend"),
    "rest apis": ("REST APIs", "Backend"),
    "restful apis": ("REST APIs", "Backend"),
    "dsa": ("Data Structures & Algorithms", "Systems"),
    "data structures": ("Data Structures & Algorithms", "Systems"),
    "data structures & algorithms": ("Data Structures & Algorithms", "Systems"),
    "data structures and algorithms": ("Data Structures & Algorithms", "Systems"),
}


class _ExtractedSyllabusSkill(BaseModel):
    skill_name: str
    category: str = "General"
    syllabus_topic: str | None = None


class _LLMSyllabusPayload(BaseModel):
    skills: list[_ExtractedSyllabusSkill] = Field(default_factory=list)


class _ExtractedJobSkill(BaseModel):
    skill_name: str
    category: str = "General"
    market_demand: int = Field(default=80, ge=0, le=100)


class _LLMJobDemandPayload(BaseModel):
    skills: list[_ExtractedJobSkill] = Field(default_factory=list)


@dataclass
class CanonicalSyllabusSkill:
    skill_name: str
    category: str
    syllabus_topic: str | None


@dataclass
class SyllabusExtractionResult:
    skills: list[CanonicalSyllabusSkill]
    parser_provider: Literal["gemini", "groq", "heuristic_fallback"]


@dataclass
class CanonicalJobSkill:
    skill_name: str
    category: str
    market_demand: int


@dataclass
class JobDemandExtractionResult:
    skills: list[CanonicalJobSkill]
    parser_provider: Literal["gemini", "groq", "heuristic_fallback"]


def canonicalize_skill(raw_name: str, raw_category: str = "General") -> tuple[str, str]:
    """Normalize a skill name & category via the shared alias map."""
    cleaned_name = " ".join((raw_name or "").split()).strip()[:120]
    cleaned_cat = " ".join((raw_category or "General").split()).strip()[:64] or "General"
    if not cleaned_name:
        return "", cleaned_cat
    mapped = CURRICULUM_ALIAS_MAP.get(cleaned_name.lower())
    if mapped is not None:
        canonical_name, canonical_cat = mapped
        return canonical_name, canonical_cat if cleaned_cat == "General" else cleaned_cat
    return cleaned_name, cleaned_cat


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    pages: list[str] = []
    try:
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            for page in doc:
                text = (page.get_text("text") or "").strip()
                if text:
                    pages.append(text)
    except Exception as exc:
        raise ValueError("Unable to open PDF; file may be corrupted or invalid.") from exc

    full_text = "\n\n".join(pages).strip()
    if len(full_text) < MIN_TEXT_LENGTH:
        raise ValueError(
            "PDF contains insufficient extractable text (minimum 30 characters)."
        )
    return full_text


def _call_gemini_json(system_prompt: str, user_prompt: str, schema_cls: type[BaseModel]):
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
                    temperature=0.1,
                    response_mime_type="application/json",
                    response_schema=schema_cls,
                ),
            ),
        )
        if getattr(response, "text", None):
            return schema_cls.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini curriculum extraction failed: %s", exc)
    return None


def _call_groq_json(system_prompt: str, user_prompt: str, schema_cls: type[BaseModel]):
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
                return schema_cls.model_validate_json(raw)
        except Exception as exc:
            logger.warning("Groq curriculum extraction failed on %s: %s", model_name, exc)
    return None


def _heuristic_syllabus_extract(text: str) -> _LLMSyllabusPayload:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    current_topic = "Core Curriculum Module"
    skills: list[_ExtractedSyllabusSkill] = []

    for line in lines:
        if re.match(r"^(?:unit|module|week|chapter|topic|course)\b", line, re.IGNORECASE):
            current_topic = line[:255]

        for alias, (canonical, category) in CURRICULUM_ALIAS_MAP.items():
            if len(alias) <= 2 and alias not in ("py", "go", "js", "ts"):
                continue
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(alias)}(?![A-Za-z0-9])", line, re.IGNORECASE):
                skills.append(
                    _ExtractedSyllabusSkill(
                        skill_name=canonical,
                        category=category,
                        syllabus_topic=current_topic,
                    )
                )

        if ":" in line:
            _, rhs = line.split(":", 1)
            for item in re.split(r"[,;|•]+", rhs):
                cleaned = item.strip()
                if 3 <= len(cleaned) <= 60:
                    canonical, cat = canonicalize_skill(cleaned)
                    if canonical:
                        skills.append(
                            _ExtractedSyllabusSkill(
                                skill_name=canonical,
                                category=cat,
                                syllabus_topic=current_topic,
                            )
                        )

    return _LLMSyllabusPayload(skills=skills)


def extract_syllabus_skills(
    pdf_bytes: bytes,
    target_role: str = "General Tech",
) -> SyllabusExtractionResult:
    """Extract and canonicalize technical/domain skills taught in a syllabus PDF."""
    raw_text = _extract_pdf_text(pdf_bytes)
    schema_json = json.dumps(_LLMSyllabusPayload.model_json_schema(), indent=2)
    system_prompt = (
        "You are an Academic Curriculum Analyst. Extract EVERY distinct technical or domain skill "
        "explicitly taught in this university syllabus PDF. Return ONLY valid JSON matching:\n"
        f"{schema_json}\n\n"
        "Rules:\n"
        "- skill_name: concise canonical skill or subject name (e.g., 'FastAPI', 'Docker', 'Python', 'Quantum Computing Basics').\n"
        "- category: logical domain category (e.g., 'Backend', 'Cloud & DevOps', 'AI & ML', 'Systems', 'Data Engineering').\n"
        "- syllabus_topic: concise unit/module title where the skill is taught."
    )
    user_prompt = f"Target Role Context: {target_role}\n\nSyllabus Text:\n{raw_text[:18000]}"

    provider: Literal["gemini", "groq", "heuristic_fallback"]
    payload = _call_gemini_json(system_prompt, user_prompt, _LLMSyllabusPayload)
    if payload is not None:
        provider = "gemini"
    else:
        payload = _call_groq_json(system_prompt, user_prompt, _LLMSyllabusPayload)
        if payload is not None:
            provider = "groq"
        else:
            payload = _heuristic_syllabus_extract(raw_text)
            provider = "heuristic_fallback"

    deduped: dict[str, CanonicalSyllabusSkill] = {}
    for item in payload.skills:
        name, category = canonicalize_skill(item.skill_name, item.category)
        if not name:
            continue
        topic = " ".join((item.syllabus_topic or "").split()).strip()[:255] or None
        key = name.lower()
        existing = deduped.get(key)
        if existing is None:
            deduped[key] = CanonicalSyllabusSkill(
                skill_name=name, category=category, syllabus_topic=topic
            )
        else:
            if existing.category == "General" and category != "General":
                existing.category = category
            if not existing.syllabus_topic and topic:
                existing.syllabus_topic = topic

    return SyllabusExtractionResult(
        skills=list(deduped.values()),
        parser_provider=provider,
    )


def _heuristic_job_extract(job_descriptions: list[str]) -> _LLMJobDemandPayload:
    rows: list[_ExtractedJobSkill] = []
    total_postings = max(1, len(job_descriptions))

    counts: dict[str, tuple[str, str, int]] = {}
    for posting in job_descriptions:
        seen_in_posting: set[str] = set()
        for alias, (canonical, category) in CURRICULUM_ALIAS_MAP.items():
            if len(alias) <= 2 and alias not in ("py", "go", "js", "ts"):
                continue
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(alias)}(?![A-Za-z0-9])", posting, re.IGNORECASE):
                key = canonical.lower()
                if key not in seen_in_posting:
                    seen_in_posting.add(key)
                    prev = counts.get(key)
                    counts[key] = (canonical, category, (prev[2] if prev else 0) + 1)

    for canonical, category, hit_count in counts.values():
        demand = min(98, max(70, int(65 + (hit_count / total_postings) * 30)))
        rows.append(
            _ExtractedJobSkill(
                skill_name=canonical,
                category=category,
                market_demand=demand,
            )
        )
    return _LLMJobDemandPayload(skills=rows)


def extract_job_demand_skills(
    job_descriptions: list[str],
    target_role: str = "General Tech",
) -> JobDemandExtractionResult:
    """Extract and normalize demanded skills and 0-100 market_demand scores from job postings."""
    clean_postings = [jd.strip() for jd in job_descriptions if jd and jd.strip()]
    if not clean_postings:
        raise ValueError("At least one non-empty job description is required.")

    combined = "\n\n---\n\n".join(
        f"Job Posting {idx + 1}:\n{text[:4500]}"
        for idx, text in enumerate(clean_postings[:10])
    )
    schema_json = json.dumps(_LLMJobDemandPayload.model_json_schema(), indent=2)
    system_prompt = (
        "You are a Labor Market Skill Analyst. Analyze the job postings and extract all demanded "
        "technical and domain skills with estimated market_demand (integer 0 to 100 reflecting "
        "requirement priority and frequency across postings). Return ONLY valid JSON matching:\n"
        f"{schema_json}"
    )
    user_prompt = f"Target Role: {target_role}\n\n{combined}"

    provider: Literal["gemini", "groq", "heuristic_fallback"]
    payload = _call_gemini_json(system_prompt, user_prompt, _LLMJobDemandPayload)
    if payload is not None:
        provider = "gemini"
    else:
        payload = _call_groq_json(system_prompt, user_prompt, _LLMJobDemandPayload)
        if payload is not None:
            provider = "groq"
        else:
            payload = _heuristic_job_extract(clean_postings)
            provider = "heuristic_fallback"

    records: list[dict] = []
    for item in payload.skills:
        name, category = canonicalize_skill(item.skill_name, item.category)
        if not name:
            continue
        demand = min(100, max(0, int(item.market_demand)))
        records.append(
            {
                "key": name.lower(),
                "skill_name": name,
                "category": category,
                "market_demand": demand,
            }
        )

    if not records:
        return JobDemandExtractionResult(skills=[], parser_provider=provider)

    df = pd.DataFrame(records)
    normalized: list[CanonicalJobSkill] = []
    for _, group in df.groupby("key", sort=False):
        non_general = [c for c in group["category"].tolist() if c != "General"]
        category = non_general[0] if non_general else "General"
        normalized.append(
            CanonicalJobSkill(
                skill_name=str(group.iloc[0]["skill_name"]),
                category=str(category),
                market_demand=int(round(float(group["market_demand"].max()))),
            )
        )

    return JobDemandExtractionResult(skills=normalized, parser_provider=provider)


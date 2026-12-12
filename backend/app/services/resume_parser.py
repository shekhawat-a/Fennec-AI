"""Universal domain-agnostic PDF resume parser (PyMuPDF + Gemini/Groq/Fallback)."""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import pymupdf
from dotenv import load_dotenv
from google import genai
from google.genai import types
from groq import Groq
from pydantic import BaseModel, Field

from app.schemas.models import ExtractedProject, ExtractedSkill
from app.services.gemini_router import call_gemini_with_resilience_sync

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

GEMINI_MODELS = ("gemini-3.8-flash", "gemini-3.5-flash-lite")
GROQ_MODELS = ("openai/gpt-oss-120b", "openai/gpt-oss-20b")

MIN_TEXT_LENGTH = 30

RESERVED_GITHUB_PATHS = {
    "topics",
    "orgs",
    "features",
    "settings",
    "explore",
    "marketplace",
    "sponsors",
    "pricing",
    "enterprise",
    "login",
    "signup",
    "join",
    "about",
    "security",
    "collections",
    "events",
    "trending",
    "pulls",
    "issues",
    "notifications",
    "search",
    "apps",
    "solutions",
    "team",
    "customer-stories",
    "readme",
    "resources",
    "edu",
    "skills",
}

GITHUB_URL_RE = re.compile(
    r"(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)(?:[/?#\s]|$)",
    re.IGNORECASE,
)
GITHUB_USERNAME_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")

# Cross-domain catalog for deterministic fallback extraction
FALLBACK_SKILL_CATALOG: tuple[tuple[str, str, str], ...] = (
    (r"\bpython\b", "Python", "Backend"),
    (r"\bfastapi\b", "FastAPI", "Backend"),
    (r"\bdjango\b", "Django", "Backend"),
    (r"\bflask\b", "Flask", "Backend"),
    (r"\bjava\b", "Java", "Backend"),
    (r"c\+\+", "C++", "Systems"),
    (r"\btypescript\b", "TypeScript", "Frontend"),
    (r"\bjavascript\b", "JavaScript", "Frontend"),
    (r"\breact(?:\.js)?\b", "React", "Frontend"),
    (r"\bnext\.?js\b", "Next.js", "Frontend"),
    (r"\bnode\.?js\b", "Node.js", "Backend"),
    (r"\bpostgresql\b|\bpostgres\b", "PostgreSQL", "Data Engineering"),
    (r"\bsql\b", "SQL", "Data Engineering"),
    (r"\bmongodb\b", "MongoDB", "Data Engineering"),
    (r"\bredis\b", "Redis", "Backend"),
    (r"\bdocker\b", "Docker", "Cloud & DevOps"),
    (r"\bkubernetes\b|\bk8s\b", "Kubernetes", "Cloud & DevOps"),
    (r"\bgit\b", "Git", "Systems"),
    (r"\bpytorch\b", "PyTorch", "AI & ML"),
    (r"\btensorflow\b", "TensorFlow", "AI & ML"),
    (r"\bmachine learning\b", "Machine Learning", "AI & ML"),
    (r"\bllms?\b|\brag\b", "LLMs & RAG", "AI & ML"),
    (r"\bsystem design\b", "System Design", "Systems"),
    (r"\brest(?:ful)?\s*apis?\b", "REST APIs", "Backend"),
    (r"\bgraphql\s*federation\b", "GraphQL Federation", "Backend"),
    (r"\bgraphql\b", "GraphQL", "Backend"),
    (r"\baws\b", "AWS", "Cloud & DevOps"),
    (r"\bci/cd\b|\bgithub actions\b", "CI/CD", "Cloud & DevOps"),
    (r"\blinux\b", "Linux", "Systems"),
    (r"\bblender(?:\s*3d)?\b", "Blender 3D", "Design & 3D"),
    (r"\bfigma\b", "Figma", "Product & Design"),
    (r"\bfinancial modeling\b", "Financial Modeling", "Finance"),
    (r"\btableau\b", "Tableau", "Analytics"),
    (r"\bpower\s*bi\b", "Power BI", "Analytics"),
    (r"\bexcel\b", "Excel", "Analytics"),
)


class _LLMResumePayload(BaseModel):
    name: str | None = None
    target_role: str | None = None
    github_username: str | None = None
    resume_summary: str | None = None
    skills: list[ExtractedSkill] = Field(default_factory=list)
    claimed_projects: list[ExtractedProject] = Field(default_factory=list)


@dataclass
class ParsedResumeResult:
    name: str
    target_role: str
    github_username: str | None
    resume_summary: str
    raw_resume_text: str
    skills: list[ExtractedSkill]
    claimed_projects: list[ExtractedProject]
    parser_provider: Literal["gemini", "groq", "heuristic_fallback"]


def extract_pdf_text_and_links(pdf_bytes: bytes) -> tuple[str, list[str]]:
    """Extract text and embedded hyperlink URIs from PDF bytes using PyMuPDF."""
    pages_text: list[str] = []
    links: list[str] = []
    try:
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            for page in doc:
                text = page.get_text("text") or ""
                if text.strip():
                    pages_text.append(text.strip())
                for link in page.get_links():
                    uri = link.get("uri")
                    if isinstance(uri, str) and uri.strip():
                        links.append(uri.strip())
    except Exception as exc:
        raise ValueError("Unable to open PDF; file may be corrupted or invalid.") from exc

    full_text = "\n\n".join(pages_text).strip()
    if len(full_text) < MIN_TEXT_LENGTH:
        raise ValueError(
            "PDF contains insufficient extractable text (minimum 30 characters). "
            "Scanned or image-only PDFs are not supported."
        )
    return full_text, links


def _clean_github_candidate(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip().lstrip("@")
    match = GITHUB_URL_RE.search(cleaned)
    if match:
        cleaned = match.group(1)
    if not GITHUB_USERNAME_RE.match(cleaned):
        return None
    if cleaned.lower() in RESERVED_GITHUB_PATHS:
        return None
    return cleaned


def _resolve_github_username(
    text: str,
    links: list[str],
    llm_candidate: str | None = None,
    override: str | None = None,
) -> str | None:
    if override and override.strip():
        resolved_override = _clean_github_candidate(override)
        if resolved_override is None:
            raise ValueError("Invalid GitHub username override.")
        return resolved_override

    for uri in links:
        if "github.com" in uri.lower():
            candidate = _clean_github_candidate(uri)
            if candidate:
                return candidate

    for match in GITHUB_URL_RE.finditer(text):
        candidate = _clean_github_candidate(match.group(1))
        if candidate:
            return candidate

    return _clean_github_candidate(llm_candidate)


def _clean_filename_name(filename: str) -> str:
    stem = Path(filename or "Candidate").stem
    cleaned = re.sub(r"[_\-]+", " ", stem).strip()
    return cleaned.title() if cleaned else "Uploaded Candidate"


def _build_extraction_prompts(text: str, links: list[str]) -> tuple[str, str]:
    schema_json = json.dumps(_LLMResumePayload.model_json_schema(), indent=2)
    system_prompt = (
        "You are an expert universal talent analyst. Extract structured candidate data "
        "from ANY domain resume (Software Engineering, AI/ML, Design, Finance, Healthcare, "
        "Marketing, Operations, etc.). Return ONLY valid JSON matching this schema:\n"
        f"{schema_json}\n\n"
        "Extraction rules:\n"
        "1. name: Full name of the candidate if present.\n"
        "2. target_role: Best-fit target role inferred from the resume (e.g., 'Backend Engineer', "
        "'ML Engineer', 'Product Designer', 'Financial Analyst').\n"
        "3. github_username: GitHub username only (no URL), or null if absent.\n"
        "4. resume_summary: Concise 2-3 sentence summary of background and core strengths.\n"
        "5. skills: Extract EVERY distinct technical tool, framework, language, or domain skill "
        "mentioned, with logical category and estimated claimed proficiency score (1.0 to 5.0).\n"
        "6. claimed_projects: Extract projects or major work highlights with title, description, "
        "tech_stack list, and specific verifiable key_claims (metrics, architectures, implementations)."
    )
    links_block = "\n".join(links[:30]) if links else "None"
    user_prompt = (
        f"Embedded PDF Hyperlinks:\n{links_block}\n\n"
        f"Resume Text:\n{text[:18000]}"
    )
    return system_prompt, user_prompt


def _extract_with_gemini(system_prompt: str, user_prompt: str) -> _LLMResumePayload | None:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return None
    client = genai.Client(api_key=api_key)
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
                    response_schema=_LLMResumePayload,
                ),
            ),
        )
        if getattr(response, "text", None):
            return _LLMResumePayload.model_validate_json(response.text)
    except Exception as exc:
        logger.warning("Gemini resume extraction failed: %s", exc)
    return None


def _extract_with_groq(system_prompt: str, user_prompt: str) -> _LLMResumePayload | None:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        return None
    client = Groq(api_key=api_key)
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
                return _LLMResumePayload.model_validate_json(raw)
        except Exception as exc:
            logger.warning("Groq resume extraction failed on %s: %s", model_name, exc)
    return None


def _heuristic_fallback(text: str, filename: str) -> _LLMResumePayload:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    inferred_name = _clean_filename_name(filename)
    if lines:
        first_line = lines[0]
        if 2 <= len(first_line.split()) <= 4 and "@" not in first_line and "http" not in first_line.lower():
            inferred_name = first_line[:120]

    skills: list[ExtractedSkill] = []
    for pattern, label, category in FALLBACK_SKILL_CATALOG:
        if re.search(pattern, text, re.IGNORECASE):
            skills.append(ExtractedSkill(skill_name=label, category=category, score=3.5))

    # Also capture comma-separated items on explicit "Skills:" lines
    for line in lines:
        if re.match(r"^(?:technical\s+)?skills\s*[:\-]", line, re.IGNORECASE):
            rhs = line.split(":", 1)[-1] if ":" in line else line.split("-", 1)[-1]
            for token in re.split(r"[,|•/]+", rhs):
                item = token.strip()
                if 2 <= len(item) <= 50:
                    skills.append(ExtractedSkill(skill_name=item, category="General", score=3.2))

    if not skills:
        skills.append(
            ExtractedSkill(skill_name="Domain Problem Solving", category="General", score=3.0)
        )

    lower_text = text.lower()
    if any(k in lower_text for k in ("pytorch", "machine learning", "llm", "rag")):
        target_role = "AI / ML Engineer"
    elif any(k in lower_text for k in ("fastapi", "django", "postgresql", "backend")):
        target_role = "Backend Engineer"
    elif any(k in lower_text for k in ("react", "next.js", "typescript", "frontend")):
        target_role = "Frontend Engineer"
    else:
        target_role = "General Tech"

    projects: list[ExtractedProject] = []
    for idx, line in enumerate(lines):
        if re.match(r"^(?:project|experience)\b", line, re.IGNORECASE) and idx + 1 < len(lines):
            title = lines[idx + 1][:120]
            desc = lines[idx + 2][:300] if idx + 2 < len(lines) else title
            projects.append(
                ExtractedProject(
                    title=title,
                    description=desc,
                    tech_stack=[s.skill_name for s in skills[:4]],
                    key_claims=[desc],
                )
            )
            break

    summary_snippet = " ".join(lines[:4])[:320]
    return _LLMResumePayload(
        name=inferred_name,
        target_role=target_role,
        github_username=None,
        resume_summary=f"Extracted resume profile for {inferred_name}. {summary_snippet}",
        skills=skills,
        claimed_projects=projects,
    )


def _normalize_skills(raw_skills: list[ExtractedSkill]) -> list[ExtractedSkill]:
    deduped: dict[str, ExtractedSkill] = {}
    for item in raw_skills:
        name = " ".join(item.skill_name.split()).strip()[:120]
        if not name:
            continue
        category = " ".join((item.category or "General").split()).strip()[:64] or "General"
        score = round(min(5.0, max(1.0, float(item.score))), 2)
        key = name.lower()
        if key not in deduped or score > deduped[key].score:
            deduped[key] = ExtractedSkill(
                skill_name=name,
                category=category,
                score=score,
            )
    if not deduped:
        deduped["general competency"] = ExtractedSkill(
            skill_name="General Competency", category="General", score=3.0
        )
    return list(deduped.values())


def _normalize_projects(raw_projects: list[ExtractedProject]) -> list[ExtractedProject]:
    cleaned: list[ExtractedProject] = []
    for proj in raw_projects:
        title = " ".join(proj.title.split()).strip()
        if not title:
            continue
        description = " ".join((proj.description or title).split()).strip()
        tech_stack = [t.strip() for t in proj.tech_stack if t and t.strip()]
        key_claims = [c.strip() for c in proj.key_claims if c and c.strip()]
        cleaned.append(
            ExtractedProject(
                title=title,
                description=description,
                tech_stack=tech_stack,
                key_claims=key_claims,
            )
        )
    return cleaned


def parse_resume_pdf(
    pdf_bytes: bytes,
    filename: str = "resume.pdf",
    github_username_override: str | None = None,
) -> ParsedResumeResult:
    """Parse any PDF resume into normalized skills, claimed projects, and metadata."""
    raw_text, links = extract_pdf_text_and_links(pdf_bytes)
    system_prompt, user_prompt = _build_extraction_prompts(raw_text, links)

    provider: Literal["gemini", "groq", "heuristic_fallback"]
    payload = _extract_with_gemini(system_prompt, user_prompt)
    if payload is not None:
        provider = "gemini"
    else:
        payload = _extract_with_groq(system_prompt, user_prompt)
        if payload is not None:
            provider = "groq"
        else:
            payload = _heuristic_fallback(raw_text, filename)
            provider = "heuristic_fallback"

    name = (payload.name or "").strip()[:120] or _clean_filename_name(filename)
    target_role = (payload.target_role or "").strip()[:120] or "General Tech"
    resume_summary = (
        (payload.resume_summary or "").strip()
        or f"Universal resume profile for {name} targeting {target_role}."
    )
    github_username = _resolve_github_username(
        text=raw_text,
        links=links,
        llm_candidate=payload.github_username,
        override=github_username_override,
    )

    skills = _normalize_skills(payload.skills)
    projects = _normalize_projects(payload.claimed_projects)

    return ParsedResumeResult(
        name=name,
        target_role=target_role,
        github_username=github_username,
        resume_summary=resume_summary,
        raw_resume_text=raw_text,
        skills=skills,
        claimed_projects=projects,
        parser_provider=provider,
    )


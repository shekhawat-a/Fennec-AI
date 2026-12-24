"""GitHub commit, diff, and manifest proof verifier with Pandas normalization."""
from __future__ import annotations

import base64
import json
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
import pandas as pd
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_PATH)

logger = logging.getLogger(__name__)

GITHUB_API_BASE = "https://api.github.com"
GITHUB_USERNAME_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
GITHUB_URL_RE = re.compile(
    r"^(?:https?://)?(?:www\.)?github\.com/([^/?#\s]+)",
    re.IGNORECASE,
)

# Canonical skill normalization map: lowercase alias -> (canonical_skill, category)
SKILL_ALIAS_MAP: dict[str, tuple[str, str]] = {
    "py": ("Python", "Backend"),
    "python": ("Python", "Backend"),
    "python3": ("Python", "Backend"),
    "ts": ("TypeScript", "Frontend"),
    "tsx": ("TypeScript", "Frontend"),
    "typescript": ("TypeScript", "Frontend"),
    "js": ("JavaScript", "Frontend"),
    "jsx": ("JavaScript", "Frontend"),
    "javascript": ("JavaScript", "Frontend"),
    "fastapi": ("FastAPI", "Backend"),
    "django": ("Django", "Backend"),
    "flask": ("Flask", "Backend"),
    "react": ("React", "Frontend"),
    "reactjs": ("React", "Frontend"),
    "react-dom": ("React", "Frontend"),
    "next": ("Next.js", "Frontend"),
    "nextjs": ("Next.js", "Frontend"),
    "next.js": ("Next.js", "Frontend"),
    "node": ("Node.js", "Backend"),
    "nodejs": ("Node.js", "Backend"),
    "node.js": ("Node.js", "Backend"),
    "express": ("Node.js", "Backend"),
    "psycopg2": ("PostgreSQL", "Data Engineering"),
    "psycopg2-binary": ("PostgreSQL", "Data Engineering"),
    "psycopg": ("PostgreSQL", "Data Engineering"),
    "asyncpg": ("PostgreSQL", "Data Engineering"),
    "postgres": ("PostgreSQL", "Data Engineering"),
    "postgresql": ("PostgreSQL", "Data Engineering"),
    "sql": ("SQL", "Data Engineering"),
    "sqlalchemy": ("SQLAlchemy", "Data Engineering"),
    "torch": ("PyTorch", "AI & ML"),
    "pytorch": ("PyTorch", "AI & ML"),
    "tensorflow": ("TensorFlow", "AI & ML"),
    "sklearn": ("Scikit-Learn", "AI & ML"),
    "scikit-learn": ("Scikit-Learn", "AI & ML"),
    "pandas": ("Pandas", "Data Engineering"),
    "numpy": ("NumPy", "AI & ML"),
    "dockerfile": ("Docker", "Cloud & DevOps"),
    "docker": ("Docker", "Cloud & DevOps"),
    "docker-compose": ("Docker", "Cloud & DevOps"),
    "docker-compose.yml": ("Docker", "Cloud & DevOps"),
    "docker-compose.yaml": ("Docker", "Cloud & DevOps"),
    "k8s": ("Kubernetes", "Cloud & DevOps"),
    "kubernetes": ("Kubernetes", "Cloud & DevOps"),
    "redis": ("Redis", "Backend"),
    "aioredis": ("Redis", "Backend"),
    "cpp": ("C++", "Systems"),
    "c++": ("C++", "Systems"),
    "cc": ("C++", "Systems"),
    "hpp": ("C++", "Systems"),
    "java": ("Java", "Backend"),
    "go": ("Go", "Backend"),
    "golang": ("Go", "Backend"),
    "go.mod": ("Go", "Backend"),
    "rs": ("Rust", "Systems"),
    "rust": ("Rust", "Systems"),
    "cargo.toml": ("Rust", "Systems"),
    "tailwindcss": ("Tailwind CSS", "Frontend"),
    "tailwind": ("Tailwind CSS", "Frontend"),
    "graphql": ("GraphQL", "Backend"),
    "mongodb": ("MongoDB", "Data Engineering"),
    "pymongo": ("MongoDB", "Data Engineering"),
    "pytest": ("Pytest", "Backend"),
    "httpx": ("HTTPX", "Backend"),
    "pydantic": ("Pydantic", "Backend"),
}

EXTENSION_TOKEN_MAP: dict[str, str] = {
    ".py": "py",
    ".ts": "ts",
    ".tsx": "tsx",
    ".js": "js",
    ".jsx": "jsx",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".hpp": "cpp",
    ".java": "java",
    ".go": "go",
    ".rs": "rs",
    ".sql": "sql",
}

MANIFEST_FILENAMES = {
    "requirements.txt",
    "pyproject.toml",
    "package.json",
    "dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    "go.mod",
    "cargo.toml",
}


@dataclass
class AggregatedSkillProof:
    skill_name: str
    category: str
    score: float
    proof_url: str
    commit_summary: str
    evidence_count: int


@dataclass
class GitHubVerificationResult:
    github_username: str
    repos_analyzed: int
    commits_analyzed: int
    skills: list[AggregatedSkillProof]


def sanitize_github_username(raw_username: str | None) -> str:
    """Clean and validate a GitHub username or profile URL."""
    if not raw_username or not raw_username.strip():
        raise ValueError("GitHub username is required.")
    cleaned = raw_username.strip().lstrip("@")
    url_match = GITHUB_URL_RE.match(cleaned)
    if url_match:
        cleaned = url_match.group(1)
    cleaned = cleaned.strip().rstrip("/")
    if not GITHUB_USERNAME_RE.match(cleaned):
        raise ValueError(f"Invalid GitHub username: '{raw_username}'.")
    return cleaned


def _build_headers() -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "Fennec-AI",
    }
    token = (os.getenv("GITHUB_TOKEN") or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def create_http_client() -> httpx.Client:
    """Create a configured httpx.Client with 15s timeout and GitHub headers.

    Falls back to ignoring proxy environment variables if they are malformed
    (httpx raises InvalidURL for some NO_PROXY values), so a bad proxy config
    cannot turn GitHub verification into an unhandled 500.
    """
    try:
        return httpx.Client(
            timeout=15.0,
            headers=_build_headers(),
            follow_redirects=True,
        )
    except httpx.InvalidURL:
        return httpx.Client(
            timeout=15.0,
            headers=_build_headers(),
            follow_redirects=True,
            trust_env=False,
        )


def _github_get(
    client: httpx.Client,
    path_or_url: str,
    params: dict[str, Any] | None = None,
    *,
    raise_on_404: bool = False,
    username: str = "",
) -> Any:
    url = (
        path_or_url
        if path_or_url.startswith("http")
        else f"{GITHUB_API_BASE}{path_or_url}"
    )
    response = client.get(url, params=params, headers=_build_headers())
    if response.status_code == 404:
        if raise_on_404:
            raise LookupError(f"GitHub user '{username}' not found")
        return None
    if response.status_code in (403, 429):
        remaining = response.headers.get("x-ratelimit-remaining", "")
        if remaining == "0" or "rate limit" in response.text.lower() or response.status_code == 429:
            raise RuntimeError(
                "GitHub API rate limit exceeded; configure GITHUB_TOKEN in backend/.env"
            )
        return None
    if response.status_code >= 500:
        raise RuntimeError("GitHub API is temporarily unavailable.")
    if response.status_code >= 400:
        return None
    try:
        return response.json()
    except ValueError:
        return None


def _decode_manifest_content(content_payload: dict[str, Any] | None) -> str:
    if not isinstance(content_payload, dict):
        return ""
    raw_content = content_payload.get("content")
    if not isinstance(raw_content, str) or not raw_content.strip():
        return ""
    encoding = str(content_payload.get("encoding") or "base64").lower()
    if encoding == "base64":
        try:
            return base64.b64decode(raw_content).decode("utf-8", errors="ignore")
        except Exception:
            return ""
    return raw_content


def _extract_tokens_from_manifest(filename: str, text: str) -> list[str]:
    lower_name = filename.lower()
    tokens: list[str] = []

    if lower_name in ("dockerfile", "docker-compose.yml", "docker-compose.yaml"):
        tokens.append(lower_name)

    if not text:
        return tokens

    if lower_name == "requirements.txt":
        for line in text.splitlines():
            clean = line.split("#", 1)[0].strip()
            if not clean or clean.startswith("-"):
                continue
            pkg = re.split(r"[=<>!~;\[\s]", clean, maxsplit=1)[0].strip().lower()
            if pkg:
                tokens.append(pkg)
    elif lower_name == "package.json":
        try:
            pkg_json = json.loads(text)
            for section in ("dependencies", "devDependencies", "peerDependencies"):
                deps = pkg_json.get(section)
                if isinstance(deps, dict):
                    tokens.extend(str(k).strip().lower() for k in deps.keys())
        except json.JSONDecodeError:
            pass
    elif lower_name == "pyproject.toml":
        for match in re.finditer(r'["\']([A-Za-z0-9_.\-]+)(?:[=<>!~\[\s"\'])', text):
            tokens.append(match.group(1).strip().lower())
    elif lower_name in ("go.mod", "cargo.toml"):
        tokens.append(lower_name)
        for alias in SKILL_ALIAS_MAP:
            if re.search(rf"\b{re.escape(alias)}\b", text, re.IGNORECASE):
                tokens.append(alias)

    return tokens


def _extract_tokens_from_text(text: str) -> list[str]:
    if not text:
        return []
    found: list[str] = []
    for alias in SKILL_ALIAS_MAP:
        if len(alias) <= 2 and alias not in ("go", "js", "ts", "py"):
            continue
        if re.search(rf"(?<![A-Za-z0-9]){re.escape(alias)}(?![A-Za-z0-9])", text, re.IGNORECASE):
            found.append(alias)
    return found


def _append_evidence(
    rows: list[dict[str, Any]],
    raw_token: str,
    repo_name: str,
    proof_url: str,
    commit_message: str,
    modified_file: str,
    weight: float,
) -> None:
    mapped = SKILL_ALIAS_MAP.get(raw_token.strip().lower())
    if mapped is None:
        return
    canonical_skill, category = mapped
    rows.append(
        {
            "raw_token": raw_token.strip().lower(),
            "canonical_skill": canonical_skill,
            "category": category,
            "repo_name": repo_name,
            "proof_url": proof_url,
            "commit_message": commit_message,
            "modified_file": modified_file,
            "weight": float(weight),
        }
    )


def _aggregate_with_pandas(rows: list[dict[str, Any]]) -> list[AggregatedSkillProof]:
    if not rows:
        return []

    df = pd.DataFrame(
        rows,
        columns=[
            "raw_token",
            "canonical_skill",
            "category",
            "repo_name",
            "proof_url",
            "commit_message",
            "modified_file",
            "weight",
        ],
    )
    df["is_commit_url"] = df["proof_url"].astype(str).str.contains("/commit/", na=False)

    aggregated: list[AggregatedSkillProof] = []
    for canonical_skill, group in df.groupby("canonical_skill", sort=False):
        evidence_count = int(len(group))
        total_weight = float(group["weight"].sum())
        score = round(min(5.0, max(2.5, 2.3 + total_weight * 0.45)), 2)

        ranked = group.sort_values(
            by=["is_commit_url", "weight"], ascending=[False, False]
        )
        best_row = ranked.iloc[0]
        category = str(best_row["category"])
        proof_url = str(best_row["proof_url"])

        repos = [r for r in group["repo_name"].dropna().astype(str).unique().tolist() if r]
        files = [f for f in group["modified_file"].dropna().astype(str).unique().tolist() if f]
        msgs = [m for m in group["commit_message"].dropna().astype(str).tolist() if m]

        repo_label = ", ".join(repos[:2]) if repos else "GitHub repositories"
        detail_parts: list[str] = []
        if files:
            detail_parts.append(f"modified {', '.join(files[:3])}")
        if msgs:
            detail_parts.append(f"latest: '{msgs[0][:70]}'")
        detail_suffix = f" ({'; '.join(detail_parts)})" if detail_parts else ""
        commit_summary = (
            f"Verified across {evidence_count} GitHub signal(s) in {repo_label}{detail_suffix}."
        )

        aggregated.append(
            AggregatedSkillProof(
                skill_name=str(canonical_skill),
                category=category,
                score=score,
                proof_url=proof_url,
                commit_summary=commit_summary,
                evidence_count=evidence_count,
            )
        )

    aggregated.sort(key=lambda item: (-item.score, -item.evidence_count, item.skill_name.lower()))
    return aggregated


def verify_github_profile(
    github_username: str,
    max_repos: int = 6,
    *,
    client: httpx.Client | None = None,
) -> GitHubVerificationResult:
    """Fetch GitHub repos, commits, diffs, and manifests and normalize skill evidence via Pandas."""
    username = sanitize_github_username(github_username)
    owns_client = client is None
    http = client or create_http_client()

    evidence_rows: list[dict[str, Any]] = []
    commits_analyzed = 0
    repos_analyzed = 0

    try:
        repos_payload = _github_get(
            http,
            f"/users/{username}/repos",
            params={"sort": "updated", "per_page": max_repos},
            raise_on_404=True,
            username=username,
        )
        if not isinstance(repos_payload, list):
            repos_payload = []

        non_fork_repos = [r for r in repos_payload if isinstance(r, dict) and not r.get("fork")]
        selected_repos = (non_fork_repos or repos_payload)[:max_repos]
        repos_analyzed = len(selected_repos)

        for repo in selected_repos:
            full_name = str(repo.get("full_name") or "").strip()
            if "/" not in full_name:
                continue
            repo_html_url = str(repo.get("html_url") or f"https://github.com/{full_name}")

            # 1. Language breakdown
            langs = _github_get(http, f"/repos/{full_name}/languages")
            if isinstance(langs, dict):
                for lang_name in langs.keys():
                    _append_evidence(
                        evidence_rows,
                        raw_token=str(lang_name),
                        repo_name=full_name,
                        proof_url=repo_html_url,
                        commit_message="",
                        modified_file="",
                        weight=1.8,
                    )

            # 2. Recent commits (author-filtered first, fallback to latest commits)
            commits = _github_get(
                http,
                f"/repos/{full_name}/commits",
                params={"author": username, "per_page": 5},
            )
            if not isinstance(commits, list) or not commits:
                commits = _github_get(
                    http,
                    f"/repos/{full_name}/commits",
                    params={"per_page": 5},
                )
            if not isinstance(commits, list):
                commits = []

            commits_analyzed += len(commits)
            for commit in commits:
                if not isinstance(commit, dict):
                    continue
                c_html = str(commit.get("html_url") or repo_html_url)
                c_msg = (
                    str(((commit.get("commit") or {}).get("message") or ""))
                    .splitlines()[0]
                    .strip()
                )
                for tok in _extract_tokens_from_text(c_msg):
                    _append_evidence(
                        evidence_rows,
                        raw_token=tok,
                        repo_name=full_name,
                        proof_url=c_html,
                        commit_message=c_msg,
                        modified_file="",
                        weight=1.5,
                    )

            # 3. Inspect detailed commit files/diffs for up to 2 recent commits
            for commit in commits[:2]:
                sha = str(commit.get("sha") or "").strip()
                if not sha:
                    continue
                detail = _github_get(http, f"/repos/{full_name}/commits/{sha}")
                if not isinstance(detail, dict):
                    continue
                d_html = str(detail.get("html_url") or commit.get("html_url") or repo_html_url)
                d_msg = (
                    str(((detail.get("commit") or {}).get("message") or ""))
                    .splitlines()[0]
                    .strip()
                )
                for f_item in detail.get("files") or []:
                    if not isinstance(f_item, dict):
                        continue
                    fname = str(f_item.get("filename") or "").strip()
                    lower_fname = Path(fname).name.lower()
                    ext = Path(fname).suffix.lower()

                    if lower_fname in MANIFEST_FILENAMES:
                        _append_evidence(
                            evidence_rows,
                            raw_token=lower_fname,
                            repo_name=full_name,
                            proof_url=d_html,
                            commit_message=d_msg,
                            modified_file=fname,
                            weight=2.2,
                        )
                    elif ext in EXTENSION_TOKEN_MAP:
                        _append_evidence(
                            evidence_rows,
                            raw_token=EXTENSION_TOKEN_MAP[ext],
                            repo_name=full_name,
                            proof_url=d_html,
                            commit_message=d_msg,
                            modified_file=fname,
                            weight=2.0,
                        )

                    patch = str(f_item.get("patch") or "")
                    for tok in _extract_tokens_from_text(patch):
                        _append_evidence(
                            evidence_rows,
                            raw_token=tok,
                            repo_name=full_name,
                            proof_url=d_html,
                            commit_message=d_msg,
                            modified_file=fname,
                            weight=1.6,
                        )

            # 4. Root manifest inspection via single directory listing
            root_entries = _github_get(http, f"/repos/{full_name}/contents/")
            if isinstance(root_entries, list):
                for entry in root_entries:
                    if not isinstance(entry, dict) or entry.get("type") != "file":
                        continue
                    entry_name = str(entry.get("name") or "").strip()
                    lower_entry = entry_name.lower()
                    if lower_entry not in MANIFEST_FILENAMES:
                        continue

                    entry_path = str(entry.get("path") or entry_name)
                    entry_html = str(entry.get("html_url") or repo_html_url)
                    if lower_entry in ("dockerfile", "docker-compose.yml", "docker-compose.yaml"):
                        _append_evidence(
                            evidence_rows,
                            raw_token=lower_entry,
                            repo_name=full_name,
                            proof_url=entry_html,
                            commit_message="",
                            modified_file=entry_name,
                            weight=2.5,
                        )
                    else:
                        manifest_payload = _github_get(
                            http, f"/repos/{full_name}/contents/{entry_path}"
                        )
                        manifest_text = _decode_manifest_content(manifest_payload)
                        manifest_url = str(
                            (manifest_payload or {}).get("html_url") or entry_html
                        )
                        for tok in _extract_tokens_from_manifest(entry_name, manifest_text):
                            _append_evidence(
                                evidence_rows,
                                raw_token=tok,
                                repo_name=full_name,
                                proof_url=manifest_url,
                                commit_message="",
                                modified_file=entry_name,
                                weight=2.5,
                            )
    finally:
        if owns_client:
            http.close()

    skills = _aggregate_with_pandas(evidence_rows)
    return GitHubVerificationResult(
        github_username=username,
        repos_analyzed=repos_analyzed,
        commits_analyzed=commits_analyzed,
        skills=skills,
    )


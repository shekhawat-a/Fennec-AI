# Fennec AI

Fennec AI verifies technical resume claims against three evidence sources — the uploaded PDF resume, public GitHub repository activity, and a live AI voice interview with server-enforced integrity checks — giving recruiters and universities scored, auditable skill records.

**Live demo:** https://fennec-ai-five.vercel.app *(FastAPI backend on Railway via Docker, PostgreSQL on Neon)*

> **Project scope:** Originally started as a Build for Bharat 2.0 hackathon prototype; I independently rebuilt and own the FastAPI backend end to end (REST + WebSocket APIs, JWT/RBAC, ingestion pipelines, proctoring locks, PostgreSQL schema, tests, and Docker/Railway/Neon deployment). The Next.js app in `frontend/` serves as the demo client for this API.

## Core capabilities

- **PDF resume ingestion** — validates uploads (extension, 10 MB cap, `%PDF-` magic header), extracts text and links with PyMuPDF, and parses skills with Gemini/Groq (with a deterministic local fallback when no API key is configured).
- **GitHub skill verification** — inspects public repositories, languages, and dependency manifests via the GitHub REST API to cross-check claimed skills and attach proof links.
- **Real-time voice interviews** — `WS /api/interview/ws/{candidate_id}` runs spoken technical interviews (Gemini question generation/evaluation + Edge-TTS/Gemini audio), including follow-up trap questions to test depth on claimed skills.
- **Proctoring & server-side termination locks** — client integrity signals feed a strike tracker; reaching the strike limit marks the session terminated in the database and rejects any subsequent answers or score submissions server-side.
- **Multi-tenant RBAC** — JWT authentication with PBKDF2-HMAC-SHA256 password hashing across `student`, `recruiter`, and `university` roles. Recruiter job drives are tenant-scoped in the API layer so recruiters can only view and act on candidates in their own drives.
- **Recruiter & university workflows** — candidate ledger with shortlist/reject decisions, market skill-gap analysis, syllabus PDF ingestion, and curriculum-gap proposal export.
- **Graceful failure handling** — upstream AI/GitHub timeouts and database outages return structured `503` responses; `GET /api/health` runs a live DB check.

## Architecture

```mermaid
flowchart LR
    subgraph Client
        FE["Next.js frontend<br/>(Vercel)"]
    end
    subgraph Backend["FastAPI backend (Railway, Docker)"]
        API["REST routers<br/>auth · dashboard · drives<br/>ingest · recruiter · system"]
        WS["WebSocket interview<br/>/api/interview/ws/{id}"]
        SVC["Services<br/>resume parser · GitHub verifier<br/>voice session · proctor engine<br/>evaluation · ML scorer"]
        API --> SVC
        WS --> SVC
    end
    DB[("PostgreSQL (Neon)<br/>SQLite locally")]
    GH["GitHub REST API"]
    AI["Gemini / Groq / Edge-TTS"]

    FE -->|"HTTPS + JWT"| API
    FE -->|"WebSocket"| WS
    SVC --> DB
    SVC --> GH
    SVC --> AI
```

Backend layout: `backend/app/routers/` (HTTP/WebSocket routes), `backend/app/services/` (business logic), `backend/app/db_models.py` (SQLAlchemy models), `backend/app/schemas/` (Pydantic schemas), `backend/tests/` (pytest suite).

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend API | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic, WebSockets |
| Database | PostgreSQL (Neon) in production; SQLite fallback for local dev |
| AI / Voice | Google Gemini (`google-genai`), Groq, Edge-TTS |
| Ingestion & Scoring | PyMuPDF, `httpx` (GitHub REST API), `pandas`, `scikit-learn` |
| Frontend client | Next.js (App Router), React, TypeScript, Tailwind CSS, MediaPipe, `react-force-graph-3d` |
| Infra & CI | Docker, Railway (backend), Vercel (frontend), GitHub Actions (`pytest`) |

## API overview

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health` (DB-checked, returns `503` when DB is unavailable) |
| Auth | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` |
| Ingestion | `POST /api/ingest/resume`, `POST /api/ingest/github/{candidate_id}`, `POST /api/ingest/syllabus`, `POST /api/ingest/jobs` |
| Interview | `POST /api/interview/start`, `POST /api/interview/answer`, `GET /api/interview/history/{candidate_id}`, `GET /api/interview/policy`, `WS /api/interview/ws/{candidate_id}` |
| Dashboard | `GET /api/dashboard/candidates`, `GET /api/dashboard/candidate/{id}`, `GET /api/dashboard/gap/{id}`, `GET /api/dashboard/graph/{id}`, curriculum-gap & proposal export |
| Job drives | `POST`/`GET /api/drives`, `POST /api/drives/apply`, `PATCH /api/drives/{id}` |
| Recruiter | `PATCH /api/recruiter/candidates/{id}/decision`, `DELETE /api/recruiter/candidates/{id}`, `PUT /api/recruiter/audit-policy` |

Interactive OpenAPI schemas are served at `/docs` when the backend is running.

## Local setup

No database setup or API keys are required to boot locally — the backend defaults to SQLite and deterministic fallbacks.

### Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Runs at `http://localhost:8000` (health check at `/api/health`, docs at `/docs`). Copy `backend/.env.example` to `backend/.env` to add API keys or Postgres settings.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Runs at `http://localhost:3000` and points to `http://localhost:8000` by default (override via `NEXT_PUBLIC_API_URL` in `frontend/.env.example`).

## Testing

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests/ -q
```

31 tests run against an isolated temporary SQLite database covering auth/JWT fail-closed behavior, password hashing, role boundaries, cross-tenant recruiter isolation, WebSocket proctoring termination locks, upload validation, upstream-timeout `503` handling, CORS rules, and GitHub username validation. GitHub Actions runs this suite automatically on push and PRs.

## Deployment notes

1. **Neon PostgreSQL:** Provision a database and set `DATABASE_URL` (or `DATABASE_URL_POOLED`) on the backend service.
2. **Railway (backend):** Root directory `backend/`, built from `Dockerfile` per `railway.json` with health check on `/api/health`. Required production env vars: `JWT_SECRET` (signing fails closed if unset), `ALLOWED_ORIGINS` (exact frontend origin; wildcards rejected), `ENVIRONMENT=production`, plus AI provider keys.
3. **Vercel (frontend):** Root directory `frontend/`; set `NEXT_PUBLIC_API_URL` to the Railway backend URL (`NEXT_PUBLIC_WS_URL` is derived automatically if omitted).
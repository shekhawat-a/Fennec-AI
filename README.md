# Fennec AI

**Verified talent intelligence: turn resume claims into evidence.**

Resumes list skills; they rarely prove them. Fennec AI checks candidate claims
against three independent evidence sources — the resume itself, the candidate's
public GitHub activity, and a live AI voice interview with integrity
(proctoring) enforcement — and presents the result to recruiters and
universities as scored, auditable skill records instead of unverified keywords.

**Live demo:** https://fennec-ai-five.vercel.app
(FastAPI backend on Railway via Docker, PostgreSQL on Neon)

**At a glance:** multi-tenant RBAC (student / recruiter / university) ·
real-time WebSocket voice interviews with server-enforced termination locks ·
GitHub + resume evidence auditing · **31 backend tests, green in CI** ·
fail-closed JWT auth, exact-origin CORS, structured `503` degradation

## What it does

- **PDF resume ingestion** — upload a resume PDF (validated: extension, 10 MB
  cap, `%PDF-` header); text and embedded links are extracted with PyMuPDF and
  skills are parsed with Gemini/Groq, with a deterministic local fallback when
  no AI key is configured.
- **GitHub skill auditing** — a candidate's public GitHub profile is audited
  via the GitHub REST API (repositories, languages, dependency manifests);
  claimed skills are matched against that evidence and marked verified with
  proof links.
- **AI voice interviews over WebSockets** — `WS /api/interview/ws/{candidate_id}`
  runs a spoken interview (Gemini questions/evaluation, Edge-TTS/Gemini speech)
  including "trap" questions that test whether a candidate actually knows what
  they claimed.
- **Proctoring with termination locks** — browser-side integrity signals feed a
  strike tracker; at the strike limit the session is terminated for
  malpractice, persisted as such, and any follow-up answer or score submission
  for that session is rejected server-side.
- **Role-based, tenant-scoped access** — JWT auth (PBKDF2-HMAC-SHA256 password
  hashing) with student / recruiter / university roles. Recruiter job drives
  are tenant-scoped: a recruiter can only see and act on candidates in their
  own drives, enforced in the API layer and covered by tests.
- **Recruiter & university views** — candidate ledger with shortlist/reject
  decisions, skill-gap analysis against market benchmarks, syllabus-PDF
  ingestion, and curriculum-gap reporting with an exportable proposal.
- **Graceful degradation** — upstream AI/GitHub timeouts and database outages
  return clean `503` responses instead of stack traces; `/api/health` checks
  the database and returns `503` when it is unavailable.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend API | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic, WebSockets |
| Database | PostgreSQL (Neon) in production, SQLite for zero-setup local dev |
| AI / voice | Gemini (`google-genai`), Groq, Edge-TTS |
| Ingestion | PyMuPDF (PDF), httpx (GitHub REST API), pandas / scikit-learn (scoring) |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, MediaPipe (browser proctoring), react-force-graph-3d (skill graph) |
| Deployment | Docker + Railway (backend), Vercel (frontend), GitHub Actions (backend CI) |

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

Backend layout: `backend/app/routers/` (HTTP/WebSocket endpoints),
`backend/app/services/` (business logic), `backend/app/db_models.py`
(SQLAlchemy models), `backend/app/schemas/` (Pydantic request/response models),
`backend/tests/` (pytest suite).

## Running locally

No database setup or API keys are required to start: the backend falls back to
a local SQLite file and deterministic non-AI behaviour.

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

API at `http://localhost:8000`, health check at
`http://localhost:8000/api/health`, interactive docs at
`http://localhost:8000/docs`. Optional configuration lives in
[`backend/.env.example`](backend/.env.example) — copy it to `backend/.env`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. In development the frontend defaults to the API
at `http://localhost:8000` (override with `NEXT_PUBLIC_API_URL`, see
[`frontend/.env.example`](frontend/.env.example)).

### Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests/ -q
```

The suite (31 tests) covers health/security headers, auth and role
boundaries, cross-tenant access denial, WebSocket proctoring termination and
its lock on follow-up submissions, invalid-upload handling, upstream-timeout
`503`s, CORS behaviour, password hashing, JWT handling, and GitHub username
validation. Tests run against an isolated temporary SQLite database.

## API overview

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health` (DB-checked, `503` when DB is down) |
| Auth | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` |
| Ingestion | `POST /api/ingest/resume`, `POST /api/ingest/github/{candidate_id}`, `POST /api/ingest/syllabus`, `POST /api/ingest/jobs` |
| Interview | `POST /api/interview/start`, `POST /api/interview/answer`, `GET /api/interview/history/{candidate_id}`, `GET /api/interview/policy`, `WS /api/interview/ws/{candidate_id}` |
| Dashboard | `GET /api/dashboard/candidates`, `GET /api/dashboard/candidate/{id}`, `GET /api/dashboard/gap/{id}`, `GET /api/dashboard/graph/{id}`, university curriculum-gap + proposal export |
| Job drives | `POST/GET /api/drives`, `POST /api/drives/apply`, `PATCH /api/drives/{id}`, application status updates |
| Recruiter | `PATCH /api/recruiter/candidates/{id}/decision`, `DELETE /api/recruiter/candidates/{id}`, `PUT /api/recruiter/audit-policy` |

Full request/response schemas are in the OpenAPI docs at `/docs` on a running
backend.

## Deployment

1. **Neon PostgreSQL** — create a database; set its URL as `DATABASE_URL` on
   the backend service (`DATABASE_URL_POOLED` is accepted as a fallback).
2. **Railway (backend)** — service root `backend/`; builds the `Dockerfile`
   per `railway.json`, health-checks `/api/health`. Set `JWT_SECRET`
   (required in production — the app refuses to sign tokens without it),
   `ALLOWED_ORIGINS` (exact frontend origin; wildcards are rejected),
   `ENVIRONMENT=production`, and any AI provider keys.
3. **Vercel (frontend)** — root `frontend/`; set `NEXT_PUBLIC_API_URL` to the
   Railway API origin. The WebSocket URL is derived from it unless
   `NEXT_PUBLIC_WS_URL` is set.

## My role

Fennec AI originated as a team hackathon prototype (Build for Bharat 2.0);
**I rebuilt the backend solo from scratch** and own it end to end: the
FastAPI API and WebSocket interview service, JWT auth and multi-tenant RBAC,
resume/GitHub ingestion pipelines, proctoring strike tracking with
DB-persisted termination locks, PostgreSQL schema design, the 31-test
pytest suite, CI, and the Docker/Railway/Neon deployment. The web client in
this repo is the demo surface for that backend.

Security posture: JWT signing fails closed when `JWT_SECRET` is unset in
production, passwords are hashed with PBKDF2-HMAC-SHA256, CORS accepts exact
origins only (wildcards rejected), uploads are validated by extension, size
cap, and file header, and tenant isolation is enforced in the API layer and
covered by tests.

**Roadmap:** Alembic migrations, rate limiting on auth endpoints, and
expanded interview-evaluation analytics.

## License

[MIT](LICENSE)

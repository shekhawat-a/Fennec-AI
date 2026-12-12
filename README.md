# Fennec AI

Fennec AI is a verified talent intelligence platform that turns candidate claims into recruiter-ready evidence through resume and GitHub analysis, live AI voice interviews, and browser-based integrity checks. Its production architecture pairs a Next.js App Router frontend with a FastAPI API and WebSocket interview service, Gemini AI and Edge-TTS synchronized voice interrogation, MediaPipe browser proctoring with three-strike enforcement, a 3D Spherical Neural Nebula Skill Graph, multi-tenant RBAC, Neon PostgreSQL, and Docker-based backend deployment.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Web application | Next.js App Router, React, TypeScript |
| API and real-time interviews | FastAPI, SQLAlchemy, WebSockets |
| AI and voice | Gemini AI, Edge-TTS |
| Browser verification | MediaPipe proctoring, GitHub evidence analysis |
| Data and access control | Neon PostgreSQL, SQLAlchemy, multi-tenant RBAC |
| Deployment | Vercel, Railway, Docker |

## Architecture Highlights

- Resume, project, and GitHub evidence flow through the FastAPI service into candidate and skill records.
- Gemini-driven voice interviews use Edge-TTS for synchronized spoken questions and responses over WebSockets.
- Browser-side MediaPipe proctoring enforces a three-strike policy without uploading camera video.
- The 3D Spherical Neural Nebula Skill Graph presents verified skills and evidence relationships.
- Tenant-scoped role-based access supports candidate, recruiter, and university workflows.
- SQLAlchemy uses Neon PostgreSQL in production and falls back to local SQLite when no database URL is configured.

## Local Development

No database setup is required for local development; the backend creates and uses `backend/fennec.db` by default. AI provider credentials are optional for local startup.

### Backend

From the repository root in PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000`; its health endpoint is `http://localhost:8000/api/health`.

### Frontend

In another terminal, from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. In development, the frontend API client defaults to `http://localhost:8000`.

## Production Deployment

1. **Neon PostgreSQL:** Create a database and copy its PostgreSQL connection URL. Set it as `DATABASE_URL` in Railway. If only `DATABASE_URL_POOLED` is configured, the backend accepts that as a fallback.
2. **Railway:** Create a service from this repository with `backend/` as its root directory. Railway builds `Dockerfile` using `railway.json` and checks `/api/health`. Configure `JWT_SECRET`, `ALLOWED_ORIGINS` (the exact Vercel origin), and any required AI provider credentials as Railway variables.
3. **Vercel:** Import the repository with `frontend/` as the root directory. Set `NEXT_PUBLIC_API_URL` to the Railway public API origin, then deploy. The WebSocket URL is derived from this API URL unless `NEXT_PUBLIC_WS_URL` is explicitly set.

Use HTTPS origins in production and keep database credentials, signing secrets, and provider API keys in platform environment-variable settings rather than source control.

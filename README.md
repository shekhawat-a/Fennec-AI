# SkillProof-AI

SkillProof AI is a universal resume-first talent intelligence platform built on FastAPI, SQLAlchemy 2.0, Neon PostgreSQL, and Next.js. Candidates enter via universal PDF resume upload across any technical domain, verify claimed skills against real GitHub commits/PRs and Gemini Live Voice AI Double-Down interrogations, and power Student, Recruiter, and University Curriculum-Gap dashboards.

## Backend Setup (`backend/`)

1. Activate `backend/venv` and install dependencies from `backend/requirements.txt`.
2. Configure `DATABASE_URL` and AI API keys in `backend/.env`.
3. Seed universal industry and syllabus benchmarks into Neon PostgreSQL:
   ```bash
   python -m app.seed_benchmarks
   ```
4. Start the FastAPI server from `backend/`:
   ```bash
   uvicorn app.main:app --reload
   ```
5. Verify health and dashboard endpoints:
   - `GET /health`
   - `GET /api/dashboard/candidates`
   - `GET /api/dashboard/candidate/{candidate_id}`
   - `GET /api/dashboard/gap/{candidate_id}`

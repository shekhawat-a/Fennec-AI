# SkillProof AI — Master Context & Workspace Rules

## 1. Product Vision (Full Context)
**SkillProof AI** is an enterprise-grade AI talent intelligence platform ("A resume tells you what someone claims, SkillProof shows what they can prove").
It is a **100% Universal Resume-First Platform** connecting three personas on top of one relational PostgreSQL database:
1. **Student ("Proof Portfolio" & "Verification Arena"):** Uploads any PDF resume across any technical domain via **Universal Resume Upload** (`pymupdf` via `import pymupdf` + Gemini/Groq) and syncs real GitHub commits/PRs to build a 3D Verified Skill Graph (`react-force-graph-3d` with Focus Mode & proof drawer) and takes Gemini Multimodal Live Voice AI interrogations with Double-Down traps.
2. **Recruiter ("The Truth Filter"):** Filters candidates by SkillProof Score and Authenticity Rating, inspects GitHub proof links, and replays hidden false-premise trap interrogations.
3. **University ("Curriculum Gap Intelligence"):** Compares aggregate verified student skills vs. uploaded Syllabus PDFs vs. live Job Market Demand, and exports AI-generated curriculum update proposals.

## 2. Architecture & Tech Stack
- **Backend (`backend/`):** Python, FastAPI, SQLAlchemy 2.0, PostgreSQL (Neon via `DATABASE_URL` in `backend/.env`), Pandas (ETL/cleaning), `pymupdf` (`import pymupdf` for Universal Resume & PDF parsing), `httpx`, `groq` (structured JSON trap generation, resume extraction & evaluation), `google-genai` (Gemini Multimodal Live API over FastAPI WebSockets).
- **Frontend (`frontend/`):** Next.js (App Router, TypeScript), Tailwind CSS, Shadcn UI, Lucide icons, `react-force-graph-3d` (loaded with `ssr: false`), Web Audio API for reactive voice orb.
- **Core AI Protocol ("Double-Down"):** Interviews mix true-premise and false-premise trap questions. Never reveal traps mid-interview. If a candidate fabricates on Attempt 1, act impressed and press deeper (`FOLLOW_UP`); evaluate honestly on Attempt 2 (`VERIFIED`, `HUMAN_REVIEW`, `FLAGGED`).

## 3. Planned Build Roadmap (Execute ONLY the task asked in chat)
- **Phase 1:** Neon PostgreSQL connection, SQLAlchemy 2.0 models, universal industry benchmark seeder (`seed_benchmarks.py`), SQL-backed Dashboard, 3D Graph, and University Curriculum-Gap APIs.
- **Phase 2:** Centralize LLM prompts (`prompts.py`), migrate `trap_engine.py` and `interview_router.py` to PostgreSQL, persist interview verdicts to `interview_logs` and update `authenticity_score`.
- **Phase 3:** Pandas normalization & live ingestion APIs (`/api/ingest/resume`, `/api/ingest/github`, `/api/ingest/syllabus`, `/api/ingest/jobs`).
- **Phase 4:** Real-time Voice AI interrogation (`WS /api/interview/ws/{candidate_id}`) with Gemini Live API + JSON text fallback + post-interview Trap Reveal payload.
- **Phase 5:** Next.js shell, Recruiter Dashboard, and University Dashboard.
- **Phase 6:** Student Dashboard, 3D Skill Graph with Focus Mode, and Voice AI Interrogation Arena.

## 4. Strict Engineering Rules
- **Scope Discipline:** Use the roadmap above for architectural awareness, but ONLY implement the exact task requested in the current chat message. Never jump ahead to future phases.
- **Universal Resume-First Ingestion:** Zero `.xlsx` spreadsheets exist in the repository. All candidates enter via universal PDF resume upload across any domain with `dataset_source="resume_upload"`, storing arbitrary extracted skills (`source="resume_claim"`, `is_verified=False` until proven by GitHub commits/PRs or Voice AI interrogations) and extracted projects (`claimed_projects_json`).
- **Benchmark Join Rule:** Dashboard and skill-gap SQL queries MUST use `LEFT OUTER JOIN` against `market_curriculum_benchmarks` so arbitrary skills from any uploaded resume are never dropped.
- **Environment:** Run all Python commands using `backend/venv`. Never print or expose secrets from `backend/.env`.
- **Database Policy:** Live API routes must read and write strictly via Neon PostgreSQL (`app.database` + `app.db_models`).
- **Type Safety & Verification:** Frontend TypeScript types must match `backend/app/schemas/models.py` 1:1. Always run the requested verification command and fix errors before finishing a task.
- **UI Aesthetic:** High-contrast dark mode ("developer intelligence / mission control")—zinc/slate dark surfaces, emerald (`VERIFIED`), amber (`TRAP`/`FOLLOW_UP`), rose (`FLAGGED`/`CRITICAL GAP`).

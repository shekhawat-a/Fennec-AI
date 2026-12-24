import os
from pathlib import Path
from typing import Generator

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

DATABASE_URL = (
    os.getenv("DATABASE_URL") or os.getenv("DATABASE_URL_POOLED") or ""
).strip()
if not DATABASE_URL:
    local_database_path = Path(__file__).resolve().parents[1] / "fennec.db"
    DATABASE_URL = f"sqlite:///{local_database_path.as_posix()}"

if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
    )
elif DATABASE_URL.startswith("postgresql"):
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_recycle=300,
    )
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Create missing tables and run idempotent PostgreSQL migrations."""
    import app.db_models  # noqa: F401 - register models on Base.metadata
    from app.db_models import AuditPolicy

    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE users "
                    "ADD COLUMN IF NOT EXISTS is_demo BOOLEAN "
                    "DEFAULT false NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_users_is_demo "
                    "ON users (is_demo);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE candidates "
                    "ADD COLUMN IF NOT EXISTS owner_user_id VARCHAR(64) "
                    "REFERENCES users(id) ON DELETE SET NULL;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_candidates_owner_user_id "
                    "ON candidates (owner_user_id);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE candidates "
                    "ADD COLUMN IF NOT EXISTS recruiter_decision VARCHAR(32) "
                    "DEFAULT 'PENDING' NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE candidates "
                    "ADD COLUMN IF NOT EXISTS recruiter_notes TEXT;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE candidates "
                    "ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_candidates_recruiter_decision "
                    "ON candidates (recruiter_decision);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE candidates "
                    "ADD COLUMN IF NOT EXISTS is_demo BOOLEAN "
                    "DEFAULT false NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_candidates_is_demo "
                    "ON candidates (is_demo);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE market_curriculum_benchmarks "
                    "ADD COLUMN IF NOT EXISTS is_demo BOOLEAN "
                    "DEFAULT false NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_market_curriculum_benchmarks_is_demo "
                    "ON market_curriculum_benchmarks (is_demo);"
                )
            )
            conn.execute(
                text(
                    "DO $$ BEGIN "
                    "IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'market_curriculum_benchmarks_skill_name_key') THEN "
                    "ALTER TABLE market_curriculum_benchmarks DROP CONSTRAINT market_curriculum_benchmarks_skill_name_key; "
                    "END IF; "
                    "IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'ix_market_curriculum_benchmarks_skill_name' AND indexdef ILIKE '%UNIQUE%') THEN "
                    "DROP INDEX ix_market_curriculum_benchmarks_skill_name; "
                    "END IF; "
                    "END $$;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_market_curriculum_benchmarks_skill_name "
                    "ON market_curriculum_benchmarks (skill_name);"
                )
            )
            conn.execute(
                text(
                    "DO $$ BEGIN "
                    "IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_benchmark_skill_demo') THEN "
                    "ALTER TABLE market_curriculum_benchmarks "
                    "ADD CONSTRAINT uq_benchmark_skill_demo UNIQUE (skill_name, is_demo); "
                    "END IF; "
                    "END $$;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE audit_policies "
                    "ADD COLUMN IF NOT EXISTS recruiter_id VARCHAR(64) "
                    "REFERENCES users(id) ON DELETE CASCADE;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE audit_policies "
                    "ADD COLUMN IF NOT EXISTS drive_id VARCHAR(64) "
                    "REFERENCES job_drives(id) ON DELETE CASCADE;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE audit_policies "
                    "ADD COLUMN IF NOT EXISTS trap_strictness VARCHAR(32) "
                    "DEFAULT 'standard' NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_audit_policies_recruiter_id "
                    "ON audit_policies (recruiter_id);"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_audit_policies_drive_id "
                    "ON audit_policies (drive_id);"
                )
            )
            conn.execute(
                text(
                    "SELECT setval(pg_get_serial_sequence('audit_policies', 'id'), "
                    "COALESCE((SELECT MAX(id) FROM audit_policies), 1), true);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE interview_sessions "
                    "ADD COLUMN IF NOT EXISTS proctor_events JSON "
                    "DEFAULT '[]'::json NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE interview_sessions "
                    "ADD COLUMN IF NOT EXISTS proctor_integrity_score DOUBLE PRECISION "
                    "DEFAULT 100.0;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE interview_sessions "
                    "ADD COLUMN IF NOT EXISTS proctor_summary JSON;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE interview_sessions "
                    "ADD COLUMN IF NOT EXISTS terminated_for_malpractice BOOLEAN "
                    "DEFAULT false NOT NULL;"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE interview_sessions "
                    "ADD COLUMN IF NOT EXISTS termination_reason TEXT;"
                )
            )

    with SessionLocal() as db:
        if db.get(AuditPolicy, 1) is None:
            db.add(
                AuditPolicy(
                    id=1,
                    recruiter_id=None,
                    drive_id=None,
                    policy_name="Standard Forensic Audit",
                    base_question_count=8,
                    duration_minutes=15,
                    auto_scale_to_claims=True,
                    allow_practice_mode=True,
                    trap_strictness="standard",
                )
            )
            db.commit()

        # Demo sandbox accounts are seeded by default so the public demo
        # works out of the box; set SEED_DEMO_SANDBOX=false to disable.
        if os.getenv("SEED_DEMO_SANDBOX", "true").strip().lower() not in (
            "false",
            "0",
            "no",
        ):
            from app.services.demo_seed import seed_demo_sandbox

            seed_demo_sandbox(db)


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy database session for FastAPI dependencies."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


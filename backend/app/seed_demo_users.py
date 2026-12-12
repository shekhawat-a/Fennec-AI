"""Idempotent demo user seeder for Student, Recruiter, and University roles.

Run from backend/:
    python -m app.seed_demo_users
"""
from __future__ import annotations

from app.database import SessionLocal, init_db
from app.services.demo_seed import DEMO_USERS, seed_demo_sandbox

__all__ = ["DEMO_USERS", "seed_demo_users"]


def seed_demo_users() -> None:
    """Ensure the three demo role accounts and demo drives exist in Neon PostgreSQL."""
    init_db()
    with SessionLocal() as db:
        result = seed_demo_sandbox(db)

    print(
        f"Demo sandbox seed complete: {result['created_users']} users created, "
        f"{result['updated_users']} updated, {result['linked_applications']} demo applications linked."
    )


if __name__ == "__main__":
    seed_demo_users()

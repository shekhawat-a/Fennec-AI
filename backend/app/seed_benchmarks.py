"""Idempotent universal industry & syllabus benchmark seeder (Excel-free).

Run from backend/:
    python -m app.seed_benchmarks
"""
from sqlalchemy import delete, func, select

from app.database import SessionLocal, init_db
from app.db_models import (
    Candidate,
    InterviewLog,
    MarketCurriculumBenchmark,
    PersonalityTrait,
    VerifiedSkill,
)

UNIVERSAL_BENCHMARKS: list[dict] = [
    # High-demand cross-domain industry skills
    {
        "target_role": "Backend / AI Engineer",
        "skill_name": "Python",
        "category": "Backend",
        "market_demand": 96,
        "in_syllabus": True,
        "syllabus_topic": "Programming Fundamentals & Scripting",
    },
    {
        "target_role": "Backend Engineer",
        "skill_name": "FastAPI",
        "category": "Backend",
        "market_demand": 90,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Software Engineer",
        "skill_name": "Java",
        "category": "Backend",
        "market_demand": 86,
        "in_syllabus": True,
        "syllabus_topic": "Object-Oriented Programming (Java)",
    },
    {
        "target_role": "Systems Engineer",
        "skill_name": "C++",
        "category": "Systems",
        "market_demand": 82,
        "in_syllabus": True,
        "syllabus_topic": "Systems Programming & Memory Management",
    },
    {
        "target_role": "Full-Stack Engineer",
        "skill_name": "TypeScript",
        "category": "Frontend",
        "market_demand": 93,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Frontend Engineer",
        "skill_name": "React",
        "category": "Frontend",
        "market_demand": 92,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Full-Stack Engineer",
        "skill_name": "Next.js",
        "category": "Frontend",
        "market_demand": 89,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Backend Engineer",
        "skill_name": "Node.js",
        "category": "Backend",
        "market_demand": 87,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Data & Backend Engineer",
        "skill_name": "SQL",
        "category": "Data Engineering",
        "market_demand": 95,
        "in_syllabus": True,
        "syllabus_topic": "Database Management Systems (DBMS)",
    },
    {
        "target_role": "Backend Engineer",
        "skill_name": "PostgreSQL",
        "category": "Data Engineering",
        "market_demand": 91,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Cloud & DevOps Engineer",
        "skill_name": "Docker",
        "category": "Cloud & DevOps",
        "market_demand": 92,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Cloud & DevOps Engineer",
        "skill_name": "Kubernetes",
        "category": "Cloud & DevOps",
        "market_demand": 86,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Software Engineer",
        "skill_name": "Git",
        "category": "Systems",
        "market_demand": 94,
        "in_syllabus": True,
        "syllabus_topic": "Software Engineering & Version Control",
    },
    {
        "target_role": "ML Engineer",
        "skill_name": "PyTorch",
        "category": "AI & ML",
        "market_demand": 94,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "ML Engineer",
        "skill_name": "Machine Learning",
        "category": "AI & ML",
        "market_demand": 93,
        "in_syllabus": True,
        "syllabus_topic": "Machine Learning & Pattern Recognition",
    },
    {
        "target_role": "AI Engineer",
        "skill_name": "LLMs & RAG",
        "category": "AI & ML",
        "market_demand": 98,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Senior Software Engineer",
        "skill_name": "System Design",
        "category": "Systems",
        "market_demand": 91,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Backend Engineer",
        "skill_name": "REST APIs",
        "category": "Backend",
        "market_demand": 90,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Cloud Engineer",
        "skill_name": "AWS",
        "category": "Cloud & DevOps",
        "market_demand": 93,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "DevOps Engineer",
        "skill_name": "CI/CD",
        "category": "Cloud & DevOps",
        "market_demand": 88,
        "in_syllabus": False,
        "syllabus_topic": None,
    },
    {
        "target_role": "Software Engineer",
        "skill_name": "Data Structures & Algorithms",
        "category": "Systems",
        "market_demand": 91,
        "in_syllabus": True,
        "syllabus_topic": "Data Structures & Algorithms",
    },
    {
        "target_role": "Systems / Cloud Engineer",
        "skill_name": "Linux",
        "category": "Systems",
        "market_demand": 89,
        "in_syllabus": True,
        "syllabus_topic": "Operating Systems",
    },
    # Legacy / low-demand syllabus topics for University curriculum-gap analytics
    {
        "target_role": "Enterprise Legacy",
        "skill_name": "SOAP / XML Web Services",
        "category": "Backend",
        "market_demand": 18,
        "in_syllabus": True,
        "syllabus_topic": "Enterprise Service-Oriented Architecture",
    },
    {
        "target_role": "Frontend Engineer",
        "skill_name": "jQuery",
        "category": "Frontend",
        "market_demand": 22,
        "in_syllabus": True,
        "syllabus_topic": "Web Technologies & DOM Scripting",
    },
    {
        "target_role": "Software Engineer",
        "skill_name": "Manual Waterfall Testing",
        "category": "Systems",
        "market_demand": 25,
        "in_syllabus": True,
        "syllabus_topic": "Software Testing & SDLC",
    },
]


def _print_table_counts(db) -> None:
    candidates_count = db.scalar(select(func.count(Candidate.id)))
    skills_count = db.scalar(select(func.count(VerifiedSkill.id)))
    traits_count = db.scalar(select(func.count(PersonalityTrait.id)))
    benchmarks_count = db.scalar(select(func.count(MarketCurriculumBenchmark.id)))
    interviews_count = db.scalar(select(func.count(InterviewLog.id)))

    print("Database Table Counts:")
    print(f"  candidates                   : {candidates_count}")
    print(f"  verified_skills              : {skills_count}")
    print(f"  personality_traits           : {traits_count}")
    print(f"  market_curriculum_benchmarks : {benchmarks_count}")
    print(f"  interview_logs               : {interviews_count}")


def seed_benchmarks() -> None:
    """Clear stale demo-only benchmarks and idempotently upsert demo universal benchmarks."""
    init_db()
    target_names = [entry["skill_name"] for entry in UNIVERSAL_BENCHMARKS]

    with SessionLocal() as db:
        deleted_result = db.execute(
            delete(MarketCurriculumBenchmark).where(
                MarketCurriculumBenchmark.is_demo.is_(True),
                MarketCurriculumBenchmark.skill_name.not_in(target_names),
            )
        )
        deleted_count = deleted_result.rowcount or 0

        existing_by_name = {
            row.skill_name: row
            for row in db.scalars(
                select(MarketCurriculumBenchmark).where(
                    MarketCurriculumBenchmark.is_demo.is_(True)
                )
            ).all()
        }

        to_insert: list[MarketCurriculumBenchmark] = []
        updated_count = 0

        for entry in UNIVERSAL_BENCHMARKS:
            existing = existing_by_name.get(entry["skill_name"])
            if existing is None:
                to_insert.append(MarketCurriculumBenchmark(**entry, is_demo=True))
            else:
                changed = False
                for field in (
                    "target_role",
                    "category",
                    "market_demand",
                    "in_syllabus",
                    "syllabus_topic",
                ):
                    if getattr(existing, field) != entry[field]:
                        setattr(existing, field, entry[field])
                        changed = True
                if changed:
                    updated_count += 1

        if to_insert:
            db.add_all(to_insert)

        db.commit()
        print(
            f"Universal benchmark seed complete: -{deleted_count} stale, "
            f"+{len(to_insert)} inserted, {updated_count} updated."
        )
        _print_table_counts(db)


if __name__ == "__main__":
    seed_benchmarks()


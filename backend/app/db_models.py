"""SQLAlchemy 2.0 relational models for SkillProof-AI."""
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class User(Base):
    """Authenticated user account with strict role-based access control."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    organization: Mapped[str | None] = mapped_column(String(160), nullable=True)
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false", index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    candidates: Mapped[list["Candidate"]] = relationship(back_populates="owner")
    job_drives: Mapped[list["JobDrive"]] = relationship(
        back_populates="recruiter", cascade="all, delete-orphan"
    )
    audit_policies: Mapped[list["AuditPolicy"]] = relationship(
        back_populates="recruiter", cascade="all, delete-orphan"
    )


class Candidate(Base):
    """Candidate entity supporting collision-free JDS technical and SDS behavioral IDs."""

    __tablename__ = "candidates"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, index=True)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    dataset_source: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="resume_upload",
        server_default="resume_upload",
        index=True,
    )
    github_username: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    target_role: Mapped[str] = mapped_column(
        String(120), default="General Tech", server_default="General Tech", index=True
    )
    suitability_score: Mapped[float] = mapped_column(Float, default=0.0)
    authenticity_score: Mapped[float] = mapped_column(Float, default=100.0)
    recruiter_decision: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="PENDING",
        server_default="PENDING",
        index=True,
    )
    recruiter_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resume_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    claimed_projects_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_resume_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false", index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    skills: Mapped[list["VerifiedSkill"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    traits: Mapped[list["PersonalityTrait"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    interviews: Mapped[list["InterviewLog"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    interview_sessions: Mapped[list["InterviewSession"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    applications: Mapped[list["JobApplication"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    owner: Mapped["User | None"] = relationship(back_populates="candidates")


class VerifiedSkill(Base):
    """Verified or baseline technical skills associated with a candidate."""

    __tablename__ = "verified_skills"
    __table_args__ = (
        UniqueConstraint("candidate_id", "skill_name", name="uq_candidate_skill"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    skill_name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), default="General", index=True)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    source: Mapped[str] = mapped_column(String(50), default="jds_baseline")
    is_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", index=True
    )
    proof_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    commit_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    candidate: Mapped["Candidate"] = relationship(back_populates="skills")


class PersonalityTrait(Base):
    """Behavioral personality trait scores associated with a candidate."""

    __tablename__ = "personality_traits"
    __table_args__ = (
        UniqueConstraint("candidate_id", "trait_name", name="uq_candidate_trait"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    trait_name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    score: Mapped[float] = mapped_column(Float, nullable=False)

    candidate: Mapped["Candidate"] = relationship(back_populates="traits")


class MarketCurriculumBenchmark(Base):
    """Market skill demand vs. university syllabus coverage benchmark."""

    __tablename__ = "market_curriculum_benchmarks"
    __table_args__ = (
        UniqueConstraint("skill_name", "is_demo", name="uq_benchmark_skill_demo"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    target_role: Mapped[str] = mapped_column(String(100), default="Data Scientist", index=True)
    skill_name: Mapped[str] = mapped_column(
        String(120), nullable=False, index=True
    )
    category: Mapped[str] = mapped_column(String(64), default="General")
    market_demand: Mapped[int] = mapped_column(Integer, default=80)
    in_syllabus: Mapped[bool] = mapped_column(Boolean, default=False)
    syllabus_topic: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false", index=True
    )


class InterviewLog(Base):
    """Persisted interview question, candidate response, and AI evaluation verdict."""

    __tablename__ = "interview_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    interview_type: Mapped[str] = mapped_column(String(32), default="technical")
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    is_trap: Mapped[bool] = mapped_column(Boolean, default=False)
    candidate_answer: Mapped[str] = mapped_column(Text, nullable=False)
    attempt_number: Mapped[int] = mapped_column(Integer, default=1)
    verdict: Mapped[str] = mapped_column(String(32), nullable=False)
    reasoning: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    candidate: Mapped["Candidate"] = relationship(back_populates="interviews")


class InterviewSession(Base):
    """Persisted official interview session metadata and proctoring integrity telemetry."""

    __tablename__ = "interview_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, index=True)
    candidate_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    drive_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("job_drives.id", ondelete="SET NULL"), nullable=True, index=True
    )
    interview_type: Mapped[str] = mapped_column(String(32), default="technical")
    session_mode: Mapped[str] = mapped_column(String(32), default="official", index=True)
    status: Mapped[str] = mapped_column(String(32), default="in_progress")
    total_questions: Mapped[int] = mapped_column(Integer, default=8)
    questions_completed: Mapped[int] = mapped_column(Integer, default=0)
    proctor_events: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, nullable=False, default=list
    )
    proctor_integrity_score: Mapped[float | None] = mapped_column(
        Float, nullable=True, default=100.0
    )
    proctor_summary: Mapped[dict[str, Any] | None] = mapped_column(
        JSON, nullable=True
    )
    terminated_for_malpractice: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    termination_reason: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    candidate: Mapped["Candidate"] = relationship(back_populates="interview_sessions")


class JobDrive(Base):
    """Multi-tenant recruiter job drive with invite code and isolated applicant scope."""

    __tablename__ = "job_drives"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, index=True)
    recruiter_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    company_name: Mapped[str] = mapped_column(String(160), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    required_skills: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    invite_code: Mapped[str] = mapped_column(
        String(32), unique=True, nullable=False, index=True
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false", index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    recruiter: Mapped["User"] = relationship(back_populates="job_drives")
    applications: Mapped[list["JobApplication"]] = relationship(
        back_populates="drive", cascade="all, delete-orphan"
    )
    audit_policies: Mapped[list["AuditPolicy"]] = relationship(
        back_populates="drive", cascade="all, delete-orphan"
    )


class JobApplication(Base):
    """Application linking a candidate profile to a recruiter's job drive."""

    __tablename__ = "job_applications"
    __table_args__ = (
        UniqueConstraint("drive_id", "candidate_id", name="uq_drive_candidate_application"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, index=True)
    drive_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("job_drives.id", ondelete="CASCADE"), nullable=False, index=True
    )
    candidate_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("candidates.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_user_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="applied", server_default="applied", index=True
    )
    recruiter_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    applied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    drive: Mapped["JobDrive"] = relationship(back_populates="applications")
    candidate: Mapped["Candidate"] = relationship(back_populates="applications")


class AuditPolicy(Base):
    """Recruiter-configured forensic audit policy (global fallback id=1 or scoped by recruiter/drive)."""

    __tablename__ = "audit_policies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    recruiter_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    drive_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("job_drives.id", ondelete="CASCADE"), nullable=True, index=True
    )
    policy_name: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        default="Standard Forensic Audit",
        server_default="Standard Forensic Audit",
    )
    base_question_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=8, server_default="8"
    )
    duration_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=15, server_default="15"
    )
    auto_scale_to_claims: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    allow_practice_mode: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    trap_strictness: Mapped[str] = mapped_column(
        String(32), nullable=False, default="standard", server_default="standard"
    )
    updated_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    recruiter: Mapped["User | None"] = relationship(back_populates="audit_policies")
    drive: Mapped["JobDrive | None"] = relationship(back_populates="audit_policies")


def resolve_official_audit_scope(
    policy: AuditPolicy, unverified_skill_count: int
) -> tuple[int, int, bool]:
    """Compute authoritative (questions, duration_minutes, was_auto_scaled) for official audits."""
    base_questions = int(policy.base_question_count)
    base_duration = int(policy.duration_minutes)
    if not policy.auto_scale_to_claims:
        return (base_questions, base_duration, False)

    unverified = max(0, int(unverified_skill_count))
    effective_questions = min(12, max(base_questions, min(unverified, 10)))
    effective_duration = max(base_duration, effective_questions * 2)
    was_auto_scaled = effective_questions > base_questions
    return (effective_questions, effective_duration, was_auto_scaled)



"""Pydantic data contracts shared by the auth, dashboard, ingest, and interview routers."""
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------- Auth & Public Stats ----------
UserRole = Literal["student", "recruiter", "university"]
RecruiterDecision = Literal["PENDING", "SHORTLISTED", "REJECTED"]


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=1, max_length=120)
    role: UserRole
    organization: str | None = Field(default=None, max_length=160)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        local, sep, domain = cleaned.partition("@")
        if not sep or not local or "." not in domain:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("full_name")
    @classmethod
    def _clean_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name cannot be empty.")
        return cleaned

    @field_validator("organization")
    @classmethod
    def _clean_organization(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    role: UserRole
    organization: str | None = None
    is_demo: bool = False
    created_at: datetime


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class PublicStatsResponse(BaseModel):
    total_candidates: int
    total_benchmarks: int
    verified_skills_count: int


# ---------- Dashboard ----------
class VerifiedSkillItem(BaseModel):
    skill_name: str
    category: str
    score: float
    source: str
    is_verified: bool
    proof_url: str | None = None
    commit_summary: str | None = None


class PersonalityTraitItem(BaseModel):
    trait_name: str
    score: float


class InterviewLogItem(BaseModel):
    id: int
    interview_type: str
    question_text: str
    is_trap: bool
    candidate_answer: str
    attempt_number: int
    verdict: str
    reasoning: str
    created_at: datetime


class AuditCoveragePayload(BaseModel):
    official_questions_evaluated: int = 0
    policy_target_questions: int = 8
    unverified_skills_remaining: int = 0
    status: Literal["FULL_AUDIT", "PARTIAL_AUDIT", "NOT_AUDITED"] = "NOT_AUDITED"


TrapStrictness = Literal["lenient", "standard", "strict"]


class AuditPolicyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    recruiter_id: str | None = None
    drive_id: str | None = None
    policy_name: str
    base_question_count: int
    duration_minutes: int
    auto_scale_to_claims: bool
    allow_practice_mode: bool
    trap_strictness: TrapStrictness = "standard"
    updated_by: str | None = None
    updated_at: datetime
    resolved_questions: int | None = None
    resolved_duration_minutes: int | None = None
    was_auto_scaled: bool | None = None
    unverified_skill_count: int | None = None


class AuditPolicyUpdateRequest(BaseModel):
    drive_id: str | None = None
    policy_name: str | None = Field(default=None, min_length=1, max_length=120)
    base_question_count: int | None = Field(default=None, ge=5, le=12)
    duration_minutes: int | None = Field(default=None, ge=10, le=25)
    auto_scale_to_claims: bool | None = None
    allow_practice_mode: bool | None = None
    trap_strictness: TrapStrictness | None = None

    @field_validator("policy_name")
    @classmethod
    def _clean_policy_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Policy name cannot be empty.")
        return cleaned


class CandidateSuitability(BaseModel):
    candidate_id: str
    name: str
    dataset_source: str
    target_role: str
    github_username: str | None = None
    suitability_score: float = Field(..., ge=0, le=100)
    authenticity_score: float = Field(100.0, ge=0, le=100)
    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)
    verified_skill_count: int = 0
    claimed_skill_count: int = 0
    recruiter_decision: RecruiterDecision = "PENDING"
    recruiter_notes: str | None = None
    reviewed_at: datetime | None = None
    needs_human_review: bool = False
    audit_coverage: AuditCoveragePayload = Field(default_factory=AuditCoveragePayload)
    application_status: str | None = None
    applied_drive_id: str | None = None
    applied_drive_title: str | None = None
    proctor_integrity_score: float | None = None
    proctor_verdict: Literal[
        "CLEAN", "REVIEW_RECOMMENDED", "HIGH_RISK", "TERMINATED_MALPRACTICE"
    ] | None = None
    terminated_for_malpractice: bool = False
    proctor_alert_count: int | None = None


class RecruiterDecisionRequest(BaseModel):
    decision: RecruiterDecision
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class RecruiterDecisionResponse(BaseModel):
    candidate_id: str
    recruiter_decision: RecruiterDecision
    recruiter_notes: str | None = None
    reviewed_at: datetime | None = None
    needs_human_review: bool = False


class CandidateDeleteResponse(BaseModel):
    deleted: bool
    candidate_id: str


class CandidateDetailResponse(CandidateSuitability):
    resume_summary: str | None = None
    claimed_projects: list[dict[str, Any]] = Field(default_factory=list)
    skills: list[VerifiedSkillItem] = Field(default_factory=list)
    traits: list[PersonalityTraitItem] = Field(default_factory=list)
    interviews: list[InterviewLogItem] = Field(default_factory=list)
    termination_reason: str | None = None
    proctor_summary: dict[str, Any] | None = None
    proctor_events: list[dict[str, Any]] = Field(default_factory=list)


class SkillStatus(BaseModel):
    skill: str
    category: str = "General"
    score: float = 0.0
    status: Literal["verified_strength", "unverified_claim", "skill_gap"]
    is_verified: bool = False
    market_demand: int = Field(50, ge=0, le=100, description="Relative market demand, 0-100")
    in_syllabus: bool | None = None
    benchmark_matched: bool = False


class SkillGapResponse(BaseModel):
    """Flat market-vs-candidate table (replaces the 3D graph)."""
    candidate_id: str
    target_role: str
    skills: list[SkillStatus]


class GraphNode(BaseModel):
    id: str
    label: str
    group: Literal["candidate", "category", "skill", "project"]
    val: float
    color: str
    category: str | None = None
    score: float | None = None
    is_verified: bool | None = None
    source: str | None = None
    proof_url: str | None = None
    commit_summary: str | None = None
    description: str | None = None


class GraphLink(BaseModel):
    source: str
    target: str
    relation: Literal["has_category", "has_skill", "used_in_project", "built_project"]
    strength: float


class SkillGraphResponse(BaseModel):
    candidate_id: str
    candidate_name: str
    target_role: str
    verified_count: int
    unverified_count: int
    nodes: list[GraphNode]
    links: list[GraphLink]


# ---------- University Curriculum-Gap & Proposal ----------
class CurriculumGapItem(BaseModel):
    skill_name: str
    category: str
    target_role: str
    market_demand: int
    in_syllabus: bool
    syllabus_topic: str | None = None
    avg_student_score: float
    avg_verified_score: float
    total_student_count: int
    verified_student_count: int
    gap_score: float
    gap_status: Literal["critical_gap", "outdated_topic", "aligned"]


class CurriculumGapSummary(BaseModel):
    total_candidates: int
    total_benchmarks: int
    critical_gaps_count: int
    outdated_topics_count: int
    aligned_count: int
    avg_verified_readiness: float


class UniversityCurriculumGapResponse(BaseModel):
    summary: CurriculumGapSummary
    items: list[CurriculumGapItem]
    unbenchmarked_student_skills: list[str] = Field(default_factory=list)


class ProposalExportRequest(BaseModel):
    department_name: str = "Computer Science & Engineering"
    target_role: str | None = None
    academic_term: str = "Upcoming Academic Year"


class ProposalExportResponse(BaseModel):
    department_name: str
    academic_term: str
    generated_at: datetime
    provider: Literal["gemini", "groq", "deterministic_fallback"]
    summary: CurriculumGapSummary
    proposal_markdown: str


# ---------- Ingestion (Universal Resume Upload) ----------
class ExtractedProject(BaseModel):
    title: str
    description: str
    tech_stack: list[str] = Field(default_factory=list)
    key_claims: list[str] = Field(default_factory=list)


class ExtractedSkill(BaseModel):
    skill_name: str
    category: str = "General"
    score: float = Field(default=3.0, ge=1.0, le=5.0)


class ResumeUploadResponse(BaseModel):
    candidate_id: str
    name: str
    target_role: str
    github_username: str | None = None
    resume_summary: str
    suitability_score: float = Field(..., ge=0, le=100)
    authenticity_score: float = Field(100.0, ge=0, le=100)
    extracted_skills_count: int
    extracted_projects_count: int
    skills: list[VerifiedSkillItem] = Field(default_factory=list)
    claimed_projects: list[ExtractedProject] = Field(default_factory=list)
    parser_provider: Literal["gemini", "groq", "heuristic_fallback"]


class GitHubVerifyRequest(BaseModel):
    github_username: str | None = None
    max_repos: int = Field(default=6, ge=1, le=15)


class GitHubSkillEvidence(BaseModel):
    skill_name: str
    category: str
    score: float
    status: Literal["verified_claim", "newly_discovered"]
    proof_url: str
    commit_summary: str
    evidence_count: int


class GitHubVerifyResponse(BaseModel):
    candidate_id: str
    github_username: str
    repos_analyzed: int
    commits_analyzed: int
    verified_claims_count: int
    newly_discovered_count: int
    unverified_remaining_count: int
    updated_suitability_score: float
    evidences: list[GitHubSkillEvidence]


class SyllabusSkillUpdate(BaseModel):
    skill_name: str
    category: str
    syllabus_topic: str | None = None
    status: Literal["matched_updated", "newly_added"]


class SyllabusUploadResponse(BaseModel):
    department_name: str
    target_role: str
    extracted_topics_count: int
    benchmarks_updated_count: int
    benchmarks_created_count: int
    parser_provider: Literal["gemini", "groq", "heuristic_fallback"]
    skills: list[SyllabusSkillUpdate]


class JobSkillDemandInput(BaseModel):
    skill_name: str
    category: str = "General"
    market_demand: int = Field(ge=0, le=100)
    target_role: str | None = None


class JobDemandIngestRequest(BaseModel):
    target_role: str = "General Tech"
    job_descriptions: list[str] = Field(default_factory=list)
    skill_demands: list[JobSkillDemandInput] = Field(default_factory=list)


class JobDemandUpdate(BaseModel):
    skill_name: str
    category: str
    target_role: str
    market_demand: int
    in_syllabus: bool
    status: Literal["updated", "created"]


class JobDemandIngestResponse(BaseModel):
    target_role: str
    job_descriptions_processed: int
    benchmarks_updated_count: int
    benchmarks_created_count: int
    parser_provider: Literal["gemini", "groq", "heuristic_fallback", "direct_input"]
    items: list[JobDemandUpdate]


# ---------- Interviews ----------
class InterviewStartRequest(BaseModel):
    candidate_id: str
    interview_type: Literal["technical", "behavioral"] = "technical"
    force_trap: bool | None = None
    preferred_skill: str | None = None


class InterviewStartResponse(BaseModel):
    session_id: str
    candidate_id: str
    candidate_name: str
    interview_type: str
    target_skill: str
    target_project: str | None = None
    question_text: str
    difficulty: str
    attempt_number: int = 1
    provider: str


class InterviewAnswerRequest(BaseModel):
    session_id: str
    candidate_answer: str


class TrapRevealPayload(BaseModel):
    was_trap: bool
    trap_concept: str | None = None
    trap_reveal_summary: str
    target_skill: str


class InterviewAnswerResponse(BaseModel):
    session_id: str
    candidate_id: str
    attempt_number: int
    verdict: Literal["VERIFIED", "FOLLOW_UP", "HUMAN_REVIEW", "FLAGGED"]
    follow_up_question: str | None = None
    reasoning: str | None = None
    trap_reveal: TrapRevealPayload | None = None
    updated_authenticity_score: float
    skill_promoted: bool
    is_session_complete: bool
    provider: str


class QuestionOutcomeItem(BaseModel):
    question_index: int
    target_skill: str
    target_project: str | None = None
    question_text: str
    was_trap: bool
    trap_concept: str | None = None
    final_verdict: Literal["VERIFIED", "HUMAN_REVIEW", "FLAGGED"]
    attempts_used: int
    skill_promoted: bool
    reasoning: str
    trap_reveal_summary: str


class EvaluationSummaryPayload(BaseModel):
    total_questions_evaluated: int
    true_premise_total: int
    true_premise_correct: int
    true_premise_wrong: int
    false_premise_trap_total: int
    traps_caught_honestly: int
    traps_failed_or_doubled_down: int
    human_review_count: int
    skills_verified_in_interview: list[str]
    authenticity_score: float
    suitability_score: float
    verified_skills_count: int
    total_skills_count: int
    score_reasoning: str
    audit_coverage: AuditCoveragePayload = Field(default_factory=AuditCoveragePayload)


class InterviewHistoryResponse(BaseModel):
    candidate_id: str
    candidate_name: str
    authenticity_score: float
    total_logs: int
    verified_count: int
    flagged_count: int
    human_review_count: int
    logs: list[InterviewLogItem]
    evaluation_summary: EvaluationSummaryPayload
    proctor_integrity_score: float | None = None
    proctor_summary: dict[str, Any] | None = None
    proctor_events: list[dict[str, Any]] = Field(default_factory=list)
    terminated_for_malpractice: bool = False
    termination_reason: str | None = None


VoiceSessionMode = Literal["gemini_live", "text_fallback"]
VoiceSessionStage = Literal["intro", "questioning", "complete"]


class VoiceSessionInitPayload(BaseModel):
    session_id: str
    candidate_id: str
    candidate_name: str
    mode: VoiceSessionMode
    session_mode: Literal["official", "practice"] = "official"
    policy_name: str = "Standard Forensic Audit"
    live_model: str | None = None
    stage: VoiceSessionStage = "intro"
    greeting_text: str = ""
    target_skill: str = ""
    target_project: str | None = None
    question_text: str = ""
    difficulty: str = "medium"
    attempt_number: int = 1
    question_index: int = 1
    total_questions: int = 6
    session_duration_seconds: int = 600
    audio_input_mime: str = "audio/pcm;rate=16000"
    audio_output_mime: str = "audio/pcm;rate=24000"


class VoiceQuestionStartedPayload(BaseModel):
    session_id: str
    stage: Literal["questioning"] = "questioning"
    acknowledgment_text: str
    question_index: int
    total_questions: int
    target_skill: str
    target_project: str | None = None
    question_text: str
    difficulty: str
    attempt_number: int = 1
    session_duration_seconds: int


class VoiceTurnResultPayload(BaseModel):
    session_id: str
    session_mode: Literal["official", "practice"] = "official"
    policy_name: str = "Standard Forensic Audit"
    attempt_number: int
    verdict: Literal["VERIFIED", "FOLLOW_UP", "HUMAN_REVIEW", "FLAGGED"]
    follow_up_question: str | None = None
    reasoning: str | None = None
    trap_reveal: TrapRevealPayload | None = None
    updated_authenticity_score: float
    skill_promoted: bool
    is_session_complete: bool
    provider: str
    question_index: int = 1
    total_questions: int = 6
    question_completed: bool = False
    next_question: dict[str, Any] | None = None
    completed_outcomes: list[QuestionOutcomeItem] = Field(default_factory=list)
    evaluation_summary: EvaluationSummaryPayload | None = None


# ---------- Multi-Tenant Job Drives & Applications ----------
ApplicationStatus = Literal["applied", "shortlisted", "rejected", "hired"]


class JobDriveCreateRequest(BaseModel):
    company_name: str | None = Field(default=None, max_length=160)
    title: str = Field(..., min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    required_skills: list[str] = Field(default_factory=list)
    invite_code: str | None = Field(default=None, max_length=32)
    is_active: bool = True

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Drive title cannot be empty.")
        return cleaned

    @field_validator("company_name", "description")
    @classmethod
    def _clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("invite_code")
    @classmethod
    def _clean_invite_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None

    @field_validator("required_skills")
    @classmethod
    def _clean_required_skills(cls, value: list[str]) -> list[str]:
        seen: set[str] = set()
        cleaned_list: list[str] = []
        for item in value:
            if not isinstance(item, str):
                continue
            skill = item.strip()
            if skill and skill.lower() not in seen:
                seen.add(skill.lower())
                cleaned_list.append(skill)
        return cleaned_list


class JobDriveUpdateRequest(BaseModel):
    company_name: str | None = Field(default=None, max_length=160)
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    required_skills: list[str] | None = None
    is_active: bool | None = None

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Drive title cannot be empty.")
        return cleaned

    @field_validator("company_name", "description")
    @classmethod
    def _clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("required_skills")
    @classmethod
    def _clean_required_skills(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        seen: set[str] = set()
        cleaned_list: list[str] = []
        for item in value:
            if not isinstance(item, str):
                continue
            skill = item.strip()
            if skill and skill.lower() not in seen:
                seen.add(skill.lower())
                cleaned_list.append(skill)
        return cleaned_list


class JobDriveResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    recruiter_id: str
    company_name: str
    title: str
    description: str | None = None
    required_skills: list[str] = Field(default_factory=list)
    invite_code: str
    is_active: bool
    is_demo: bool
    created_at: datetime
    applicant_count: int = 0
    shortlisted_count: int = 0
    already_applied: bool | None = None
    application_status: str | None = None
    applied_candidate_id: str | None = None


class JobDriveApplyRequest(BaseModel):
    invite_code: str | None = Field(default=None, max_length=32)
    drive_id: str | None = Field(default=None, max_length=64)
    candidate_id: str | None = Field(default=None, max_length=64)

    @field_validator("invite_code", "drive_id", "candidate_id")
    @classmethod
    def _clean_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class JobApplicationResponse(BaseModel):
    application_id: str
    drive_id: str
    candidate_id: str
    student_user_id: str | None = None
    company_name: str
    title: str
    invite_code: str
    status: ApplicationStatus
    applied_at: datetime
    already_applied: bool = False


class StudentApplicationItem(BaseModel):
    application_id: str
    drive_id: str
    candidate_id: str
    company_name: str
    title: str
    description: str | None = None
    required_skills: list[str] = Field(default_factory=list)
    invite_code: str
    is_active: bool
    status: ApplicationStatus
    applied_at: datetime


class DriveApplicationUpdateRequest(BaseModel):
    status: ApplicationStatus
    recruiter_notes: str | None = Field(default=None, max_length=2000)

    @field_validator("status", mode="before")
    @classmethod
    def _normalize_status(cls, value: Any) -> str:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("recruiter_notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DriveApplicationUpdateResponse(BaseModel):
    application_id: str
    drive_id: str
    candidate_id: str
    status: ApplicationStatus
    recruiter_notes: str | None = None
    applied_at: datetime

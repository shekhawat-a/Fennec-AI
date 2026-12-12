/**
 * 1:1 TypeScript contracts matching backend/app/schemas/models.py
 * and backend/app/routers/* endpoints.
 */

export type DatasetSource = "technical" | "behavioral" | "resume_upload";
export type InterviewType = "technical" | "behavioral";
export type InterviewVerdict =
  | "VERIFIED"
  | "FOLLOW_UP"
  | "HUMAN_REVIEW"
  | "FLAGGED";

export interface HealthResponse {
  status: string;
  service: string;
  db: string;
}

// ---------- Auth & Public Stats ----------

export type UserRole = "student" | "recruiter" | "university";
export type RecruiterDecision = "PENDING" | "SHORTLISTED" | "REJECTED";
export type InterviewSessionMode = "official" | "practice";
export type AuditCoverageStatus =
  | "FULL_AUDIT"
  | "PARTIAL_AUDIT"
  | "NOT_AUDITED";

export interface AuditCoverage {
  official_questions_evaluated: number;
  policy_target_questions: number;
  unverified_skills_remaining: number;
  status: AuditCoverageStatus;
}

export type TrapStrictness = "lenient" | "standard" | "strict";
export type ApplicationStatus = "applied" | "shortlisted" | "rejected" | "hired";

export interface AuditPolicy {
  id: number;
  recruiter_id?: string | null;
  drive_id?: string | null;
  policy_name: string;
  base_question_count: number;
  duration_minutes: number;
  auto_scale_to_claims: boolean;
  allow_practice_mode: boolean;
  trap_strictness?: TrapStrictness;
  updated_by: string | null;
  updated_at: string;
  resolved_questions?: number | null;
  resolved_duration_minutes?: number | null;
  was_auto_scaled?: boolean | null;
  unverified_skill_count?: number | null;
}

export interface AuditPolicyUpdatePayload {
  drive_id?: string | null;
  policy_name?: string | null;
  base_question_count?: number | null;
  duration_minutes?: number | null;
  auto_scale_to_claims?: boolean | null;
  allow_practice_mode?: boolean | null;
  trap_strictness?: TrapStrictness | null;
}

export interface UserPublic {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization: string | null;
  is_demo?: boolean;
  created_at: string;
}

export interface SignupRequest {
  email: string;
  password: string;
  full_name: string;
  role: UserRole;
  organization?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface PublicStatsResponse {
  total_candidates: number;
  total_benchmarks: number;
  verified_skills_count: number;
}

// ---------- Dashboard ----------

export interface VerifiedSkillItem {
  skill_name: string;
  category: string;
  score: number;
  source: string;
  is_verified: boolean;
  proof_url: string | null;
  commit_summary: string | null;
}

export interface PersonalityTraitItem {
  trait_name: string;
  score: number;
}

export interface InterviewLogItem {
  id: number;
  interview_type: string;
  question_text: string;
  is_trap: boolean;
  candidate_answer: string;
  attempt_number: number;
  verdict: string;
  reasoning: string;
  created_at: string;
}

export interface CandidateSuitability {
  candidate_id: string;
  name: string;
  dataset_source: string;
  target_role: string;
  github_username: string | null;
  suitability_score: number;
  authenticity_score: number;
  strengths: string[];
  weaknesses: string[];
  verified_skill_count: number;
  claimed_skill_count: number;
  recruiter_decision?: RecruiterDecision;
  recruiter_notes?: string | null;
  reviewed_at?: string | null;
  needs_human_review?: boolean;
  audit_coverage?: AuditCoverage;
  application_status?: ApplicationStatus | string | null;
  applied_drive_id?: string | null;
  applied_drive_title?: string | null;
  proctor_integrity_score?: number | null;
  proctor_verdict?: ProctorVerdict | string | null;
  terminated_for_malpractice?: boolean;
  proctor_alert_count?: number | null;
}

export interface RecruiterDecisionResponse {
  candidate_id: string;
  recruiter_decision: RecruiterDecision;
  recruiter_notes: string | null;
  reviewed_at: string | null;
  needs_human_review: boolean;
}

export interface CandidateDeleteResponse {
  deleted: boolean;
  candidate_id: string;
}

export interface ExtractedProject {
  title: string;
  description: string;
  tech_stack: string[];
  key_claims: string[];
}

export interface CandidateDetailResponse extends CandidateSuitability {
  resume_summary: string | null;
  claimed_projects: Array<Partial<ExtractedProject> & Record<string, unknown>>;
  skills: VerifiedSkillItem[];
  traits: PersonalityTraitItem[];
  interviews: InterviewLogItem[];
  proctor_integrity_score?: number | null;
  proctor_summary?: ProctorSummary | null;
  proctor_events?: ProctorEventRecord[];
  terminated_for_malpractice?: boolean;
  termination_reason?: string | null;
}

export type SkillGapStatus =
  | "verified_strength"
  | "unverified_claim"
  | "skill_gap";

export interface SkillStatus {
  skill: string;
  category: string;
  score: number;
  status: SkillGapStatus;
  is_verified: boolean;
  market_demand: number;
  in_syllabus: boolean | null;
  benchmark_matched: boolean;
}

export interface SkillGapResponse {
  candidate_id: string;
  target_role: string;
  skills: SkillStatus[];
}

export type GraphNodeGroup = "candidate" | "category" | "skill" | "project";

export interface GraphNode {
  id: string;
  label: string;
  group: GraphNodeGroup;
  val: number;
  color: string;
  category: string | null;
  score: number | null;
  is_verified: boolean | null;
  source: string | null;
  proof_url: string | null;
  commit_summary: string | null;
  description: string | null;
}

export type GraphLinkRelation =
  | "has_category"
  | "has_skill"
  | "used_in_project"
  | "built_project";

export interface GraphLink {
  source: string;
  target: string;
  relation: GraphLinkRelation;
  strength: number;
}

export interface SkillGraphResponse {
  candidate_id: string;
  candidate_name: string;
  target_role: string;
  verified_count: number;
  unverified_count: number;
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface CandidatesFilterParams {
  search?: string;
  skill?: string;
  min_score?: number;
  min_authenticity?: number;
  dataset_source?: DatasetSource;
  drive_id?: string;
  limit?: number;
}

// ---------- Multi-Tenant Job Drives & Applications ----------

export interface JobDrive {
  id: string;
  recruiter_id: string;
  company_name: string;
  title: string;
  description: string | null;
  required_skills: string[];
  invite_code: string;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  applicant_count: number;
  shortlisted_count: number;
  already_applied?: boolean | null;
  application_status?: ApplicationStatus | string | null;
  applied_candidate_id?: string | null;
}

export interface JobDriveCreatePayload {
  company_name?: string | null;
  title: string;
  description?: string | null;
  required_skills?: string[];
  invite_code?: string | null;
  is_active?: boolean;
}

export interface JobDriveUpdatePayload {
  company_name?: string | null;
  title?: string | null;
  description?: string | null;
  required_skills?: string[];
  is_active?: boolean;
}

export interface JobDriveApplyPayload {
  invite_code?: string;
  drive_id?: string | number;
  candidate_id?: string;
}

export interface JobApplication {
  application_id: string;
  drive_id: string;
  candidate_id: string;
  student_user_id?: string | null;
  company_name: string;
  title: string;
  description?: string | null;
  required_skills?: string[];
  invite_code: string;
  is_active?: boolean;
  status: ApplicationStatus;
  applied_at: string;
  already_applied?: boolean;
}

export interface DriveApplicationUpdatePayload {
  status: ApplicationStatus;
  recruiter_notes?: string | null;
}

export interface DriveApplicationUpdateResponse {
  application_id: string;
  drive_id: string;
  candidate_id: string;
  status: ApplicationStatus;
  recruiter_notes: string | null;
  applied_at: string;
}

// ---------- University Curriculum-Gap & Proposal ----------

export type CurriculumGapStatus =
  | "critical_gap"
  | "outdated_topic"
  | "aligned";

export interface CurriculumGapItem {
  skill_name: string;
  category: string;
  target_role: string;
  market_demand: number;
  in_syllabus: boolean;
  syllabus_topic: string | null;
  avg_student_score: number;
  avg_verified_score: number;
  total_student_count: number;
  verified_student_count: number;
  gap_score: number;
  gap_status: CurriculumGapStatus;
}

export interface CurriculumGapSummary {
  total_candidates: number;
  total_benchmarks: number;
  critical_gaps_count: number;
  outdated_topics_count: number;
  aligned_count: number;
  avg_verified_readiness: number;
}

export interface UniversityCurriculumGapResponse {
  summary: CurriculumGapSummary;
  items: CurriculumGapItem[];
  unbenchmarked_student_skills: string[];
}

export interface CurriculumGapFilterParams {
  target_role?: string;
  category?: string;
}

export interface ProposalExportRequest {
  department_name?: string;
  target_role?: string | null;
  academic_term?: string;
}

export interface ProposalExportResponse {
  department_name: string;
  academic_term: string;
  generated_at: string;
  provider: "gemini" | "groq" | "deterministic_fallback";
  summary: CurriculumGapSummary;
  proposal_markdown: string;
}

// ---------- Ingestion ----------

export interface ExtractedSkill {
  skill_name: string;
  category: string;
  score: number;
}

export interface ResumeUploadResponse {
  candidate_id: string;
  name: string;
  target_role: string;
  github_username: string | null;
  resume_summary: string;
  suitability_score: number;
  authenticity_score: number;
  extracted_skills_count: number;
  extracted_projects_count: number;
  skills: VerifiedSkillItem[];
  claimed_projects: ExtractedProject[];
  parser_provider: "gemini" | "groq" | "heuristic_fallback";
}

export interface GitHubVerifyRequest {
  github_username?: string | null;
  max_repos?: number;
}

export interface GitHubSkillEvidence {
  skill_name: string;
  category: string;
  score: number;
  status: "verified_claim" | "newly_discovered";
  proof_url: string;
  commit_summary: string;
  evidence_count: number;
}

export interface GitHubVerifyResponse {
  candidate_id: string;
  github_username: string;
  repos_analyzed: number;
  commits_analyzed: number;
  verified_claims_count: number;
  newly_discovered_count: number;
  unverified_remaining_count: number;
  updated_suitability_score: number;
  evidences: GitHubSkillEvidence[];
}

export interface SyllabusSkillUpdate {
  skill_name: string;
  category: string;
  syllabus_topic: string | null;
  status: "matched_updated" | "newly_added";
}

export interface SyllabusUploadResponse {
  department_name: string;
  target_role: string;
  extracted_topics_count: number;
  benchmarks_updated_count: number;
  benchmarks_created_count: number;
  parser_provider: "gemini" | "groq" | "heuristic_fallback";
  skills: SyllabusSkillUpdate[];
}

export interface SyllabusUploadOptions {
  department_name?: string;
  target_role?: string;
  reset_missing_in_syllabus?: boolean;
}

export interface JobSkillDemandInput {
  skill_name: string;
  category?: string;
  market_demand: number;
  target_role?: string | null;
}

export interface JobDemandIngestRequest {
  target_role?: string;
  job_descriptions?: string[];
  skill_demands?: JobSkillDemandInput[];
}

export interface JobDemandUpdate {
  skill_name: string;
  category: string;
  target_role: string;
  market_demand: number;
  in_syllabus: boolean;
  status: "updated" | "created";
}

export interface JobDemandIngestResponse {
  target_role: string;
  job_descriptions_processed: number;
  benchmarks_updated_count: number;
  benchmarks_created_count: number;
  parser_provider:
    | "gemini"
    | "groq"
    | "heuristic_fallback"
    | "direct_input";
  items: JobDemandUpdate[];
}

// ---------- Interviews & Voice WebSocket ----------

export interface InterviewStartRequest {
  candidate_id: string;
  interview_type?: InterviewType;
  force_trap?: boolean | null;
  preferred_skill?: string | null;
}

export interface InterviewStartResponse {
  session_id: string;
  candidate_id: string;
  candidate_name: string;
  interview_type: string;
  target_skill: string;
  target_project: string | null;
  question_text: string;
  difficulty: string;
  attempt_number: number;
  provider: string;
}

export interface InterviewAnswerRequest {
  session_id: string;
  candidate_answer: string;
}

export interface TrapRevealPayload {
  was_trap: boolean;
  trap_concept: string | null;
  trap_reveal_summary: string;
  target_skill: string;
}

export interface InterviewAnswerResponse {
  session_id: string;
  candidate_id: string;
  attempt_number: number;
  verdict: InterviewVerdict;
  follow_up_question: string | null;
  reasoning: string | null;
  trap_reveal: TrapRevealPayload | null;
  updated_authenticity_score: number;
  skill_promoted: boolean;
  is_session_complete: boolean;
  provider: string;
}

export interface QuestionOutcomeItem {
  question_index: number;
  target_skill: string;
  target_project: string | null;
  question_text: string;
  was_trap: boolean;
  trap_concept: string | null;
  final_verdict: "VERIFIED" | "HUMAN_REVIEW" | "FLAGGED";
  attempts_used: number;
  skill_promoted: boolean;
  reasoning: string;
  trap_reveal_summary: string;
}

export interface EvaluationSummaryPayload {
  total_questions_evaluated: number;
  true_premise_total: number;
  true_premise_correct: number;
  true_premise_wrong: number;
  false_premise_trap_total: number;
  traps_caught_honestly: number;
  traps_failed_or_doubled_down: number;
  human_review_count: number;
  skills_verified_in_interview: string[];
  authenticity_score: number;
  suitability_score: number;
  verified_skills_count: number;
  total_skills_count: number;
  score_reasoning: string;
  audit_coverage?: AuditCoverage;
}

export interface InterviewHistoryResponse {
  candidate_id: string;
  candidate_name: string;
  authenticity_score: number;
  total_logs: number;
  verified_count: number;
  flagged_count: number;
  human_review_count: number;
  logs: InterviewLogItem[];
  evaluation_summary: EvaluationSummaryPayload;
  proctor_integrity_score?: number | null;
  proctor_summary?: ProctorSummary | null;
  proctor_events?: ProctorEventRecord[];
  terminated_for_malpractice?: boolean;
  termination_reason?: string | null;
}

export type VoiceSessionMode = "gemini_live" | "text_fallback";
export type VoiceSessionStage = "intro" | "questioning" | "complete";

export interface VoiceSessionInitPayload {
  session_id: string;
  candidate_id: string;
  candidate_name: string;
  mode: VoiceSessionMode;
  session_mode?: InterviewSessionMode;
  policy_name?: string;
  live_model: string | null;
  stage: VoiceSessionStage;
  greeting_text: string;
  target_skill: string;
  target_project: string | null;
  question_text: string;
  difficulty: string;
  attempt_number: number;
  question_index: number;
  total_questions: number;
  session_duration_seconds: number;
  audio_input_mime: string;
  audio_output_mime: string;
}

export interface VoiceQuestionStartedPayload {
  session_id: string;
  stage: "questioning";
  acknowledgment_text: string;
  question_index: number;
  total_questions: number;
  target_skill: string;
  target_project: string | null;
  question_text: string;
  difficulty: string;
  attempt_number: number;
  session_duration_seconds: number;
}

export interface NextQuestionPayload {
  question_index: number;
  total_questions: number;
  target_skill: string;
  target_project: string | null;
  question_text: string;
  difficulty: string;
}

export interface VoiceTurnResultPayload {
  session_id: string;
  session_mode?: InterviewSessionMode;
  policy_name?: string;
  attempt_number: number;
  verdict: InterviewVerdict;
  follow_up_question: string | null;
  reasoning: string | null;
  trap_reveal: TrapRevealPayload | null;
  updated_authenticity_score: number;
  skill_promoted: boolean;
  is_session_complete: boolean;
  provider: string;
  question_index: number;
  total_questions: number;
  question_completed: boolean;
  next_question: NextQuestionPayload | null;
  completed_outcomes: QuestionOutcomeItem[];
  evaluation_summary: EvaluationSummaryPayload | null;
}

export interface InterviewWsOptions {
  interview_type?: InterviewType;
  enable_live_audio?: boolean;
  force_trap?: boolean;
  preferred_skill?: string;
  total_questions?: number;
  duration_minutes?: number;
  session_mode?: InterviewSessionMode;
  drive_id?: string;
}

export type VoiceWsServerEvent =
  | { type: "session_init"; payload: VoiceSessionInitPayload }
  | { type: "question_started"; payload: VoiceQuestionStartedPayload }
  | { type: "mode_degraded"; mode: "text_fallback"; reason: string }
  | { type: "voice_transcribed"; text: string; provider: string }
  | {
      type: "tts_audio";
      audio_b64: string;
      mime_type: string;
      text: string;
      provider?: string;
    }
  | {
      type: "audio_chunk";
      audio_b64?: string;
      data?: string;
      mime_type?: string;
    }
  | { type: "input_transcript"; text: string }
  | { type: "output_transcript"; text: string }
  | { type: "turn_complete" }
  | { type: "turn_result"; payload: VoiceTurnResultPayload }
  | { type: "session_complete"; payload: VoiceTurnResultPayload }
  | ({ type: "proctor_warning" } & ProctorWarningPayload)
  | ({ type: "session_terminated" } & SessionTerminatedPayload)
  | { type: "proctor_ack"; accepted: boolean; grace_ignored?: boolean }
  | { type: "pong" }
  | { type: "error"; code: number; message: string };

export type ProctorSeverity = "low" | "medium" | "high";

export type ProctorVerdict =
  | "CLEAN"
  | "REVIEW_RECOMMENDED"
  | "HIGH_RISK"
  | "TERMINATED_MALPRACTICE";

export type ProctorEventCode =
  | "PROHIBITED_DEVICE"
  | "MULTIPLE_FACES"
  | "CAMERA_BLOCKED"
  | "TAB_SWITCHED"
  | "WINDOW_BLUR"
  | "FACE_ABSENT"
  | "GAZE_DEVIATION"
  | "PROCTOR_UNAVAILABLE";

export interface ProctorEventPayload {
  code: ProctorEventCode;
  duration_ms?: number;
  detail?: string;
  device_label?: string | null;
  confidence?: number | null;
}

export interface ProctorWarningPayload {
  code: ProctorEventCode;
  strike: number;
  max_strikes: number;
  grace_seconds: number;
  device_label?: string | null;
  message: string;
}

export interface SessionTerminatedPayload {
  code: ProctorEventCode;
  strike: number;
  max_strikes: number;
  terminated_for_malpractice: boolean;
  reported_to_recruiter: boolean;
  device_label?: string | null;
  reason: string;
  message: string;
}

export interface ProctorEventRecord {
  code: ProctorEventCode;
  severity: ProctorSeverity;
  timestamp_sec: number;
  duration_ms: number;
  question_index: number | null;
  detail: string;
  device_label: string | null;
  confidence: number | null;
  strike_number: number | null;
}

export interface ProctorSummary {
  integrity_score: number;
  verdict: ProctorVerdict;
  total_events: number;
  high_severity_count: number;
  total_strikes: number;
  max_total_strikes: number;
  device_strikes: number;
  terminated_for_malpractice: boolean;
  termination_reason: string | null;
  counts_by_code: Record<string, number>;
}

export type VoiceWsClientEvent =
  | { type: "ping" }
  | { type: "time_up" }
  | { type: "intro_reply"; text?: string }
  | { type: "replay_audio"; text?: string }
  | {
      type: "voice_answer";
      audio_b64: string;
      mime_type: string;
      time_expired?: boolean;
    }
  | { type: "audio_chunk"; audio_b64: string }
  | { type: "text_answer"; text: string; time_expired?: boolean }
  | { type: "end_turn"; text?: string; time_expired?: boolean }
  | ({ type: "proctor_event" } & ProctorEventPayload)
  | { type: "finish_session" }
  | { type: "end_session" };

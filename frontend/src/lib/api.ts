import type {
  AuditPolicy,
  AuditPolicyUpdatePayload,
  AuthTokenResponse,
  CandidateDeleteResponse,
  CandidateDetailResponse,
  CandidateSuitability,
  CandidatesFilterParams,
  CurriculumGapFilterParams,
  DriveApplicationUpdatePayload,
  DriveApplicationUpdateResponse,
  GitHubVerifyRequest,
  GitHubVerifyResponse,
  HealthResponse,
  InterviewAnswerRequest,
  InterviewAnswerResponse,
  InterviewHistoryResponse,
  InterviewSessionMode,
  InterviewStartRequest,
  InterviewStartResponse,
  InterviewWsOptions,
  JobApplication,
  JobDemandIngestRequest,
  JobDemandIngestResponse,
  JobDrive,
  JobDriveApplyPayload,
  JobDriveCreatePayload,
  JobDriveUpdatePayload,
  LoginRequest,
  ProposalExportRequest,
  ProposalExportResponse,
  PublicStatsResponse,
  RecruiterDecision,
  RecruiterDecisionResponse,
  ResumeUploadResponse,
  SignupRequest,
  SkillGapResponse,
  SkillGraphResponse,
  SyllabusUploadOptions,
  SyllabusUploadResponse,
  UniversityCurriculumGapResponse,
  UserPublic,
} from "@/types/skillproof";

const DEFAULT_API_URL =
  process.env.NODE_ENV === "development" ? "http://localhost:8000" : "";
export const AUTH_TOKEN_STORAGE_KEY = "skillproof_access_token";
export const UNAUTHORIZED_EVENT = "skillproof:unauthorized";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return token && token.trim() ? token : null;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage write failures in restricted browsing modes
  }
}

export function clearAuthToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage removal failures
  }
}

export function getApiBaseUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  return (configuredUrl || DEFAULT_API_URL).replace(/\/+$/, "");
}

export function getWsBaseUrl(): string {
  const configuredWsUrl = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (configuredWsUrl) {
    return configuredWsUrl.replace(/\/+$/, "");
  }
  const apiUrl = getApiBaseUrl();
  if (apiUrl.startsWith("https://")) {
    return apiUrl.replace(/^https:\/\//, "wss://");
  }
  if (apiUrl.startsWith("http://")) {
    return apiUrl.replace(/^http:\/\//, "ws://");
  }
  if (typeof window !== "undefined") {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}`;
  }
  return "";
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

interface FastApiValidationItem {
  loc?: Array<string | number>;
  msg?: string;
}

function extractErrorDetail(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const record = payload as Record<string, unknown>;
  const detail = record.detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const val = item as FastApiValidationItem;
          const loc = Array.isArray(val.loc) ? val.loc.join(".") : "";
          return val.msg ? (loc ? `${loc}: ${val.msg}` : val.msg) : null;
        }
        return null;
      })
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message.trim();
  }
  return fallback;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const { timeoutMs = 30000, headers, ...rest } = init ?? {};
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const isFormData =
    typeof FormData !== "undefined" && rest.body instanceof FormData;

  const mergedHeaders = new Headers(headers);
  const authToken = getAuthToken();
  if (authToken && !mergedHeaders.has("Authorization")) {
    mergedHeaders.set("Authorization", `Bearer ${authToken}`);
  }
  if (!isFormData && rest.body !== undefined && !mergedHeaders.has("Content-Type")) {
    mergedHeaders.set("Content-Type", "application/json");
  }

  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...rest,
      headers: mergedHeaders,
      signal: rest.signal ?? controller.signal,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const parsedBody: unknown = isJson
      ? await response.json().catch(() => null)
      : await response.text().catch(() => null);

    if (!response.ok) {
      if (
        response.status === 401 &&
        typeof window !== "undefined" &&
        !path.startsWith("/api/auth/login") &&
        !path.startsWith("/api/auth/signup")
      ) {
        window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      }
      const fallback =
        typeof parsedBody === "string" && parsedBody.trim()
          ? parsedBody.trim()
          : `Request failed with HTTP ${response.status}`;
      throw new ApiError(
        response.status,
        extractErrorDetail(parsedBody, fallback)
      );
    }

    return parsedBody as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(408, "Request timed out while contacting Fennec AI API.");
    }
    throw new ApiError(
      0,
      err instanceof Error
        ? err.message
        : "Network error while contacting Fennec AI API."
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildQuery(
  params?: Record<string, string | number | boolean | undefined | null>
): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

// ---------- Health & Auth ----------

export function checkHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health", {
    method: "GET",
    cache: "no-store",
    timeoutMs: 6000,
    signal,
  });
}

export function signup(payload: SignupRequest): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(payload: LoginRequest): Promise<AuthTokenResponse> {
  return requestJson<AuthTokenResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getMe(signal?: AbortSignal): Promise<UserPublic> {
  return requestJson<UserPublic>("/api/auth/me", {
    method: "GET",
    cache: "no-store",
    signal,
  });
}

export function getPublicStats(
  signal?: AbortSignal
): Promise<PublicStatsResponse> {
  return requestJson<PublicStatsResponse>("/api/dashboard/public-stats", {
    method: "GET",
    cache: "no-store",
    signal,
  });
}

// ---------- Dashboard ----------

export function getCandidates(
  filters?: CandidatesFilterParams,
  signal?: AbortSignal
): Promise<CandidateSuitability[]> {
  const query = buildQuery(
    filters
      ? {
          search: filters.search,
          skill: filters.skill,
          min_score: filters.min_score,
          min_authenticity: filters.min_authenticity,
          dataset_source: filters.dataset_source,
          drive_id: filters.drive_id,
          limit: filters.limit,
        }
      : undefined
  );
  return requestJson<CandidateSuitability[]>(
    `/api/dashboard/candidates${query}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function listCandidates(
  limit: number = 100,
  driveId?: string | null,
  signal?: AbortSignal
): Promise<CandidateSuitability[]> {
  return getCandidates(
    {
      limit,
      drive_id: driveId && driveId.trim() ? driveId.trim() : undefined,
    },
    signal
  );
}

export function getCandidateDetail(
  candidateId: string,
  signal?: AbortSignal,
  driveId?: string | null
): Promise<CandidateDetailResponse> {
  const query = buildQuery(
    driveId && driveId.trim() ? { drive_id: driveId.trim() } : undefined
  );
  return requestJson<CandidateDetailResponse>(
    `/api/dashboard/candidate/${encodeURIComponent(candidateId)}${query}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function getSkillGap(
  candidateId: string,
  signal?: AbortSignal
): Promise<SkillGapResponse> {
  return requestJson<SkillGapResponse>(
    `/api/dashboard/gap/${encodeURIComponent(candidateId)}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function getSkillGraph(
  candidateId: string,
  signal?: AbortSignal
): Promise<SkillGraphResponse> {
  return requestJson<SkillGraphResponse>(
    `/api/dashboard/graph/${encodeURIComponent(candidateId)}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function updateCandidateDecision(
  candidateId: string,
  decision: RecruiterDecision,
  notes?: string | null
): Promise<RecruiterDecisionResponse> {
  const payload: { decision: RecruiterDecision; notes?: string | null } = {
    decision,
  };
  if (notes !== undefined) {
    payload.notes = notes;
  }
  return requestJson<RecruiterDecisionResponse>(
    `/api/recruiter/candidates/${encodeURIComponent(candidateId)}/decision`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteCandidateRecord(
  candidateId: string
): Promise<CandidateDeleteResponse> {
  return requestJson<CandidateDeleteResponse>(
    `/api/recruiter/candidates/${encodeURIComponent(candidateId)}`,
    { method: "DELETE" }
  );
}

export function getCurriculumGap(
  filters?: CurriculumGapFilterParams,
  signal?: AbortSignal
): Promise<UniversityCurriculumGapResponse> {
  const query = buildQuery(
    filters
      ? {
          target_role: filters.target_role,
          category: filters.category,
        }
      : undefined
  );
  return requestJson<UniversityCurriculumGapResponse>(
    `/api/dashboard/university/curriculum-gap${query}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function exportCurriculumProposal(
  payload?: ProposalExportRequest
): Promise<ProposalExportResponse> {
  return requestJson<ProposalExportResponse>(
    "/api/dashboard/university/export-proposal",
    {
      method: "POST",
      body: payload ? JSON.stringify(payload) : undefined,
      timeoutMs: 45000,
    }
  );
}

// ---------- Ingestion ----------

export function uploadResume(
  file: File,
  githubUsernameOverride?: string
): Promise<ResumeUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (githubUsernameOverride && githubUsernameOverride.trim()) {
    formData.append(
      "github_username_override",
      githubUsernameOverride.trim()
    );
  }
  return requestJson<ResumeUploadResponse>("/api/ingest/resume", {
    method: "POST",
    body: formData,
    timeoutMs: 60000,
  });
}

export function verifyGitHub(
  candidateId: string,
  payload?: GitHubVerifyRequest
): Promise<GitHubVerifyResponse> {
  return requestJson<GitHubVerifyResponse>(
    `/api/ingest/github/${encodeURIComponent(candidateId)}`,
    {
      method: "POST",
      body: payload ? JSON.stringify(payload) : undefined,
      timeoutMs: 60000,
    }
  );
}

export function uploadSyllabus(
  file: File,
  options?: SyllabusUploadOptions
): Promise<SyllabusUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (options?.department_name) {
    formData.append("department_name", options.department_name);
  }
  if (options?.target_role) {
    formData.append("target_role", options.target_role);
  }
  if (options?.reset_missing_in_syllabus !== undefined) {
    formData.append(
      "reset_missing_in_syllabus",
      String(options.reset_missing_in_syllabus)
    );
  }
  return requestJson<SyllabusUploadResponse>("/api/ingest/syllabus", {
    method: "POST",
    body: formData,
    timeoutMs: 60000,
  });
}

export function ingestJobDemand(
  payload: JobDemandIngestRequest
): Promise<JobDemandIngestResponse> {
  return requestJson<JobDemandIngestResponse>("/api/ingest/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 45000,
  });
}

// ---------- Interviews ----------

export function startInterview(
  payload: InterviewStartRequest
): Promise<InterviewStartResponse> {
  return requestJson<InterviewStartResponse>("/api/interview/start", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 30000,
  });
}

export function submitInterviewAnswer(
  payload: InterviewAnswerRequest
): Promise<InterviewAnswerResponse> {
  return requestJson<InterviewAnswerResponse>("/api/interview/answer", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 30000,
  });
}

export function getInterviewHistory(
  candidateId: string,
  signal?: AbortSignal
): Promise<InterviewHistoryResponse> {
  return requestJson<InterviewHistoryResponse>(
    `/api/interview/history/${encodeURIComponent(candidateId)}`,
    { method: "GET", cache: "no-store", signal }
  );
}

export function getAuditPolicy(
  candidateId?: string | null,
  driveIdOrSignal?: string | AbortSignal | null,
  signalArg?: AbortSignal
): Promise<AuditPolicy> {
  let driveId: string | undefined;
  let signal: AbortSignal | undefined = signalArg;
  if (typeof driveIdOrSignal === "string") {
    driveId = driveIdOrSignal.trim() || undefined;
  } else if (driveIdOrSignal instanceof AbortSignal) {
    signal = driveIdOrSignal;
  }

  const query = buildQuery({
    candidate_id: candidateId && candidateId.trim() ? candidateId.trim() : undefined,
    drive_id: driveId,
  });
  return requestJson<AuditPolicy>(`/api/interview/policy${query}`, {
    method: "GET",
    cache: "no-store",
    signal,
  });
}

export function updateAuditPolicy(
  payload: AuditPolicyUpdatePayload
): Promise<AuditPolicy> {
  return requestJson<AuditPolicy>("/api/recruiter/audit-policy", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

// ---------- Multi-Tenant Job Drives & Applications ----------

export function listDrives(signal?: AbortSignal): Promise<JobDrive[]> {
  return requestJson<JobDrive[]>("/api/drives", {
    method: "GET",
    cache: "no-store",
    signal,
  });
}

export function createDrive(payload: JobDriveCreatePayload): Promise<JobDrive> {
  return requestJson<JobDrive>("/api/drives", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateDrive(
  driveId: string,
  payload: JobDriveUpdatePayload
): Promise<JobDrive> {
  return requestJson<JobDrive>(`/api/drives/${encodeURIComponent(driveId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function applyToDrive(
  payload: JobDriveApplyPayload
): Promise<JobApplication> {
  return requestJson<JobApplication>("/api/drives/apply", {
    method: "POST",
    body: JSON.stringify({
      invite_code: payload.invite_code,
      drive_id:
        payload.drive_id !== undefined ? String(payload.drive_id) : undefined,
      candidate_id: payload.candidate_id,
    }),
  });
}

export function listMyApplications(
  signal?: AbortSignal
): Promise<JobApplication[]> {
  return requestJson<JobApplication[]>("/api/drives/my-applications", {
    method: "GET",
    cache: "no-store",
    signal,
  });
}

export function updateDriveApplication(
  driveId: string,
  candidateId: string,
  payload: DriveApplicationUpdatePayload
): Promise<DriveApplicationUpdateResponse> {
  return requestJson<DriveApplicationUpdateResponse>(
    `/api/drives/${encodeURIComponent(driveId)}/applications/${encodeURIComponent(
      candidateId
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function getInterviewWsUrl(
  candidateId: string,
  options?: InterviewWsOptions,
  sessionMode: InterviewSessionMode = "official"
): string {
  const token = getAuthToken();
  const resolvedSessionMode = options?.session_mode ?? sessionMode ?? "official";
  const urlDriveId =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("drive_id")?.trim() ||
        undefined
      : undefined;
  const resolvedDriveId =
    resolvedSessionMode === "official"
      ? options?.drive_id?.trim() || urlDriveId
      : options?.drive_id?.trim() || undefined;
  const query = buildQuery({
    interview_type: options?.interview_type,
    enable_live_audio: options?.enable_live_audio,
    force_trap: options?.force_trap,
    preferred_skill: options?.preferred_skill,
    total_questions: options?.total_questions,
    duration_minutes: options?.duration_minutes,
    session_mode: resolvedSessionMode,
    drive_id: resolvedDriveId,
    token: token ?? undefined,
  });
  return `${getWsBaseUrl()}/api/interview/ws/${encodeURIComponent(
    candidateId
  )}${query}`;
}

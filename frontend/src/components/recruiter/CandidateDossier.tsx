"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteCandidateRecord,
  getCandidateDetail,
  getInterviewHistory,
  getSkillGap,
  getSkillGraph,
  updateCandidateDecision,
  updateDriveApplication,
} from "@/lib/api";
import type {
  ApplicationStatus,
  CandidateDetailResponse,
  InterviewHistoryResponse,
  ProctorEventRecord,
  ProctorSummary,
  RecruiterDecision,
  SkillGapResponse,
  SkillGapStatus,
  SkillGraphResponse,
  SkillStatus,
  VerifiedSkillItem,
} from "@/types/skillproof";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";
import { AuditCoverageBadge } from "@/components/recruiter/AuditCoverageBadge";
import { EvaluationSummaryCard } from "@/components/recruiter/EvaluationSummaryCard";
import { InterrogationReplay } from "@/components/recruiter/InterrogationReplay";
import { SkillGraphStage } from "@/components/student/SkillGraphStage";

interface CandidateDossierProps {
  candidateId?: string;
}

interface LoadedDossier {
  candidateId: string;
  detail: CandidateDetailResponse;
  gap: SkillGapResponse;
  graph: SkillGraphResponse;
  history: InterviewHistoryResponse;
}

interface DossierError {
  candidateId: string;
  message: string;
}

type DossierTab = "graph" | "replay" | "proof";
type SkillFilter = "all" | "verified" | "unverified";

interface MergedSkillRow {
  skillName: string;
  category: string;
  score: number;
  status: SkillGapStatus;
  isVerified: boolean;
  source: string;
  marketDemand: number;
  proofUrl: string | null;
  commitSummary: string | null;
  benchmarkMatched: boolean;
}

function mergeSkillsWithGap(
  detailSkills: VerifiedSkillItem[],
  gapSkills: SkillStatus[]
): MergedSkillRow[] {
  const detailByLower = new Map<string, VerifiedSkillItem>();
  for (const s of detailSkills) {
    detailByLower.set(s.skill_name.trim().toLowerCase(), s);
  }

  const merged: MergedSkillRow[] = [];
  const seen = new Set<string>();

  for (const gapItem of gapSkills) {
    const key = gapItem.skill.trim().toLowerCase();
    seen.add(key);
    const detailItem = detailByLower.get(key);
    merged.push({
      skillName: detailItem?.skill_name ?? gapItem.skill,
      category: detailItem?.category ?? gapItem.category,
      score: detailItem?.score ?? gapItem.score,
      status: gapItem.status,
      isVerified: detailItem?.is_verified ?? gapItem.is_verified,
      source: detailItem?.source ?? "resume_claim",
      marketDemand: gapItem.market_demand,
      proofUrl: detailItem?.proof_url ?? null,
      commitSummary: detailItem?.commit_summary ?? null,
      benchmarkMatched: gapItem.benchmark_matched,
    });
  }

  for (const detailItem of detailSkills) {
    const key = detailItem.skill_name.trim().toLowerCase();
    if (seen.has(key)) continue;
    const status: SkillGapStatus = !detailItem.is_verified
      ? "unverified_claim"
      : detailItem.score >= 3.5
      ? "verified_strength"
      : "skill_gap";
    merged.push({
      skillName: detailItem.skill_name,
      category: detailItem.category,
      score: detailItem.score,
      status,
      isVerified: detailItem.is_verified,
      source: detailItem.source,
      marketDemand: 50,
      proofUrl: detailItem.proof_url,
      commitSummary: detailItem.commit_summary,
      benchmarkMatched: false,
    });
  }

  return merged;
}

function getStatusStamp(row: MergedSkillRow): {
  label: string;
  className: string;
} {
  if (row.isVerified || row.status === "verified_strength") {
    return {
      label: row.status === "skill_gap" ? "VERIFIED · LOW SCORE" : "VERIFIED",
      className:
        row.status === "skill_gap"
          ? "border-claim/40 bg-claim/10 text-claim"
          : "border-verified/40 bg-verified/10 text-verified",
    };
  }
  if (row.status === "skill_gap") {
    return {
      label: "SKILL GAP",
      className: "border-flag/40 bg-flag/10 text-flag",
    };
  }
  return {
    label: "UNVERIFIED CLAIM",
    className: "border-claim/40 bg-claim/10 text-claim",
  };
}

function mapDecisionToApplicationStatus(
  decision: RecruiterDecision
): ApplicationStatus {
  if (decision === "SHORTLISTED") return "shortlisted";
  if (decision === "REJECTED") return "rejected";
  return "applied";
}

const PROCTOR_COUNTER_DEFS = [
  { code: "PROHIBITED_DEVICE", label: "Phone / Device" },
  { code: "TAB_SWITCHED", label: "Tab Switch" },
  { code: "MULTIPLE_FACES", label: "Multiple Faces" },
  { code: "FACE_ABSENT", label: "Face Absent" },
  { code: "GAZE_DEVIATION", label: "Gaze Away" },
  { code: "CAMERA_BLOCKED", label: "Camera Blocked" },
  { code: "WINDOW_BLUR", label: "Window Blur" },
] as const;

const PROCTOR_EVENT_LABELS: Record<string, string> = {
  PROHIBITED_DEVICE: "Phone / Smart Device Detected",
  TAB_SWITCHED: "Tab Switched",
  MULTIPLE_FACES: "Multiple Faces Detected",
  FACE_ABSENT: "Face Absent from Frame",
  GAZE_DEVIATION: "Sustained Gaze Deviation",
  CAMERA_BLOCKED: "Camera Feed Blocked",
  WINDOW_BLUR: "Window Focus Lost",
  PROCTOR_UNAVAILABLE: "Browser Proctor Unavailable",
};

function formatTimestampMmSs(timestampSec: number): string {
  const clamped = Math.max(
    0,
    Math.floor(Number.isFinite(timestampSec) ? timestampSec : 0)
  );
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getProctorVerdictMeta(
  verdict: string | null | undefined,
  terminated: boolean
): { label: string; badgeClass: string; scoreClass: string } {
  if (terminated || verdict === "TERMINATED_MALPRACTICE") {
    return {
      label: "TERMINATED",
      badgeClass: "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]",
      scoreClass: "text-[#DC2626]",
    };
  }
  if (verdict === "HIGH_RISK") {
    return {
      label: "HIGH RISK",
      badgeClass: "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]",
      scoreClass: "text-[#DC2626]",
    };
  }
  if (verdict === "REVIEW_RECOMMENDED") {
    return {
      label: "REVIEW RECOMMENDED",
      badgeClass: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
      scoreClass: "text-[#D97706]",
    };
  }
  if (verdict === "CLEAN") {
    return {
      label: "CLEAN",
      badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
      scoreClass: "text-[#059669]",
    };
  }
  return {
    label: "PENDING",
    badgeClass: "border-[#E8E2F4] bg-[#F9F7FD] text-muted",
    scoreClass: "text-primary",
  };
}

function getSeverityBadgeClass(severity: string): string {
  switch (severity.toLowerCase()) {
    case "high":
      return "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]";
    case "medium":
      return "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]";
    default:
      return "border-[#E8E2F4] bg-[#F9F7FD] text-secondary";
  }
}

function ProctorIntegrityAuditPanel({
  detail,
  history,
}: {
  detail: CandidateDetailResponse;
  history: InterviewHistoryResponse;
}) {
  const detailHasProctor =
    detail.proctor_summary != null ||
    detail.proctor_integrity_score != null ||
    Boolean(detail.terminated_for_malpractice) ||
    (detail.proctor_events?.length ?? 0) > 0;

  const summary: ProctorSummary | null = detailHasProctor
    ? detail.proctor_summary ?? null
    : history.proctor_summary ?? null;

  const events = React.useMemo(() => {
    const sourceEvents: ProctorEventRecord[] = detailHasProctor
      ? detail.proctor_events ?? []
      : history.proctor_events ?? [];
    return [...sourceEvents].sort(
      (a, b) => (a.timestamp_sec ?? 0) - (b.timestamp_sec ?? 0)
    );
  }, [detailHasProctor, detail.proctor_events, history.proctor_events]);

  const terminated = Boolean(
    detailHasProctor
      ? detail.terminated_for_malpractice ??
          summary?.terminated_for_malpractice
      : history.terminated_for_malpractice ??
          summary?.terminated_for_malpractice
  );

  const terminationReason = detailHasProctor
    ? detail.termination_reason ?? summary?.termination_reason ?? null
    : history.termination_reason ?? summary?.termination_reason ?? null;

  const rawScore = detailHasProctor
    ? detail.proctor_integrity_score ?? summary?.integrity_score ?? null
    : history.proctor_integrity_score ?? summary?.integrity_score ?? null;

  const hasOfficialProctorSession =
    summary != null ||
    typeof rawScore === "number" ||
    terminated ||
    events.length > 0;

  const formattedScore =
    typeof rawScore === "number" && Number.isFinite(rawScore)
      ? Math.round(rawScore)
      : null;

  const verdictMeta = getProctorVerdictMeta(
    summary?.verdict ?? detail.proctor_verdict ?? null,
    terminated
  );

  const countsByCode = summary?.counts_by_code ?? {};
  const nonZeroCounters = PROCTOR_COUNTER_DEFS.filter(
    (def) => (countsByCode[def.code] ?? 0) > 0
  );

  const totalStrikes = summary?.total_strikes ?? 0;
  const maxTotalStrikes = summary?.max_total_strikes ?? 3;
  const deviceStrikes = summary?.device_strikes ?? 0;

  return (
    <section
      aria-label="AI Proctoring and Integrity Audit"
      className="saas-card space-y-5 p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DED6F0] pb-4">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
            RECRUITER INTEGRITY TELEMETRY
          </span>
          <h2 className="mt-1 font-display text-xl font-extrabold text-primary">
            AI Proctoring &amp; Integrity Audit
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider ${verdictMeta.badgeClass}`}
        >
          {terminated || verdictMeta.label === "HIGH RISK" ? (
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={2.2} />
          ) : verdictMeta.label === "REVIEW RECOMMENDED" ? (
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
          )}
          <span>{verdictMeta.label}</span>
        </span>
      </div>

      {/* Malpractice Termination Banner */}
      {terminated ? (
        <div
          role="alert"
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-[#991B1B]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#DC2626]" strokeWidth={2.2} />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#DC2626]">
                SESSION TERMINATED FOR MALPRACTICE
              </span>
            </div>
            <span className="rounded-full border border-[#FECACA] bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#991B1B] tabular-nums">
              {totalStrikes}/{maxTotalStrikes} strikes
              {deviceStrikes > 0
                ? ` · ${deviceStrikes} device ${
                    deviceStrikes === 1 ? "detection" : "detections"
                  }`
                : ""}
            </span>
          </div>
          {terminationReason ? (
            <p className="mt-2 text-xs font-semibold leading-relaxed text-[#7F1D1D]">
              {terminationReason}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Top Integrity Summary Row */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-4 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-4">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Proctoring Integrity Score
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className={`font-mono text-3xl font-extrabold tabular-nums ${
                formattedScore !== null ? verdictMeta.scoreClass : "text-muted"
              }`}
            >
              {formattedScore !== null ? `${formattedScore}%` : "—"}
            </span>
            {hasOfficialProctorSession ? (
              <span className="font-mono text-[11px] text-secondary tabular-nums">
                {totalStrikes}/{maxTotalStrikes} strikes
              </span>
            ) : (
              <span className="font-mono text-[11px] text-muted">
                Pending Official Audit
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-8">
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Anomaly Breakdown
          </div>
          {!hasOfficialProctorSession ? (
            <p className="font-mono text-xs text-muted">
              No official proctored session recorded for this candidate yet.
            </p>
          ) : nonZeroCounters.length === 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 font-mono text-[11px] font-semibold text-[#059669]">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Zero integrity anomalies recorded</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {PROCTOR_COUNTER_DEFS.map((def) => {
                const count = countsByCode[def.code] ?? 0;
                const isZero = count === 0;
                return (
                  <span
                    key={def.code}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold tabular-nums ${
                      isZero
                        ? "border-[#E8E2F4] bg-white text-muted"
                        : def.code === "PROHIBITED_DEVICE" ||
                          def.code === "MULTIPLE_FACES" ||
                          def.code === "TAB_SWITCHED" ||
                          def.code === "CAMERA_BLOCKED"
                        ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                        : "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]"
                    }`}
                  >
                    <span>{def.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isZero ? "bg-[#F9F7FD] text-muted" : "bg-white/90"
                      }`}
                    >
                      {count}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Chronological Timestamped Proctoring Timeline */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
            CHRONOLOGICAL PROCTORING TIMELINE
          </span>
          <span className="font-mono text-[10px] font-semibold text-muted tabular-nums">
            {events.length} {events.length === 1 ? "EVENT" : "EVENTS"}
          </span>
        </div>

        {events.length === 0 ? (
          <div className="rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-4 py-5 text-center font-mono text-xs text-secondary">
            No anomalies detected during this official audit
          </div>
        ) : (
          <ol className="relative ml-2.5 space-y-3 border-l border-[#E8E2F4] pl-5">
            {events.map((ev, idx) => {
              const title =
                PROCTOR_EVENT_LABELS[ev.code] ?? ev.code.replace(/_/g, " ");
              const confidencePct =
                typeof ev.confidence === "number" &&
                Number.isFinite(ev.confidence)
                  ? Math.round(ev.confidence * 100)
                  : null;
              const deviceMeta =
                ev.device_label || confidencePct !== null
                  ? [
                      ev.device_label ? ev.device_label : null,
                      confidencePct !== null
                        ? `${confidencePct}% confidence`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null;

              return (
                <li key={`${ev.code}-${ev.timestamp_sec}-${idx}`} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[25px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                      ev.severity === "high"
                        ? "bg-[#DC2626]"
                        : ev.severity === "medium"
                        ? "bg-[#D97706]"
                        : "bg-[#6D28D9]"
                    }`}
                  />
                  <div className="rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-[#E8E2F4] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-primary tabular-nums">
                          {formatTimestampMmSs(ev.timestamp_sec)}
                        </span>
                        {ev.question_index !== null &&
                        ev.question_index !== undefined ? (
                          <span className="rounded-full border border-[#E8E2F4] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#6D28D9] tabular-nums">
                            Q{ev.question_index}
                          </span>
                        ) : null}
                        <span className="font-display text-xs font-bold text-primary">
                          {title}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.strike_number !== null &&
                        ev.strike_number !== undefined ? (
                          <span className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] tabular-nums">
                            Strike #{ev.strike_number}
                          </span>
                        ) : null}
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${getSeverityBadgeClass(
                            ev.severity
                          )}`}
                        >
                          {ev.severity.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {ev.detail || deviceMeta ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                        {[deviceMeta, ev.detail].filter(Boolean).join(" — ")}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

export function CandidateDossier({
  candidateId: candidateIdProp,
}: CandidateDossierProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const driveIdParam = searchParams.get("drive_id")?.trim() || null;
  const params = useParams<{ candidateId?: string }>();
  const rawCandidateId = candidateIdProp ?? params?.candidateId ?? "";
  const candidateId = React.useMemo(() => {
    try {
      return decodeURIComponent(rawCandidateId);
    } catch {
      return rawCandidateId;
    }
  }, [rawCandidateId]);

  const [activeTab, setActiveTab] = React.useState<DossierTab>("graph");
  const [skillFilter, setSkillFilter] = React.useState<SkillFilter>("all");
  const [loaded, setLoaded] = React.useState<LoadedDossier | null>(null);
  const [errorState, setErrorState] = React.useState<DossierError | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const [noteDraft, setNoteDraft] = React.useState("");
  const [isSavingDecision, setIsSavingDecision] = React.useState(false);
  const [decisionError, setDecisionError] = React.useState<string | null>(null);
  const [decisionFeedback, setDecisionFeedback] = React.useState<string | null>(
    null
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!candidateId) return;
    let active = true;
    const controller = new AbortController();

    Promise.all([
      getCandidateDetail(candidateId, controller.signal, driveIdParam),
      getSkillGap(candidateId, controller.signal),
      getSkillGraph(candidateId, controller.signal),
      getInterviewHistory(candidateId, controller.signal),
    ])
      .then(([detail, gap, graph, history]) => {
        if (!active) return;
        setLoaded({ candidateId, detail, gap, graph, history });
        setNoteDraft(detail.recruiter_notes ?? "");
        setErrorState(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrorState({
          candidateId,
          message:
            err instanceof Error
              ? err.message
              : "Failed to fetch candidate forensic dossier.",
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [candidateId, driveIdParam, retryNonce]);

  const handleRetry = React.useCallback(() => {
    setErrorState(null);
    setRetryNonce((n) => n + 1);
  }, []);

  const handleSaveDecision = React.useCallback(
    async (decision: RecruiterDecision) => {
      if (!loaded || loaded.candidateId !== candidateId) return;
      setIsSavingDecision(true);
      setDecisionError(null);
      setDecisionFeedback(null);
      try {
        const targetDriveId =
          driveIdParam ?? loaded.detail.applied_drive_id ?? null;
        if (targetDriveId) {
          const appRes = await updateDriveApplication(
            targetDriveId,
            candidateId,
            {
              status: mapDecisionToApplicationStatus(decision),
              recruiter_notes: noteDraft.trim() || null,
            }
          );
          setLoaded((prev) =>
            prev && prev.candidateId === candidateId
              ? {
                  ...prev,
                  detail: {
                    ...prev.detail,
                    recruiter_decision: decision,
                    application_status: appRes.status,
                    recruiter_notes: appRes.recruiter_notes,
                    reviewed_at:
                      decision === "PENDING" ? null : new Date().toISOString(),
                    needs_human_review:
                      decision === "PENDING"
                        ? prev.detail.needs_human_review
                        : false,
                  },
                }
              : prev
          );
          setNoteDraft(appRes.recruiter_notes ?? "");
        } else {
          const res = await updateCandidateDecision(
            candidateId,
            decision,
            noteDraft.trim() || null
          );
          setLoaded((prev) =>
            prev && prev.candidateId === candidateId
              ? {
                  ...prev,
                  detail: {
                    ...prev.detail,
                    recruiter_decision: res.recruiter_decision,
                    recruiter_notes: res.recruiter_notes,
                    reviewed_at: res.reviewed_at,
                    needs_human_review: res.needs_human_review,
                  },
                }
              : prev
          );
          setNoteDraft(res.recruiter_notes ?? "");
        }
        setDecisionFeedback(
          decision === "SHORTLISTED"
            ? "Candidate shortlisted and saved to pipeline."
            : decision === "REJECTED"
            ? "Candidate marked Rejected / Removed from active pipeline."
            : "Decision reset to Pending Review."
        );
      } catch (err) {
        setDecisionError(
          err instanceof Error
            ? err.message
            : "Failed to save recruiter hiring decision."
        );
      } finally {
        setIsSavingDecision(false);
      }
    },
    [candidateId, driveIdParam, loaded, noteDraft]
  );

  const handlePermanentDelete = React.useCallback(async () => {
    if (!candidateId) return;
    setIsDeleting(true);
    setDecisionError(null);
    try {
      await deleteCandidateRecord(candidateId);
      router.push("/recruiter");
    } catch (err) {
      setDecisionError(
        err instanceof Error
          ? err.message
          : "Failed to permanently delete candidate record."
      );
      setIsDeleting(false);
    }
  }, [candidateId, router]);

  const currentError =
    errorState && errorState.candidateId === candidateId
      ? errorState.message
      : null;
  const currentData =
    loaded && loaded.candidateId === candidateId ? loaded : null;
  const isLoading = !currentData && !currentError;

  const detail = currentData?.detail ?? null;
  const gap = currentData?.gap ?? null;
  const graph = currentData?.graph ?? null;
  const history = currentData?.history ?? null;

  const mergedSkills =
    detail && gap ? mergeSkillsWithGap(detail.skills, gap.skills) : [];

  const filteredSkills = mergedSkills.filter((row) => {
    if (skillFilter === "verified") return row.isVerified;
    if (skillFilter === "unverified") return !row.isVerified;
    return true;
  });

  const totalSkills = detail
    ? detail.verified_skill_count + detail.claimed_skill_count
    : 0;
  const verifiedRatio =
    totalSkills > 0 && detail
      ? Math.round((detail.verified_skill_count / totalSkills) * 100)
      : 0;

  return (
    <div className="w-full space-y-6">
      <AnimatePresence mode="wait">
        {isLoading ? (
          <motion.div
            key={`loading-${candidateId}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="space-y-4"
          >
            <LoadingSkeleton variant="card" rows={4} />
            <LoadingSkeleton variant="ledger" rows={5} />
          </motion.div>
        ) : currentError ? (
          <motion.div
            key={`error-${candidateId}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="space-y-4"
          >
            <Link
              href="/recruiter"
              className="inline-flex items-center gap-2 rounded-full border border-hairline bg-elevated px-4 py-2 font-mono text-xs font-semibold text-primary hover:border-purple/40"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-purple" strokeWidth={2} />
              <span>Back to Candidate Ledger</span>
            </Link>
            <ErrorBanner
              title="Candidate Dossier Load Failed"
              message={currentError}
              onRetry={handleRetry}
            />
          </motion.div>
        ) : detail && graph && history ? (
          <motion.div
            key={`loaded-${candidateId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {/* Deep Obsidian (#0B0714) Executive Dossier Header */}
            <header className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#6D28D9]/25 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 left-12 h-64 w-64 rounded-full bg-[#FF5C1C]/15 blur-3xl"
              />

              {/* Top Breadcrumb Row inside Executive Banner */}
              <div className="relative mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.10] pb-4">
                <Link
                  href="/recruiter"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.07] px-3.5 py-1.5 font-mono text-xs font-semibold text-white transition-colors hover:border-[#FF7139] hover:bg-white/[0.12]"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-[#FF7139]" strokeWidth={2} />
                  <span>Back to Candidate Ledger</span>
                </Link>

                <div className="flex flex-wrap items-center gap-2.5">
                  <AuditCoverageBadge
                    coverage={detail.audit_coverage}
                    variant="banner"
                  />
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>FORENSIC CANDIDATE DOSSIER</span>
                  </div>
                </div>
              </div>

              <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-white/[0.14] bg-white/[0.07] px-3 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                      {detail.candidate_id}
                    </span>
                    <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[#DDD6FE]">
                      {detail.dataset_source}
                    </span>
                    {detail.applied_drive_title ? (
                      <span className="rounded-full border border-[#FF7139]/40 bg-[#FF5C1C]/15 px-3 py-0.5 font-mono text-[10px] font-semibold text-[#FFB08E]">
                        {detail.applied_drive_title}
                      </span>
                    ) : null}
                    {detail.github_username ? (
                      <a
                        href={`https://github.com/${encodeURIComponent(
                          detail.github_username
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <GitBranch className="h-3 w-3" strokeWidth={2} />
                        <span>@{detail.github_username}</span>
                        <ExternalLink className="h-2.5 w-2.5" strokeWidth={2} />
                      </a>
                    ) : null}
                  </div>

                  <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
                    {detail.name}
                  </h1>

                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    <span className="text-sm font-semibold text-[#FF7139]">
                      {detail.target_role}
                    </span>
                    {detail.audit_coverage ? (
                      <span className="font-mono text-[11px] text-[#B8B0C8] tabular-nums">
                        · {detail.audit_coverage.unverified_skills_remaining}{" "}
                        unverified{" "}
                        {detail.audit_coverage.unverified_skills_remaining === 1
                          ? "claim"
                          : "claims"}{" "}
                        remaining
                      </span>
                    ) : null}
                  </div>

                  {detail.resume_summary ? (
                    <p className="mt-3 max-w-3xl text-xs leading-relaxed text-[#C7BFE0] sm:text-sm">
                      {detail.resume_summary}
                    </p>
                  ) : null}
                </div>

                {/* Luminous Telemetry Tiles */}
                <div className="grid shrink-0 grid-cols-3 gap-3 lg:min-w-[380px]">
                  <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                      Suitability
                    </div>
                    <div className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
                      {detail.suitability_score.toFixed(1)}
                      <span className="text-[10px] font-normal text-[#9D91B8]">
                        /100
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                      Authenticity
                    </div>
                    <div
                      className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                        detail.authenticity_score >= 90
                          ? "text-emerald-400"
                          : detail.authenticity_score >= 75
                          ? "text-amber-400"
                          : "text-rose-400"
                      }`}
                    >
                      {detail.authenticity_score.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-3.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                      Proof Ratio
                    </div>
                    <div className="mt-1.5 font-mono text-xl font-bold text-[#FF7139] tabular-nums">
                      {verifiedRatio}%
                      <span className="block text-[10px] font-normal text-[#B8B0C8]">
                        ({detail.verified_skill_count}/{totalSkills})
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </header>

            {/* Recruiter Hiring Decision Panel */}
            <section
              aria-label="Recruiter Hiring Decision Panel"
              className="saas-card space-y-4 p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                    RECRUITER HIRING DECISION
                  </span>

                  {detail.recruiter_decision === "SHORTLISTED" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-verified/40 bg-verified/15 px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-verified">
                      <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2} />
                      SHORTLISTED
                    </span>
                  ) : detail.recruiter_decision === "REJECTED" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-flag/40 bg-flag/15 px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-flag">
                      <X className="h-3.5 w-3.5" strokeWidth={2} />
                      REJECTED / REMOVED
                    </span>
                  ) : detail.needs_human_review ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-claim/40 bg-claim/15 px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-claim">
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
                      NEEDS HUMAN REVIEW
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-secondary">
                      <Clock3 className="h-3.5 w-3.5" strokeWidth={2} />
                      PENDING REVIEW
                    </span>
                  )}

                  {detail.reviewed_at ? (
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      Reviewed{" "}
                      {new Date(detail.reviewed_at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  ) : null}
                </div>

                {/* Discreet 2-Click Delete Permanently */}
                {confirmDeleteOpen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-flag">
                      Permanently delete candidate?
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => {
                        void handlePermanentDelete();
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-flag px-3 font-mono text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" strokeWidth={2} />
                      )}
                      <span>Confirm Delete</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="inline-flex h-8 items-center rounded-full border border-hairline bg-surface px-3 font-mono text-[11px] font-semibold text-secondary hover:text-primary"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSavingDecision || isDeleting}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium text-muted transition-colors hover:bg-flag/10 hover:text-flag disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>Delete Permanently</span>
                  </button>
                )}
              </div>

              {detail.needs_human_review ? (
                <div className="flex items-start gap-3 rounded-xl border border-claim/40 bg-claim/10 px-4 py-3 text-xs leading-relaxed text-primary">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-claim"
                    strokeWidth={2}
                  />
                  <div>
                    <span className="font-semibold text-claim">
                      Action Required —{" "}
                    </span>
                    AI flagged one or more answers for Human Review. Audit the{" "}
                    <button
                      type="button"
                      onClick={() => setActiveTab("replay")}
                      className="font-semibold text-purple underline hover:opacity-80"
                    >
                      Evaluation &amp; Answers
                    </button>{" "}
                    tab below, then Approve &amp; Shortlist or Reject this
                    candidate.
                  </div>
                </div>
              ) : null}

              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <label htmlFor="recruiter-decision-note" className="sr-only">
                    Recruiter hiring review note
                  </label>
                  <input
                    id="recruiter-decision-note"
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add hiring review note..."
                    maxLength={2000}
                    className="h-10 w-full rounded-xl border border-hairline bg-surface px-3.5 text-xs text-primary placeholder:text-muted/75 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSavingDecision || isDeleting}
                    onClick={() => {
                      void handleSaveDecision("SHORTLISTED");
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#059669] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-50"
                  >
                    {isSavingDecision ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <BadgeCheck className="h-4 w-4" strokeWidth={2} />
                    )}
                    <span>Shortlist Candidate</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSavingDecision || isDeleting}
                    onClick={() => {
                      void handleSaveDecision("REJECTED");
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#DC2626] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
                  >
                    {isSavingDecision ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <X className="h-4 w-4" strokeWidth={2} />
                    )}
                    <span>Reject / Remove</span>
                  </button>

                  {(detail.recruiter_decision ?? "PENDING") !== "PENDING" ? (
                    <button
                      type="button"
                      disabled={isSavingDecision || isDeleting}
                      onClick={() => {
                        void handleSaveDecision("PENDING");
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 text-xs font-semibold text-secondary transition-colors hover:border-primary/30 hover:text-primary disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Reset to Pending</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {decisionError ? (
                <p
                  role="alert"
                  className="font-mono text-xs font-medium text-flag"
                >
                  {decisionError}
                </p>
              ) : null}

              {decisionFeedback ? (
                <p
                  role="status"
                  className="font-mono text-xs font-medium text-verified"
                >
                  {decisionFeedback}
                </p>
              ) : null}
            </section>

            {/* Score & Evaluation Reasoning Summary */}
            <EvaluationSummaryCard summary={history.evaluation_summary} />

            {/* AI Proctoring & Integrity Audit Panel */}
            <ProctorIntegrityAuditPanel detail={detail} history={history} />

            {/* Full-Width Three-Tab Workspace */}
            <section
              aria-label="Candidate Evidence Workspace"
              className="saas-card overflow-hidden"
            >
              {/* Animated Tab Bar */}
              <div className="flex flex-wrap gap-2 border-b border-hairline bg-surface px-5 py-3">
                {(
                  [
                    {
                      id: "graph" as const,
                      label: "3D Skill Graph",
                      count: graph.nodes.length,
                    },
                    {
                      id: "replay" as const,
                      label: "Evaluation & Answers",
                      count: history.total_logs,
                    },
                    {
                      id: "proof" as const,
                      label: "Proof & Skill Gap",
                      count: mergedSkills.length,
                    },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        active
                          ? "text-white"
                          : "text-secondary hover:bg-elevated hover:text-primary"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="recruiter-dossier-tab"
                          transition={{
                            type: "spring",
                            stiffness: 460,
                            damping: 36,
                          }}
                          className="absolute inset-0 rounded-full bg-purple shadow-xs"
                        />
                      ) : null}
                      <span className="relative z-10">{tab.label}</span>
                      <span
                        className={`relative z-10 rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums ${
                          active
                            ? "bg-white/20 text-white"
                            : "border border-hairline bg-elevated text-muted"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Tab Panel */}
              <div className="p-5 sm:p-6">
                {activeTab === "graph" ? (
                  <SkillGraphStage
                    graph={graph}
                    candidateSummary={detail.resume_summary}
                    allowVoiceLaunch={false}
                    isLoading={false}
                    error={null}
                    onRetry={handleRetry}
                  />
                ) : activeTab === "replay" ? (
                  <InterrogationReplay
                    history={history}
                    candidateId={detail.candidate_id}
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)] lg:items-start">
                    {/* Left (~62%): Filterable Skill Provenance List */}
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                          SKILL PROVENANCE VS. MARKET DEMAND
                        </span>
                        <div
                          role="group"
                          aria-label="Filter skills by verification status"
                          className="inline-flex rounded-full border border-hairline bg-surface p-1"
                        >
                          {(
                            [
                              { id: "all", label: "All" },
                              { id: "verified", label: "Verified" },
                              { id: "unverified", label: "Unverified" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSkillFilter(opt.id)}
                              className={`rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] transition-colors ${
                                skillFilter === opt.id
                                  ? "bg-purple text-white shadow-xs"
                                  : "text-secondary hover:text-primary"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredSkills.length === 0 ? (
                        <div className="rounded-2xl border border-hairline bg-surface px-4 py-8 text-center text-xs text-muted">
                          No skills match the selected filter.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredSkills.map((row) => {
                            const stamp = getStatusStamp(row);
                            const scorePct = Math.min(
                              100,
                              Math.max(0, (row.score / 5) * 100)
                            );
                            const demandPct = Math.min(
                              100,
                              Math.max(0, row.marketDemand)
                            );

                            return (
                              <div
                                key={row.skillName}
                                className="space-y-3 rounded-2xl border border-hairline bg-surface p-4"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-display text-sm font-bold text-primary">
                                      {row.skillName}
                                    </span>
                                    <span className="rounded-full bg-elevated px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
                                      {row.category}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 font-mono text-[10px] text-secondary">
                                      {row.source}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${stamp.className}`}
                                    >
                                      {row.isVerified ? (
                                        <CheckCircle2
                                          className="h-3 w-3"
                                          strokeWidth={2}
                                        />
                                      ) : (
                                        <ShieldAlert
                                          className="h-3 w-3"
                                          strokeWidth={2}
                                        />
                                      )}
                                      {stamp.label}
                                    </span>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between font-mono text-[10px] text-muted tabular-nums">
                                    <span>
                                      CANDIDATE:{" "}
                                      <strong className="text-primary">
                                        {row.score.toFixed(1)}/5.0 (
                                        {Math.round(scorePct)}%)
                                      </strong>
                                    </span>
                                    <span>
                                      MARKET DEMAND:{" "}
                                      <strong className="text-purple">
                                        {row.marketDemand}/100
                                      </strong>
                                      {row.benchmarkMatched ? "" : " (EST)"}
                                    </span>
                                  </div>
                                  <div className="space-y-1.5">
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                                      <motion.div
                                        initial={{ width: "0%" }}
                                        whileInView={{ width: `${scorePct}%` }}
                                        viewport={{ once: true }}
                                        transition={{
                                          duration: 0.55,
                                          ease: [0.22, 1, 0.36, 1],
                                        }}
                                        className={`h-full rounded-full ${
                                          row.isVerified
                                            ? "bg-verified"
                                            : "bg-claim"
                                        }`}
                                      />
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                                      <motion.div
                                        initial={{ width: "0%" }}
                                        whileInView={{ width: `${demandPct}%` }}
                                        viewport={{ once: true }}
                                        transition={{
                                          duration: 0.55,
                                          delay: 0.08,
                                          ease: [0.22, 1, 0.36, 1],
                                        }}
                                        className="h-full rounded-full bg-purple/75"
                                      />
                                    </div>
                                  </div>
                                </div>

                                {row.proofUrl || row.commitSummary ? (
                                  <div className="rounded-xl border border-hairline bg-elevated p-3 text-xs leading-relaxed text-secondary">
                                    {row.commitSummary ? (
                                      <p>{row.commitSummary}</p>
                                    ) : null}
                                    {row.proofUrl ? (
                                      <a
                                        href={row.proofUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-purple hover:underline break-all"
                                      >
                                        <span>View Commit / Proof Artifact</span>
                                        <ExternalLink
                                          className="h-3 w-3 shrink-0"
                                          strokeWidth={2}
                                        />
                                      </a>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right (~38%): Claimed Projects */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                          CLAIMED PROJECTS
                        </span>
                        <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-muted tabular-nums">
                          {detail.claimed_projects.length} RECORDED
                        </span>
                      </div>

                      {detail.claimed_projects.length === 0 ? (
                        <div className="rounded-2xl border border-hairline bg-surface px-4 py-6 text-xs text-muted">
                          No claimed projects extracted for this candidate.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {detail.claimed_projects.map((proj, index) => {
                            const title =
                              typeof proj.title === "string" && proj.title.trim()
                                ? proj.title
                                : `Project ${index + 1}`;
                            const description =
                              typeof proj.description === "string"
                                ? proj.description
                                : "";
                            const techStack = Array.isArray(proj.tech_stack)
                              ? proj.tech_stack.filter(
                                  (item): item is string =>
                                    typeof item === "string" &&
                                    item.trim() !== ""
                                )
                              : [];
                            const keyClaims = Array.isArray(proj.key_claims)
                              ? proj.key_claims.filter(
                                  (item): item is string =>
                                    typeof item === "string" &&
                                    item.trim() !== ""
                                )
                              : [];

                            return (
                              <div
                                key={`${title}-${index}`}
                                className="rounded-2xl border border-hairline bg-surface p-4"
                              >
                                <div className="flex items-start gap-2.5">
                                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple/10 text-purple">
                                    <FolderGit2
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2}
                                    />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <h3 className="font-display text-sm font-bold text-primary">
                                      {title}
                                    </h3>
                                    {description ? (
                                      <p className="mt-1 text-xs leading-relaxed text-secondary">
                                        {description}
                                      </p>
                                    ) : null}

                                    {techStack.length > 0 ? (
                                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                                        {techStack.map((tech) => (
                                          <span
                                            key={tech}
                                            className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary"
                                          >
                                            {tech}
                                          </span>
                                        ))}
                                      </div>
                                    ) : null}

                                    {keyClaims.length > 0 ? (
                                      <ul className="mt-3 space-y-1.5 border-t border-hairline pt-2.5">
                                        {keyClaims.map((claim, cIdx) => (
                                          <li
                                            key={cIdx}
                                            className="flex items-start gap-1.5 text-[11px] leading-relaxed text-secondary"
                                          >
                                            <span className="font-mono text-[10px] font-bold text-purple">
                                              →
                                            </span>
                                            <span>{claim}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

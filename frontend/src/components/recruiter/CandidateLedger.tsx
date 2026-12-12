"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Check,
  FileUp,
  FilterX,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  CandidateSuitability,
  RecruiterDecision,
} from "@/types/skillproof";
import { AuditCoverageBadge } from "@/components/recruiter/AuditCoverageBadge";
import type { PipelineStageFilter } from "@/components/recruiter/TruthFilterBar";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";

interface CandidateLedgerProps {
  candidates: CandidateSuitability[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  pipelineStage: PipelineStageFilter;
  mutatingIds: Record<string, boolean>;
  onDecision: (
    candidate: CandidateSuitability,
    decision: RecruiterDecision
  ) => void;
  onDeleteCandidate: (candidate: CandidateSuitability) => void;
}

function getAuthenticityTone(score: number): {
  badgeClass: string;
} {
  if (score >= 90) {
    return {
      badgeClass: "border-verified/35 bg-verified/10 text-verified",
    };
  }
  if (score >= 75) {
    return {
      badgeClass: "border-claim/35 bg-claim/10 text-claim",
    };
  }
  return {
    badgeClass: "border-flag/35 bg-flag/10 text-flag",
  };
}

function renderProctorIntegrityBadge(candidate: CandidateSuitability) {
  const rawScore = candidate.proctor_integrity_score;
  const hasScore = typeof rawScore === "number" && Number.isFinite(rawScore);
  const scoreLabel = hasScore ? `${Math.round(rawScore)}%` : null;

  if (candidate.terminated_for_malpractice === true) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626]">
        <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={2.2} />
        <span>Terminated · Malpractice</span>
      </span>
    );
  }

  if (candidate.proctor_verdict === "HIGH_RISK") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] tabular-nums">
        <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={2} />
        <span>{scoreLabel ? `High Risk · ${scoreLabel}` : "High Risk"}</span>
      </span>
    );
  }

  if (candidate.proctor_verdict === "REVIEW_RECOMMENDED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#D97706] tabular-nums">
        <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
        <span>{scoreLabel ? `Review · ${scoreLabel}` : "Review"}</span>
      </span>
    );
  }

  if (candidate.proctor_verdict === "CLEAN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#059669] tabular-nums">
        <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={2} />
        <span>{scoreLabel ? `Clean · ${scoreLabel}` : "Clean"}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center font-mono text-[11px] text-muted">
      — Pending
    </span>
  );
}

export function CandidateLedger({
  candidates,
  isLoading,
  error,
  onRetry,
  hasActiveFilters,
  onResetFilters,
  pipelineStage,
  mutatingIds,
  onDecision,
  onDeleteCandidate,
}: CandidateLedgerProps) {
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null
  );

  if (error) {
    return (
      <ErrorBanner
        title="Candidate Ledger Unavailable"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (isLoading) {
    return <LoadingSkeleton variant="table" rows={6} />;
  }

  if (candidates.length === 0) {
    if (hasActiveFilters) {
      return (
        <EmptyState
          icon={FilterX}
          eyebrow="FILTER ZERO RESULTS"
          title="No candidates match the active Truth Filter."
          description="Switch pipeline stage tabs, relax the minimum suitability or authenticity thresholds, or clear the skill and search inputs."
          action={
            <button
              type="button"
              onClick={onResetFilters}
              className="saas-btn-orange px-4 py-2 text-xs"
            >
              Reset Truth Filters
            </button>
          }
        />
      );
    }

    return (
      <EmptyState
        icon={Users}
        eyebrow="EMPTY COHORT LEDGER"
        title="No active candidates in this pipeline view."
        description="Ingest a candidate PDF resume in Stage 01 or check the Rejected / Removed stage tab if candidates were removed."
        action={
          <Link href="/student" className="saas-btn-orange px-4 py-2 text-xs">
            <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Upload First Resume</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
          </Link>
        }
      />
    );
  }

  return (
    <div className="saas-card overflow-hidden">
      {/* Ledger Column Header */}
      <div className="hidden grid-cols-12 items-center gap-4 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted lg:grid">
        <div className="col-span-3">Candidate &amp; Pipeline Status</div>
        <div className="col-span-2">Integrity</div>
        <div className="col-span-2">Proof Ratio</div>
        <div className="col-span-2 text-right">Auth &amp; Suitability</div>
        <div className="col-span-3 text-right">Actions &amp; Dossier</div>
      </div>

      {/* Full-Width Ledger Rows */}
      <div
        role="list"
        aria-label="Candidate verification ledger"
        className="divide-y divide-hairline"
      >
        {candidates.map((candidate, idx) => {
          const totalSkills =
            candidate.verified_skill_count + candidate.claimed_skill_count;
          const verifiedPct =
            totalSkills > 0
              ? Math.round((candidate.verified_skill_count / totalSkills) * 100)
              : 0;
          const claimedPct = totalSkills > 0 ? 100 - verifiedPct : 0;
          const authTone = getAuthenticityTone(candidate.authenticity_score);
          const dossierHref = candidate.applied_drive_id
            ? `/recruiter/${encodeURIComponent(
                candidate.candidate_id
              )}?drive_id=${encodeURIComponent(candidate.applied_drive_id)}`
            : `/recruiter/${encodeURIComponent(candidate.candidate_id)}`;
          const initial =
            candidate.name.trim().charAt(0).toUpperCase() || "C";
          const useOrangeAvatar = idx % 2 === 1;
          const suitabilityOutOfFive = (
            Math.max(0, Math.min(100, candidate.suitability_score)) / 20
          ).toFixed(1);
          const isMutating = Boolean(mutatingIds[candidate.candidate_id]);
          const isShortlisted = candidate.recruiter_decision === "SHORTLISTED";
          const isRejected =
            pipelineStage === "rejected" ||
            candidate.recruiter_decision === "REJECTED";
          const isConfirmingDelete = confirmDeleteId === candidate.candidate_id;

          return (
            <div
              key={candidate.candidate_id}
              role="listitem"
              className="grid w-full grid-cols-1 gap-3.5 bg-elevated px-5 py-4 text-left transition-colors hover:bg-surface/65 lg:grid-cols-12 lg:items-center lg:gap-4"
            >
              {/* Candidate Identity, Avatar & Pipeline Status */}
              <div className="flex min-w-0 items-center gap-3.5 lg:col-span-3">
                <Link
                  href={dossierHref}
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border font-display text-sm font-extrabold transition-transform hover:scale-105 ${
                    useOrangeAvatar
                      ? "border-brand-orange/25 bg-brand-orange/10 text-brand-orange"
                      : "border-purple/25 bg-purple/10 text-purple"
                  }`}
                >
                  {initial}
                </Link>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={dossierHref}
                      className="truncate font-display text-sm font-bold text-primary hover:text-purple hover:underline"
                    >
                      {candidate.name}
                    </Link>
                    <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-muted tabular-nums">
                      {candidate.candidate_id}
                    </span>
                    {candidate.needs_human_review ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-claim/40 bg-claim/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-claim animate-pulse">
                        <AlertTriangle className="h-2.5 w-2.5" strokeWidth={2.2} />
                        HUMAN REVIEW
                      </span>
                    ) : isShortlisted ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-verified/40 bg-verified/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-verified">
                        <BadgeCheck className="h-2.5 w-2.5" strokeWidth={2.2} />
                        SHORTLISTED
                      </span>
                    ) : isRejected ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-flag/35 bg-flag/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-flag">
                        REJECTED
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-secondary">
                    <span className="truncate">{candidate.target_role}</span>
                    {candidate.applied_drive_title ? (
                      <span className="inline-flex items-center rounded-full border border-[#E8E2F4] bg-[#F9F7FD] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6D28D9]">
                        {candidate.applied_drive_title}
                      </span>
                    ) : null}
                    {candidate.github_username ? (
                      <span className="shrink-0 font-mono text-[11px] font-medium text-purple">
                        @{candidate.github_username}
                      </span>
                    ) : null}
                    <AuditCoverageBadge
                      coverage={candidate.audit_coverage}
                      compact
                    />
                  </div>
                </div>
              </div>

              {/* Proctoring Integrity Status */}
              <div className="lg:col-span-2">
                <div className="mb-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted lg:hidden">
                  Integrity
                </div>
                {renderProctorIntegrityBadge(candidate)}
              </div>

              {/* Animated Proof Ratio Segmented Bar */}
              <div className="lg:col-span-2">
                <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                  <span className="text-muted">PROOFS</span>
                  <span className="font-bold text-primary">
                    {candidate.verified_skill_count}/{totalSkills}
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-subtle">
                  {totalSkills > 0 ? (
                    <>
                      <motion.div
                        initial={{ width: "0%" }}
                        whileInView={{ width: `${verifiedPct}%` }}
                        viewport={{ once: true }}
                        transition={{
                          duration: 0.55,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="h-full bg-verified"
                      />
                      <div
                        style={{ width: `${claimedPct}%` }}
                        className="h-full bg-claim/75"
                      />
                    </>
                  ) : (
                    <div className="h-full w-full bg-hairline" />
                  )}
                </div>
              </div>

              {/* Authenticity + Suitability */}
              <div className="flex flex-wrap items-center justify-between gap-2 lg:col-span-2 lg:flex-col lg:items-end lg:gap-1">
                <div className="lg:text-right">
                  <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted lg:hidden">
                    Authenticity
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${authTone.badgeClass}`}
                  >
                    {candidate.authenticity_score.toFixed(0)}% Auth
                  </span>
                </div>

                <div className="lg:text-right">
                  <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted lg:hidden">
                    Suitability
                  </div>
                  <div className="font-mono text-xs font-bold text-primary tabular-nums">
                    {candidate.suitability_score.toFixed(1)}
                    <span className="text-[10px] font-normal text-muted">
                      /100
                    </span>
                    <span className="ml-1 text-[10px] font-semibold text-purple">
                      ({suitabilityOutOfFive}/5)
                    </span>
                  </div>
                </div>
              </div>

              {/* Inline Recruiter Actions + Dossier Link */}
              <div className="flex flex-wrap items-center justify-end gap-1.5 lg:col-span-3">
                {isRejected ? (
                  <>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDecision(candidate, "PENDING");
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-verified/35 bg-verified/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-verified transition-colors hover:bg-verified hover:text-white disabled:opacity-50"
                    >
                      {isMutating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3 w-3" strokeWidth={2} />
                      )}
                      <span>Restore</span>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteCandidate(candidate);
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-flag px-2.5 py-1.5 font-mono text-[10px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {isMutating ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" strokeWidth={2} />
                          )}
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={() => setConfirmDeleteId(null)}
                          aria-label="Cancel delete"
                          className="inline-flex items-center justify-center rounded-full border border-hairline bg-surface p-1.5 text-muted hover:text-primary"
                        >
                          <X className="h-3 w-3" strokeWidth={2} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() =>
                          setConfirmDeleteId(candidate.candidate_id)
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-flag/35 bg-flag/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-flag transition-colors hover:bg-flag hover:text-white disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={2} />
                        <span>Delete Permanently</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        onDecision(
                          candidate,
                          isShortlisted ? "PENDING" : "SHORTLISTED"
                        )
                      }
                      title={
                        isShortlisted
                          ? "Remove from shortlist (set Pending)"
                          : "Shortlist candidate"
                      }
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                        isShortlisted
                          ? "border-verified bg-verified text-white hover:opacity-90"
                          : "border-verified/35 bg-verified/10 text-verified hover:bg-verified hover:text-white"
                      }`}
                    >
                      {isMutating ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" strokeWidth={2.2} />
                      )}
                      <span>{isShortlisted ? "Shortlisted" : "Shortlist"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => onDecision(candidate, "REJECTED")}
                      title="Reject / Remove from active pipeline"
                      className="inline-flex items-center gap-1 rounded-full border border-flag/30 bg-flag/8 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-flag transition-colors hover:bg-flag hover:text-white disabled:opacity-50"
                    >
                      <X className="h-3 w-3" strokeWidth={2} />
                      <span>Reject</span>
                    </button>
                  </>
                )}

                <Link
                  href={dossierHref}
                  className="inline-flex items-center gap-1 rounded-full border border-purple/25 bg-purple/8 px-3 py-1.5 font-mono text-[10px] font-semibold text-purple transition-all hover:border-brand-orange hover:bg-brand-orange hover:text-white"
                >
                  <span>Inspect Dossier</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={2} />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

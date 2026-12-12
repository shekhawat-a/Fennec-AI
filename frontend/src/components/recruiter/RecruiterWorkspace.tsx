"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BadgeCheck,
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  GitBranch,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  createDrive,
  deleteCandidateRecord,
  getAuditPolicy,
  getCandidates,
  listDrives,
  updateCandidateDecision,
  updateDrive,
  updateDriveApplication,
} from "@/lib/api";
import type {
  ApplicationStatus,
  AuditPolicy,
  CandidateSuitability,
  JobDrive,
  RecruiterDecision,
} from "@/types/skillproof";
import { AuditPolicyDrawer } from "@/components/recruiter/AuditPolicyDrawer";
import {
  DEFAULT_TRUTH_FILTERS,
  TruthFilterBar,
  type PipelineCounts,
  type TruthFilterState,
} from "@/components/recruiter/TruthFilterBar";
import { CandidateLedger } from "@/components/recruiter/CandidateLedger";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";

interface DecisionFeedback {
  id: number;
  candidateId: string;
  candidateName: string;
  message: string;
  tone: "success" | "danger" | "neutral";
  undoDecision?: RecruiterDecision;
  undoNotes?: string | null;
}

function mapDecisionToApplicationStatus(
  decision: RecruiterDecision
): ApplicationStatus {
  if (decision === "SHORTLISTED") return "shortlisted";
  if (decision === "REJECTED") return "rejected";
  return "applied";
}

function getRecruiterAuthBadgeClass(score: number): string {
  if (score >= 85) return "border-verified/35 bg-verified/10 text-verified";
  if (score >= 65) return "border-claim/35 bg-claim/10 text-claim";
  return "border-flag/35 bg-flag/10 text-flag";
}

function isFlaggedIntegrity(candidate: CandidateSuitability): boolean {
  return Boolean(
    candidate.terminated_for_malpractice ||
      candidate.proctor_verdict === "HIGH_RISK" ||
      candidate.proctor_verdict === "REVIEW_RECOMMENDED"
  );
}

function HiringDrivesCommandBar({
  drives,
  drivesLoaded,
  selectedDriveId,
  copiedCode,
  togglingDriveId,
  onSelectDrive,
  onCopyInviteCode,
  onToggleDriveActive,
  onOpenCreateModal,
}: {
  drives: JobDrive[];
  drivesLoaded: boolean;
  selectedDriveId: string | null;
  copiedCode: string | null;
  togglingDriveId: string | null;
  onSelectDrive: (driveId: string | null) => void;
  onCopyInviteCode: (code: string) => void;
  onToggleDriveActive: (drive: JobDrive) => void;
  onOpenCreateModal: () => void;
}) {
  const totalApplicants = drives.reduce(
    (sum, drive) => sum + (drive.applicant_count ?? 0),
    0
  );
  const selectedDrive =
    drives.find((d) => d.id === selectedDriveId) ?? null;

  return (
    <section
      aria-label="Hiring Drives Command Bar"
      className="saas-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
            <Briefcase className="h-3.5 w-3.5" strokeWidth={2} />
            <span>HIRING DRIVES</span>
          </span>
          {drivesLoaded ? (
            <span className="rounded-full border border-[#DED6F0] bg-[#F7F4FC] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-secondary tabular-nums">
              {drives.length} {drives.length === 1 ? "Drive" : "Drives"}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedDrive ? (
            <button
              type="button"
              disabled={togglingDriveId === selectedDrive.id}
              onClick={() => onToggleDriveActive(selectedDrive)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 font-mono text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                selectedDrive.is_active
                  ? "border-[#E8E2F4] bg-[#F9F7FD] text-secondary hover:border-amber-400 hover:text-amber-700"
                  : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              {togglingDriveId === selectedDrive.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : selectedDrive.is_active ? (
                <PauseCircle className="h-3.5 w-3.5" strokeWidth={2} />
              ) : (
                <PlayCircle className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              <span>
                {selectedDrive.is_active ? "Pause Drive" : "Reopen Drive"}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#FF5C1C] px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#E5490B]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>New Hiring Drive</span>
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onSelectDrive(null)}
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
            selectedDriveId === null
              ? "border-[#6D28D9] bg-[#6D28D9] text-white shadow-xs"
              : "border-[#E8E2F4] bg-[#F9F7FD] text-secondary hover:border-[#6D28D9]/40 hover:text-primary"
          }`}
        >
          <span>All Drives</span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              selectedDriveId === null
                ? "bg-white/20 text-white"
                : "bg-white text-muted"
            }`}
          >
            {totalApplicants}
          </span>
        </button>

        {drives.map((drive) => {
          const active = selectedDriveId === drive.id;
          const isCopied = copiedCode === drive.invite_code;
          return (
            <div
              key={drive.id}
              className={`inline-flex items-center gap-1 rounded-xl border p-1 transition-colors ${
                active
                  ? "border-[#6D28D9] bg-[#6D28D9]/8"
                  : "border-[#E8E2F4] bg-[#F9F7FD] hover:border-[#6D28D9]/40"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectDrive(drive.id)}
                className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs"
              >
                <span
                  title={drive.is_active ? "Active drive" : "Paused drive"}
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    drive.is_active ? "bg-[#059669]" : "bg-amber-400"
                  }`}
                />
                <span
                  className={`max-w-[240px] truncate font-semibold ${
                    active ? "text-[#6D28D9]" : "text-primary"
                  }`}
                >
                  {drive.title} · {drive.company_name}
                </span>
                <span className="rounded-full border border-[#E8E2F4] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-secondary tabular-nums">
                  {drive.applicant_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onCopyInviteCode(drive.invite_code)}
                title={`Copy invite code ${drive.invite_code}`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                  isCopied
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                    : "border-[#E8E2F4] bg-white text-[#6D28D9] hover:border-[#6D28D9]/40"
                }`}
              >
                {isCopied ? (
                  <Check className="h-3 w-3" strokeWidth={2.2} />
                ) : (
                  <Copy className="h-3 w-3" strokeWidth={2} />
                )}
                <span>{isCopied ? "Copied!" : drive.invite_code}</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CreateHiringDriveModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (drive: JobDrive) => void;
}) {
  const [companyName, setCompanyName] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [skillsInput, setSkillsInput] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setErrorMessage(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setErrorMessage("Role title is required.");
      return;
    }

    const requiredSkills = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await createDrive({
        company_name: companyName.trim() || undefined,
        title: cleanedTitle,
        description: description.trim() || undefined,
        required_skills: requiredSkills,
        is_active: true,
      });
      setCompanyName("");
      setTitle("");
      setDescription("");
      setSkillsInput("");
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to create hiring drive."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-drive-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleCloseModal}
            className="fixed inset-0 bg-[#120B1F]/55 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-[#E8E2F4] bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E8E2F4] bg-[#F9F7FD] px-6 py-4">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
                  MULTI-TENANT HIRING DRIVE
                </span>
                <h2
                  id="create-drive-modal-title"
                  className="mt-1 font-display text-lg font-extrabold text-primary"
                >
                  Create New Hiring Drive
                </h2>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCloseModal}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8E2F4] bg-white text-secondary hover:text-primary"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4 p-6"
            >
              {errorMessage ? (
                <div
                  role="alert"
                  className="rounded-xl border border-flag/40 bg-flag/10 px-3.5 py-2.5 text-xs font-medium text-flag"
                >
                  {errorMessage}
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="drive-company-name"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted"
                >
                  Company Name
                </label>
                <input
                  id="drive-company-name"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme Cloud"
                  maxLength={160}
                  className="h-10 w-full rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 text-sm text-primary focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="drive-role-title"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted"
                >
                  Role Title *
                </label>
                <input
                  id="drive-role-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Backend AI Engineer"
                  maxLength={160}
                  className="h-10 w-full rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 text-sm text-primary focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="drive-description"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted"
                >
                  Description
                </label>
                <textarea
                  id="drive-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Key engineering responsibilities and evaluation focus..."
                  maxLength={4000}
                  className="w-full rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-3 text-sm text-primary focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="drive-required-skills"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted"
                >
                  Required Skills (comma-separated)
                </label>
                <input
                  id="drive-required-skills"
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="Python, FastAPI, PostgreSQL, Docker"
                  className="h-10 w-full rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 text-sm text-primary focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E8E2F4] pt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCloseModal}
                  className="inline-flex h-9 items-center rounded-lg border border-[#E8E2F4] bg-white px-4 text-xs font-semibold text-secondary hover:text-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FF5C1C] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#E5490B] disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                  )}
                  <span>
                    {isSubmitting ? "Creating…" : "Create Drive & Generate Code"}
                  </span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

function ShortlistCandidateCard({
  candidate,
  rankLabel,
  mode,
  isMutating,
  onDecision,
}: {
  candidate: CandidateSuitability;
  rankLabel: string;
  mode: "shortlisted" | "recommended";
  isMutating: boolean;
  onDecision: (
    candidate: CandidateSuitability,
    decision: RecruiterDecision
  ) => void;
}) {
  const totalSkills =
    candidate.verified_skill_count + candidate.claimed_skill_count;
  const verifiedPct =
    totalSkills > 0
      ? Math.round((candidate.verified_skill_count / totalSkills) * 100)
      : 0;
  const initial = candidate.name.trim().charAt(0).toUpperCase() || "C";
  const dossierHref = candidate.applied_drive_id
    ? `/recruiter/${encodeURIComponent(
        candidate.candidate_id
      )}?drive_id=${encodeURIComponent(candidate.applied_drive_id)}`
    : `/recruiter/${encodeURIComponent(candidate.candidate_id)}`;
  const visibleStrengths = candidate.strengths.slice(0, 5);
  const overflowStrengths = Math.max(
    0,
    candidate.strengths.length - visibleStrengths.length
  );

  return (
    <article className="saas-card-interactive flex flex-col justify-between gap-5 p-5">
      <div className="space-y-4">
        {/* Card Top: Identity + Rank/Scores */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-purple/25 bg-purple/10 font-display text-base font-extrabold text-purple">
              {initial}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate font-display text-lg font-extrabold text-primary">
                  {candidate.name}
                </h3>
                <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-muted tabular-nums">
                  {candidate.candidate_id}
                </span>
                {candidate.needs_human_review ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-claim/40 bg-claim/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-claim">
                    HUMAN REVIEW
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-secondary">
                <span className="truncate">{candidate.target_role}</span>
                {candidate.applied_drive_title ? (
                  <span className="inline-flex items-center rounded-full border border-[#E8E2F4] bg-[#F9F7FD] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6D28D9]">
                    {candidate.applied_drive_title}
                  </span>
                ) : null}
                {candidate.github_username ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-purple">
                    <GitBranch className="h-3 w-3" strokeWidth={2} />@
                    {candidate.github_username}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              Suitability
            </div>
            <div className="font-mono text-xl font-bold text-primary tabular-nums">
              {candidate.suitability_score.toFixed(1)}
              <span className="text-xs font-normal text-muted">/100</span>
            </div>
          </div>
        </div>

        {/* Authenticity + Commit-Proof Ratio Bar */}
        <div className="rounded-xl border border-hairline bg-surface p-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
              Commit Proof Ratio:{" "}
              <strong className="text-primary tabular-nums">
                {candidate.verified_skill_count}/{totalSkills} ({verifiedPct}%)
              </strong>
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${getRecruiterAuthBadgeClass(
                candidate.authenticity_score
              )}`}
            >
              Auth {candidate.authenticity_score.toFixed(0)}%
            </span>
          </div>

          <div className="flex h-2 w-full overflow-hidden rounded-full bg-subtle">
            {totalSkills > 0 ? (
              <>
                <motion.div
                  initial={{ width: "0%" }}
                  whileInView={{ width: `${verifiedPct}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full bg-verified"
                />
                <div
                  style={{ width: `${100 - verifiedPct}%` }}
                  className="h-full bg-claim/70"
                />
              </>
            ) : (
              <div className="h-full w-full bg-hairline" />
            )}
          </div>
        </div>

        {/* Verified Skill Pills */}
        <div>
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
            Verified Skills
          </div>
          {visibleStrengths.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {visibleStrengths.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1 rounded-full border border-verified/35 bg-verified/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified"
                >
                  <CheckCircle2
                    className="h-3 w-3 shrink-0"
                    strokeWidth={2}
                  />
                  <span>{skill}</span>
                </span>
              ))}
              {overflowStrengths > 0 ? (
                <span className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted">
                  +{overflowStrengths} more
                </span>
              ) : null}
            </div>
          ) : (
            <p className="font-mono text-[11px] text-muted">
              {candidate.verified_skill_count > 0
                ? `${candidate.verified_skill_count} verified skills indexed — open dossier for breakdown.`
                : "High authenticity standing · open dossier for full evidence."}
            </p>
          )}
        </div>

        {candidate.recruiter_notes ? (
          <div className="rounded-xl border border-purple/25 bg-purple/5 px-3.5 py-2.5 text-xs text-secondary">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-purple">
              Recruiter Note:{" "}
            </span>
            {candidate.recruiter_notes}
          </div>
        ) : null}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-hairline pt-3.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
          {rankLabel}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "shortlisted" ? (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => onDecision(candidate, "PENDING")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 font-mono text-[11px] font-semibold text-secondary transition-colors hover:border-flag/40 hover:text-flag disabled:opacity-50"
            >
              {isMutating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              <span>Remove from Shortlist</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => onDecision(candidate, "SHORTLISTED")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-verified/40 bg-verified/15 px-3.5 font-mono text-[11px] font-bold text-verified transition-colors hover:bg-verified hover:text-white disabled:opacity-50"
            >
              {isMutating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              )}
              <span>Shortlist</span>
            </button>
          )}

          <Link
            href={dossierHref}
            className="group saas-btn-orange h-9 px-4 text-xs"
          >
            <span>Inspect Full Dossier</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
              strokeWidth={2}
            />
          </Link>
        </div>
      </div>
    </article>
  );
}

function VerifiedShortlistView({
  candidates,
  isLoading,
  error,
  onRetry,
  mutatingIds,
  onDecision,
  policyTrigger,
}: {
  candidates: CandidateSuitability[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  mutatingIds: Record<string, boolean>;
  onDecision: (
    candidate: CandidateSuitability,
    decision: RecruiterDecision
  ) => void;
  policyTrigger?: React.ReactNode;
}) {
  const shortlisted = React.useMemo(
    () =>
      candidates
        .filter((c) => c.recruiter_decision === "SHORTLISTED")
        .sort((a, b) => b.suitability_score - a.suitability_score),
    [candidates]
  );

  const recommended = React.useMemo(
    () =>
      candidates
        .filter(
          (c) =>
            (c.recruiter_decision ?? "PENDING") === "PENDING" &&
            (c.authenticity_score >= 80 || c.verified_skill_count > 0)
        )
        .sort((a, b) => b.suitability_score - a.suitability_score),
    [candidates]
  );

  return (
    <div className="w-full space-y-8">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-7"
      >
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                <BadgeCheck className="h-3 w-3" strokeWidth={2} />
                <span>RECRUITER SHORTLIST PIPELINE</span>
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8] tabular-nums">
                {isLoading
                  ? "…"
                  : `${shortlisted.length} SHORTLISTED · ${recommended.length} AI RECOMMENDED`}
              </span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Verified Shortlist
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Manage your persistent hiring shortlist and promote AI-recommended
              candidates with verified commit proofs in one click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {policyTrigger}
            <Link
              href="/recruiter"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.07] px-4 font-mono text-[11px] font-semibold text-white transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12]"
            >
              <Users className="h-3.5 w-3.5 text-[#C4B5FD]" strokeWidth={2} />
              <span>Full Talent Ledger</span>
            </Link>
          </div>
        </div>
      </motion.header>

      {error ? (
        <ErrorBanner
          title="Verified Shortlist Unavailable"
          message={error}
          onRetry={onRetry}
        />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <LoadingSkeleton variant="card" rows={4} />
          <LoadingSkeleton variant="card" rows={4} />
          <LoadingSkeleton variant="card" rows={4} />
          <LoadingSkeleton variant="card" rows={4} />
        </div>
      ) : (
        <>
          {/* Primary Section: Your Shortlisted Candidates */}
          <section aria-label="Your Shortlisted Candidates" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-verified/15 text-verified">
                  <BadgeCheck className="h-4 w-4" strokeWidth={2} />
                </span>
                <h2 className="font-display text-xl font-extrabold text-primary">
                  Your Shortlisted Candidates
                </h2>
              </div>
              <span className="rounded-full border border-verified/35 bg-verified/10 px-3 py-0.5 font-mono text-[11px] font-bold text-verified tabular-nums">
                {shortlisted.length}
              </span>
            </div>

            {shortlisted.length === 0 ? (
              <EmptyState
                icon={BadgeCheck}
                eyebrow="YOUR SHORTLIST IS EMPTY"
                title="No candidates shortlisted yet."
                description="Use '+ Shortlist' on any AI-recommended candidate below or shortlist directly from the Talent Ledger or Candidate Dossier."
              />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {shortlisted.map((candidate, idx) => (
                  <ShortlistCandidateCard
                    key={candidate.candidate_id}
                    candidate={candidate}
                    rankLabel={`Shortlisted #${idx + 1} · ${candidate.dataset_source}`}
                    mode="shortlisted"
                    isMutating={Boolean(mutatingIds[candidate.candidate_id])}
                    onDecision={onDecision}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Secondary Section: AI-Recommended Candidates to Shortlist */}
          <section
            aria-label="AI-Recommended Candidates to Shortlist"
            className="space-y-4 border-t border-hairline pt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-purple/10 text-purple">
                  <Sparkles className="h-4 w-4" strokeWidth={2} />
                </span>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-primary">
                    AI-Recommended Candidates to Shortlist
                  </h2>
                  <p className="text-xs text-muted">
                    Undecided high-trust candidates with authenticity ≥ 80% or
                    verified skill proofs
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-purple/30 bg-purple/10 px-3 py-0.5 font-mono text-[11px] font-bold text-purple tabular-nums">
                {recommended.length}
              </span>
            </div>

            {recommended.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                eyebrow="NO PENDING RECOMMENDATIONS"
                title="No pending high-trust recommendations remaining."
                description="All qualifying high-trust candidates have already been reviewed or shortlisted."
                action={
                  <Link
                    href="/recruiter"
                    className="saas-btn-orange px-4 py-2 text-xs"
                  >
                    <span>Review Talent Ledger</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {recommended.map((candidate, idx) => (
                  <ShortlistCandidateCard
                    key={candidate.candidate_id}
                    candidate={candidate}
                    rankLabel={`AI Pick #${idx + 1} · ${candidate.dataset_source}`}
                    mode="recommended"
                    isMutating={Boolean(mutatingIds[candidate.candidate_id])}
                    onDecision={onDecision}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function HiringAnalyticsView({
  candidates,
  isLoading,
  error,
  onRetry,
  policyTrigger,
}: {
  candidates: CandidateSuitability[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  policyTrigger?: React.ReactNode;
}) {
  const analytics = React.useMemo(() => {
    const total = candidates.length;
    if (total === 0) {
      return {
        total: 0,
        verifiedTalentRate: 0,
        avgAuthenticity: 0,
        avgSuitability: 0,
        topProvenSkill: "—",
        topProvenCount: 0,
        skillBars: [] as Array<{ skill: string; count: number; pct: number }>,
        pipelineStages: [] as Array<{
          id: string;
          label: string;
          tone: "claim" | "verified" | "purple" | "flag";
          items: CandidateSuitability[];
          pct: number;
        }>,
        tiers: [
          {
            id: "high",
            label: "Verified & High-Trust (≥ 85%)",
            tone: "verified" as const,
            items: [] as CandidateSuitability[],
            pct: 0,
          },
          {
            id: "review",
            label: "Needs Review (65–84%)",
            tone: "claim" as const,
            items: [] as CandidateSuitability[],
            pct: 0,
          },
          {
            id: "flagged",
            label: "Flagged / Low Proof (< 65%)",
            tone: "flag" as const,
            items: [] as CandidateSuitability[],
            pct: 0,
          },
        ],
      };
    }

    const verifiedCandidates = candidates.filter(
      (c) => c.verified_skill_count > 0
    ).length;
    const verifiedTalentRate = Math.round((verifiedCandidates / total) * 100);
    const avgAuthenticity =
      candidates.reduce((sum, c) => sum + c.authenticity_score, 0) / total;
    const avgSuitability =
      candidates.reduce((sum, c) => sum + c.suitability_score, 0) / total;

    const skillCounts = new Map<string, number>();
    for (const c of candidates) {
      const seenForCandidate = new Set<string>();
      for (const s of c.strengths) {
        const clean = s.trim();
        if (!clean || seenForCandidate.has(clean.toLowerCase())) continue;
        seenForCandidate.add(clean.toLowerCase());
        skillCounts.set(clean, (skillCounts.get(clean) ?? 0) + 1);
      }
    }

    const sortedSkills = Array.from(skillCounts.entries())
      .map(([skill, count]) => ({
        skill,
        count,
        pct: Math.round((count / total) * 100),
      }))
      .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));

    const highTrust = candidates
      .filter((c) => c.authenticity_score >= 85)
      .sort((a, b) => b.authenticity_score - a.authenticity_score);
    const needsReview = candidates
      .filter(
        (c) => c.authenticity_score >= 65 && c.authenticity_score < 85
      )
      .sort((a, b) => b.authenticity_score - a.authenticity_score);
    const lowProof = candidates
      .filter((c) => c.authenticity_score < 65)
      .sort((a, b) => a.authenticity_score - b.authenticity_score);

    const humanReviewStage = candidates.filter((c) => c.needs_human_review);
    const shortlistedStage = candidates.filter(
      (c) => c.recruiter_decision === "SHORTLISTED"
    );
    const pendingStage = candidates.filter(
      (c) =>
        (c.recruiter_decision ?? "PENDING") === "PENDING" &&
        !c.needs_human_review
    );
    const rejectedStage = candidates.filter(
      (c) => c.recruiter_decision === "REJECTED"
    );

    return {
      total,
      verifiedTalentRate,
      avgAuthenticity,
      avgSuitability,
      topProvenSkill: sortedSkills[0]?.skill ?? "Pending Proofs",
      topProvenCount: sortedSkills[0]?.count ?? 0,
      skillBars: sortedSkills.slice(0, 8),
      pipelineStages: [
        {
          id: "human_review",
          label: "Needs Human Review",
          tone: "claim" as const,
          items: humanReviewStage,
          pct: Math.round((humanReviewStage.length / total) * 100),
        },
        {
          id: "shortlisted",
          label: "Shortlisted",
          tone: "verified" as const,
          items: shortlistedStage,
          pct: Math.round((shortlistedStage.length / total) * 100),
        },
        {
          id: "pending",
          label: "Pending Review",
          tone: "purple" as const,
          items: pendingStage,
          pct: Math.round((pendingStage.length / total) * 100),
        },
        {
          id: "rejected",
          label: "Rejected / Removed",
          tone: "flag" as const,
          items: rejectedStage,
          pct: Math.round((rejectedStage.length / total) * 100),
        },
      ],
      tiers: [
        {
          id: "high",
          label: "Verified & High-Trust (≥ 85%)",
          tone: "verified" as const,
          items: highTrust,
          pct: Math.round((highTrust.length / total) * 100),
        },
        {
          id: "review",
          label: "Needs Review (65–84%)",
          tone: "claim" as const,
          items: needsReview,
          pct: Math.round((needsReview.length / total) * 100),
        },
        {
          id: "flagged",
          label: "Flagged / Low Proof (< 65%)",
          tone: "flag" as const,
          items: lowProof,
          pct: Math.round((lowProof.length / total) * 100),
        },
      ],
    };
  }, [candidates]);

  const maxSkillCount = Math.max(
    1,
    analytics.skillBars[0]?.count ?? 1
  );

  return (
    <div className="w-full space-y-6">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-7"
      >
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                <BarChart3 className="h-3 w-3" strokeWidth={2} />
                <span>TALENT POOL TELEMETRY</span>
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8] tabular-nums">
                {isLoading ? "…" : `${analytics.total} INDEXED CANDIDATES`}
              </span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Hiring Analytics
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Live talent-pool intelligence computed from verified candidate proof
              records, authenticity scores, and trust tiers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {policyTrigger}
            <Link
              href="/recruiter?tab=shortlist"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5C1C] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12]"
            >
              <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2} />
              <span>View Verified Shortlist</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          </div>
        </div>
      </motion.header>

      {error ? (
        <ErrorBanner
          title="Hiring Analytics Unavailable"
          message={error}
          onRetry={onRetry}
        />
      ) : isLoading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <LoadingSkeleton variant="card" rows={2} />
            <LoadingSkeleton variant="card" rows={2} />
            <LoadingSkeleton variant="card" rows={2} />
            <LoadingSkeleton variant="card" rows={2} />
          </div>
          <LoadingSkeleton variant="card" rows={5} />
        </div>
      ) : analytics.total === 0 ? (
        <EmptyState
          icon={BarChart3}
          eyebrow="ANALYTICS EMPTY"
          title="No candidate records loaded for analytics."
          description="Ingest candidate resumes or clear filters in Talent Ledger to generate live talent-pool analytics."
          action={
            <Link href="/recruiter" className="saas-btn-orange px-4 py-2 text-xs">
              <span>Return to Talent Ledger</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          }
        />
      ) : (
        <>
          {/* 4 Analytics KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="saas-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Verified Talent Rate
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-verified/10 text-verified">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-verified tabular-nums">
                {analytics.verifiedTalentRate}%
              </div>
              <p className="mt-0.5 text-[11px] text-muted">
                Candidates with ≥ 1 proven skill
              </p>
            </div>

            <div className="saas-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Avg Authenticity
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-purple/10 text-purple">
                  <Award className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-primary tabular-nums">
                {analytics.avgAuthenticity.toFixed(1)}%
              </div>
              <p className="mt-0.5 text-[11px] text-muted">
                Pool-wide interrogation trust
              </p>
            </div>

            <div className="saas-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Avg Suitability
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange">
                  <TrendingUp className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-brand-orange tabular-nums">
                {analytics.avgSuitability.toFixed(1)}
                <span className="text-xs font-normal text-muted">/100</span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted">
                {(analytics.avgSuitability / 20).toFixed(1)} / 5.0 normalized
              </p>
            </div>

            <div className="saas-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Top Proven Skill
                </span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-purple/10 text-purple">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </div>
              <div className="mt-2 truncate font-display text-xl font-extrabold text-primary">
                {analytics.topProvenSkill}
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">
                {analytics.topProvenCount > 0
                  ? `Verified in ${analytics.topProvenCount} candidate${
                      analytics.topProvenCount === 1 ? "" : "s"
                    }`
                  : "Awaiting verified skill proofs"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            {/* Top Verified Skills Across Talent Pool */}
            <section className="saas-card overflow-hidden">
              <div className="border-b border-hairline bg-surface px-5 py-4">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                  SKILL DISTRIBUTION
                </span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-primary">
                  Top Verified Skills Across Talent Pool
                </h2>
              </div>

              <div className="p-5">
                {analytics.skillBars.length === 0 ? (
                  <p className="py-6 text-center font-mono text-xs text-muted">
                    No verified strengths recorded across current candidates
                    yet.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {analytics.skillBars.map((bar, idx) => {
                      const widthPct = Math.round(
                        (bar.count / maxSkillCount) * 100
                      );
                      return (
                        <div key={bar.skill} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-display font-bold text-primary">
                              {bar.skill}
                            </span>
                            <span className="font-mono text-[11px] text-muted tabular-nums">
                              <strong className="text-primary">
                                {bar.count}
                              </strong>{" "}
                              candidate{bar.count === 1 ? "" : "s"} ({bar.pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-subtle">
                            <motion.div
                              initial={{ width: "0%" }}
                              whileInView={{ width: `${widthPct}%` }}
                              viewport={{ once: true }}
                              transition={{
                                duration: 0.55,
                                delay: idx * 0.04,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="h-full rounded-full bg-gradient-to-r from-[#6D28D9] to-[#059669]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Candidate Trust Tiers */}
            <section className="saas-card overflow-hidden">
              <div className="border-b border-hairline bg-surface px-5 py-4">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                  AUTHENTICITY COHORTS
                </span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-primary">
                  Candidate Trust Tiers
                </h2>
              </div>

              <div className="divide-y divide-hairline">
                {analytics.tiers.map((tier) => {
                  const barColor =
                    tier.tone === "verified"
                      ? "bg-verified"
                      : tier.tone === "claim"
                      ? "bg-claim"
                      : "bg-flag";
                  const badgeTone =
                    tier.tone === "verified"
                      ? "border-verified/35 bg-verified/10 text-verified"
                      : tier.tone === "claim"
                      ? "border-claim/35 bg-claim/10 text-claim"
                      : "border-flag/35 bg-flag/10 text-flag";

                  return (
                    <div key={tier.id} className="space-y-3 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {tier.tone === "verified" ? (
                            <CheckCircle2
                              className="h-4 w-4 text-verified"
                              strokeWidth={2}
                            />
                          ) : (
                            <ShieldAlert
                              className={`h-4 w-4 ${
                                tier.tone === "claim"
                                  ? "text-claim"
                                  : "text-flag"
                              }`}
                              strokeWidth={2}
                            />
                          )}
                          <span className="font-display text-sm font-bold text-primary">
                            {tier.label}
                          </span>
                        </div>

                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${badgeTone}`}
                        >
                          {tier.items.length} ({tier.pct}%)
                        </span>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-subtle">
                        <motion.div
                          initial={{ width: "0%" }}
                          whileInView={{ width: `${tier.pct}%` }}
                          viewport={{ once: true }}
                          transition={{
                            duration: 0.55,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className={`h-full rounded-full ${barColor}`}
                        />
                      </div>

                      {tier.items.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {tier.items.slice(0, 6).map((candidate) => (
                            <Link
                              key={candidate.candidate_id}
                              href={`/recruiter/${encodeURIComponent(
                                candidate.candidate_id
                              )}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-primary transition-colors hover:border-purple/40 hover:text-purple"
                            >
                              <span>{candidate.name}</span>
                              <span className="text-muted tabular-nums">
                                {candidate.authenticity_score.toFixed(0)}%
                              </span>
                            </Link>
                          ))}
                          {tier.items.length > 6 ? (
                            <span className="inline-flex items-center px-2 py-1 font-mono text-[10px] text-muted">
                              +{tier.items.length - 6} more
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <p className="font-mono text-[11px] text-muted">
                          No candidates currently in this trust tier.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Recruiter Pipeline Status Card */}
          <section className="saas-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-5 py-4">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                  HIRING WORKFLOW SYNC
                </span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-primary">
                  Recruiter Pipeline Status
                </h2>
              </div>
              <Link
                href="/recruiter"
                className="inline-flex items-center gap-1 rounded-full border border-hairline bg-elevated px-3 py-1 font-mono text-[11px] font-semibold text-purple hover:border-purple/40"
              >
                <span>Open Ledger</span>
                <ArrowRight className="h-3 w-3" strokeWidth={2} />
              </Link>
            </div>

            <div className="grid grid-cols-1 divide-y divide-hairline sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
              {analytics.pipelineStages.map((stage) => {
                const barClass =
                  stage.tone === "claim"
                    ? "bg-claim"
                    : stage.tone === "verified"
                    ? "bg-verified"
                    : stage.tone === "purple"
                    ? "bg-purple"
                    : "bg-flag";
                const textClass =
                  stage.tone === "claim"
                    ? "text-claim"
                    : stage.tone === "verified"
                    ? "text-verified"
                    : stage.tone === "purple"
                    ? "text-purple"
                    : "text-flag";
                const StageIcon =
                  stage.tone === "claim"
                    ? AlertTriangle
                    : stage.tone === "verified"
                    ? BadgeCheck
                    : stage.tone === "purple"
                    ? Clock3
                    : Trash2;

                return (
                  <div key={stage.id} className="space-y-3 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
                        {stage.label}
                      </span>
                      <StageIcon
                        className={`h-4 w-4 ${textClass}`}
                        strokeWidth={2}
                      />
                    </div>

                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className={`text-2xl font-bold ${textClass}`}>
                        {stage.items.length}
                      </span>
                      <span className="text-xs text-muted">
                        ({stage.pct}%)
                      </span>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <motion.div
                        initial={{ width: "0%" }}
                        whileInView={{ width: `${stage.pct}%` }}
                        viewport={{ once: true }}
                        transition={{
                          duration: 0.55,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className={`h-full rounded-full ${barClass}`}
                      />
                    </div>

                    {stage.items.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {stage.items.slice(0, 3).map((candidate) => (
                          <Link
                            key={candidate.candidate_id}
                            href={`/recruiter/${encodeURIComponent(
                              candidate.candidate_id
                            )}`}
                            className="rounded-full border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-primary hover:border-purple/40 hover:text-purple"
                          >
                            {candidate.name}
                          </Link>
                        ))}
                        {stage.items.length > 3 ? (
                          <span className="px-1 font-mono text-[10px] text-muted">
                            +{stage.items.length - 3}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <p className="font-mono text-[10px] text-muted">
                        0 candidates in stage
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function RecruiterWorkspace() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const activeTab =
    tab === "shortlist"
      ? "shortlist"
      : tab === "analytics"
      ? "analytics"
      : "ledger";

  const [uiFilters, setUiFilters] = React.useState<TruthFilterState>(
    DEFAULT_TRUTH_FILTERS
  );
  const [committedFilters, setCommittedFilters] =
    React.useState<TruthFilterState>(DEFAULT_TRUTH_FILTERS);
  const [drives, setDrives] = React.useState<JobDrive[]>([]);
  const [drivesLoaded, setDrivesLoaded] = React.useState(false);
  const [selectedDriveId, setSelectedDriveId] = React.useState<string | null>(
    () => searchParams.get("drive_id")?.trim() || null
  );
  const [createDriveOpen, setCreateDriveOpen] = React.useState(false);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);
  const [togglingDriveId, setTogglingDriveId] = React.useState<string | null>(
    null
  );
  const [candidates, setCandidates] = React.useState<CandidateSuitability[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [mutatingIds, setMutatingIds] = React.useState<Record<string, boolean>>(
    {}
  );
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<DecisionFeedback | null>(null);
  const [auditPolicy, setAuditPolicy] = React.useState<AuditPolicy | null>(null);
  const [isLoadingPolicy, setIsLoadingPolicy] = React.useState(true);
  const [policyDrawerOpen, setPolicyDrawerOpen] = React.useState(false);
  const [flaggedIntegrityOnly, setFlaggedIntegrityOnly] = React.useState(false);

  const debounceRef = React.useRef<number | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const showFeedback = React.useCallback(
    (next: Omit<DecisionFeedback, "id">) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = Date.now();
      setFeedback({ ...next, id });
      toastTimerRef.current = window.setTimeout(() => {
        setFeedback((curr) => (curr?.id === id ? null : curr));
      }, 6500);
    },
    []
  );

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    listDrives(controller.signal)
      .then((driveList) => {
        if (!active) return;
        setDrives(driveList);
        setDrivesLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setDrivesLoaded(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadNonce]);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getAuditPolicy(undefined, selectedDriveId, controller.signal)
      .then((policyData) => {
        if (!active) return;
        setAuditPolicy(policyData);
        setIsLoadingPolicy(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setIsLoadingPolicy(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedDriveId]);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getCandidates(
      {
        search: committedFilters.search.trim() || undefined,
        skill: committedFilters.skill.trim() || undefined,
        min_score:
          committedFilters.minScore > 0 ? committedFilters.minScore : undefined,
        min_authenticity:
          committedFilters.minAuthenticity > 0
            ? committedFilters.minAuthenticity
            : undefined,
        drive_id: selectedDriveId ?? undefined,
        limit: 100,
      },
      controller.signal
    )
      .then((data) => {
        if (!active) return;
        setCandidates(data);
        setError(null);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCandidates([]);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to query candidate records from SkillProof API."
        );
        setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [committedFilters, selectedDriveId, reloadNonce]);

  const handleFiltersChange = React.useCallback(
    (next: TruthFilterState) => {
      const serverChanged =
        next.search !== uiFilters.search ||
        next.skill !== uiFilters.skill ||
        next.minScore !== uiFilters.minScore ||
        next.minAuthenticity !== uiFilters.minAuthenticity;

      setUiFilters(next);
      if (!serverChanged) return;

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      debounceRef.current = window.setTimeout(() => {
        setIsLoading(true);
        setError(null);
        setCommittedFilters(next);
      }, 240);
    },
    [uiFilters]
  );

  const handleReset = React.useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setUiFilters(DEFAULT_TRUTH_FILTERS);
    setFlaggedIntegrityOnly(false);
    setIsLoading(true);
    setError(null);
    setCommittedFilters(DEFAULT_TRUTH_FILTERS);
  }, []);

  const handleRetry = React.useCallback(() => {
    setIsLoading(true);
    setError(null);
    setReloadNonce((n) => n + 1);
  }, []);

  const handleDecision = React.useCallback(
    async (
      candidate: CandidateSuitability,
      nextDecision: RecruiterDecision,
      options?: { isUndo?: boolean }
    ) => {
      const targetId = candidate.candidate_id;
      const snapshot = {
        recruiter_decision: candidate.recruiter_decision ?? "PENDING",
        recruiter_notes: candidate.recruiter_notes ?? null,
        reviewed_at: candidate.reviewed_at ?? null,
        needs_human_review: Boolean(candidate.needs_human_review),
      };

      setActionError(null);
      setMutatingIds((prev) => ({ ...prev, [targetId]: true }));

      // Optimistic UI update
      setCandidates((prev) =>
        prev.map((c) =>
          c.candidate_id === targetId
            ? {
                ...c,
                recruiter_decision: nextDecision,
                reviewed_at:
                  nextDecision === "PENDING" ? null : new Date().toISOString(),
                needs_human_review:
                  nextDecision === "PENDING" ? c.needs_human_review : false,
              }
            : c
        )
      );

      try {
        const targetDriveId =
          selectedDriveId ?? candidate.applied_drive_id ?? null;
        if (targetDriveId) {
          const appRes = await updateDriveApplication(
            targetDriveId,
            targetId,
            {
              status: mapDecisionToApplicationStatus(nextDecision),
            }
          );
          setCandidates((prev) =>
            prev.map((c) =>
              c.candidate_id === targetId
                ? {
                    ...c,
                    recruiter_decision: nextDecision,
                    application_status: appRes.status,
                    recruiter_notes: appRes.recruiter_notes,
                    reviewed_at:
                      nextDecision === "PENDING"
                        ? null
                        : new Date().toISOString(),
                    needs_human_review:
                      nextDecision === "PENDING" ? c.needs_human_review : false,
                  }
                : c
            )
          );
          setReloadNonce((n) => n + 1);
        } else {
          const res = await updateCandidateDecision(targetId, nextDecision);
          setCandidates((prev) =>
            prev.map((c) =>
              c.candidate_id === targetId
                ? {
                    ...c,
                    recruiter_decision: res.recruiter_decision,
                    recruiter_notes: res.recruiter_notes,
                    reviewed_at: res.reviewed_at,
                    needs_human_review: res.needs_human_review,
                  }
                : c
            )
          );
        }

        const verb =
          nextDecision === "SHORTLISTED"
            ? "shortlisted"
            : nextDecision === "REJECTED"
            ? "moved to Rejected / Removed"
            : "restored to Pending";

        showFeedback({
          candidateId: targetId,
          candidateName: candidate.name,
          message: options?.isUndo
            ? `Reverted ${candidate.name} to ${nextDecision}.`
            : `${candidate.name} ${verb}.`,
          tone:
            nextDecision === "SHORTLISTED"
              ? "success"
              : nextDecision === "REJECTED"
              ? "danger"
              : "neutral",
          undoDecision: options?.isUndo
            ? undefined
            : snapshot.recruiter_decision,
          undoNotes: snapshot.recruiter_notes,
        });
      } catch (err) {
        // Roll back optimistic state on error
        setCandidates((prev) =>
          prev.map((c) =>
            c.candidate_id === targetId ? { ...c, ...snapshot } : c
          )
        );
        setActionError(
          err instanceof Error
            ? err.message
            : `Failed to update hiring decision for ${candidate.name}.`
        );
      } finally {
        setMutatingIds((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
      }
    },
    [selectedDriveId, showFeedback]
  );

  const handleSelectDrive = React.useCallback((nextDriveId: string | null) => {
    setIsLoading(true);
    setIsLoadingPolicy(true);
    setError(null);
    setSelectedDriveId(nextDriveId);
  }, []);

  const handleCopyInviteCode = React.useCallback(
    (code: string) => {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        void navigator.clipboard.writeText(code).catch(() => {});
      }
      setCopiedCode(code);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCode((curr) => (curr === code ? null : curr));
      }, 2000);
      showFeedback({
        candidateId: "invite",
        candidateName: code,
        message: `Invite code ${code} copied to clipboard.`,
        tone: "success",
      });
    },
    [showFeedback]
  );

  const handleToggleDriveActive = React.useCallback(
    async (drive: JobDrive) => {
      setTogglingDriveId(drive.id);
      setActionError(null);
      try {
        const updated = await updateDrive(drive.id, {
          is_active: !drive.is_active,
        });
        setDrives((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d))
        );
        showFeedback({
          candidateId: updated.id,
          candidateName: updated.title,
          message: updated.is_active
            ? `Reopened drive "${updated.title}".`
            : `Paused drive "${updated.title}".`,
          tone: "neutral",
        });
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Unable to update drive status."
        );
      } finally {
        setTogglingDriveId(null);
      }
    },
    [showFeedback]
  );

  const handleDriveCreated = React.useCallback(
    (created: JobDrive) => {
      setDrives((prev) => [created, ...prev]);
      setIsLoading(true);
      setSelectedDriveId(created.id);
      setReloadNonce((n) => n + 1);
      showFeedback({
        candidateId: created.id,
        candidateName: created.title,
        message: `Created "${created.title}" · Invite Code: ${created.invite_code}`,
        tone: "success",
      });
    },
    [showFeedback]
  );

  const selectedDrive = React.useMemo(
    () => drives.find((d) => d.id === selectedDriveId) ?? null,
    [drives, selectedDriveId]
  );

  const handleUndoFeedback = React.useCallback(() => {
    if (!feedback?.undoDecision) return;
    const candidate = candidates.find(
      (c) => c.candidate_id === feedback.candidateId
    );
    if (!candidate) {
      setFeedback(null);
      return;
    }
    const targetDecision = feedback.undoDecision;
    setFeedback(null);
    void handleDecision(candidate, targetDecision, { isUndo: true });
  }, [feedback, candidates, handleDecision]);

  const handleDeleteCandidate = React.useCallback(
    async (candidate: CandidateSuitability) => {
      const targetId = candidate.candidate_id;
      setActionError(null);
      setMutatingIds((prev) => ({ ...prev, [targetId]: true }));

      try {
        await deleteCandidateRecord(targetId);
        setCandidates((prev) =>
          prev.filter((c) => c.candidate_id !== targetId)
        );
        showFeedback({
          candidateId: targetId,
          candidateName: candidate.name,
          message: `Permanently deleted ${candidate.name} (${targetId}).`,
          tone: "danger",
        });
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : `Failed to delete candidate ${candidate.name}.`
        );
      } finally {
        setMutatingIds((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
      }
    },
    [showFeedback]
  );

  const pipelineCounts = React.useMemo<PipelineCounts>(() => {
    let active = 0;
    let humanReview = 0;
    let shortlisted = 0;
    let rejected = 0;
    for (const c of candidates) {
      if (c.recruiter_decision === "REJECTED") {
        rejected += 1;
      } else {
        active += 1;
      }
      if (c.needs_human_review) humanReview += 1;
      if (c.recruiter_decision === "SHORTLISTED") shortlisted += 1;
    }
    return { active, humanReview, shortlisted, rejected };
  }, [candidates]);

  const stageCandidates = React.useMemo(() => {
    switch (uiFilters.pipelineStage) {
      case "human_review":
        return candidates.filter((c) => c.needs_human_review);
      case "shortlisted":
        return candidates.filter(
          (c) => c.recruiter_decision === "SHORTLISTED"
        );
      case "rejected":
        return candidates.filter((c) => c.recruiter_decision === "REJECTED");
      case "active":
      default:
        return candidates.filter((c) => c.recruiter_decision !== "REJECTED");
    }
  }, [candidates, uiFilters.pipelineStage]);

  const flaggedIntegrityTotal = React.useMemo(
    () => candidates.filter(isFlaggedIntegrity).length,
    [candidates]
  );

  const flaggedIntegrityInStage = React.useMemo(
    () => stageCandidates.filter(isFlaggedIntegrity).length,
    [stageCandidates]
  );

  const ledgerCandidates = React.useMemo(() => {
    if (!flaggedIntegrityOnly) return stageCandidates;
    return stageCandidates.filter(isFlaggedIntegrity);
  }, [stageCandidates, flaggedIntegrityOnly]);

  const hasActiveUiFilters =
    uiFilters.search.trim() !== "" ||
    uiFilters.skill.trim() !== "" ||
    uiFilters.minScore > 0 ||
    uiFilters.minAuthenticity > 0 ||
    uiFilters.pipelineStage !== "active" ||
    flaggedIntegrityOnly;

  const hasActiveCommittedFilters =
    committedFilters.search.trim() !== "" ||
    committedFilters.skill.trim() !== "" ||
    committedFilters.minScore > 0 ||
    committedFilters.minAuthenticity > 0 ||
    uiFilters.pipelineStage !== "active" ||
    flaggedIntegrityOnly;

  const portfolioKpis = React.useMemo(() => {
    const activePool = candidates.filter(
      (c) => c.recruiter_decision !== "REJECTED"
    );
    const total = activePool.length;
    const verifiedPool = activePool.filter(
      (c) => c.verified_skill_count > 0
    ).length;
    const highAuthCount = activePool.filter(
      (c) => c.authenticity_score >= 90
    ).length;
    const avgSuitability =
      total > 0
        ? activePool.reduce((acc, c) => acc + c.suitability_score, 0) / total
        : 0;
    return {
      total,
      verifiedPool,
      highAuthCount,
      avgSuitability,
    };
  }, [candidates]);

  const feedbackBanner = (
    <AnimatePresence>
      {actionError ? (
        <motion.div
          key="recruiter-action-error"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className="mb-4"
        >
          <ErrorBanner
            title="Decision Update Failed"
            message={actionError}
            onRetry={() => setActionError(null)}
            retryLabel="Dismiss"
          />
        </motion.div>
      ) : null}

      {feedback ? (
        <motion.div
          key={`toast-${feedback.id}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-hairline bg-elevated px-4 py-3 shadow-2xl"
        >
          <span
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
              feedback.tone === "success"
                ? "bg-verified/15 text-verified"
                : feedback.tone === "danger"
                ? "bg-flag/15 text-flag"
                : "bg-purple/15 text-purple"
            }`}
          >
            {feedback.tone === "success" ? (
              <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
            ) : feedback.tone === "danger" ? (
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            )}
          </span>
          <span className="text-xs font-semibold text-primary">
            {feedback.message}
          </span>
          {feedback.undoDecision ? (
            <button
              type="button"
              onClick={handleUndoFeedback}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-purple/30 bg-purple/10 px-2.5 py-1 font-mono text-[10px] font-bold text-purple hover:bg-purple hover:text-white"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={2} />
              <span>Undo</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded-full p-1 text-muted hover:text-primary"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  const handlePolicySaved = React.useCallback(
    (updated: AuditPolicy) => {
      setAuditPolicy(updated);
      setReloadNonce((n) => n + 1);
      showFeedback({
        candidateId: "policy",
        candidateName: updated.policy_name,
        message: `Audit Policy saved: ${updated.base_question_count} Qs / ${updated.duration_minutes}m (${updated.policy_name}).`,
        tone: "success",
      });
    },
    [showFeedback]
  );

  const policyButton = (
    <button
      type="button"
      onClick={() => setPolicyDrawerOpen(true)}
      className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.07] px-3.5 font-mono text-[11px] font-semibold text-[#E9E2F8] transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12] hover:text-white"
    >
      <SlidersHorizontal className="h-3.5 w-3.5 text-[#C4B5FD]" strokeWidth={2} />
      <span className="tabular-nums">
        Audit Policy ·{" "}
        {auditPolicy
          ? `${auditPolicy.base_question_count} Qs / ${auditPolicy.duration_minutes}m`
          : isLoadingPolicy
          ? "Loading…"
          : "8 Qs / 15m"}
      </span>
    </button>
  );

  const policyDrawer = (
    <AuditPolicyDrawer
      open={policyDrawerOpen}
      policy={auditPolicy}
      isLoadingPolicy={isLoadingPolicy}
      selectedDrive={selectedDrive}
      onClose={() => setPolicyDrawerOpen(false)}
      onSaved={handlePolicySaved}
    />
  );

  const drivesBar = (
    <HiringDrivesCommandBar
      drives={drives}
      drivesLoaded={drivesLoaded}
      selectedDriveId={selectedDriveId}
      copiedCode={copiedCode}
      togglingDriveId={togglingDriveId}
      onSelectDrive={handleSelectDrive}
      onCopyInviteCode={handleCopyInviteCode}
      onToggleDriveActive={(drive) => {
        void handleToggleDriveActive(drive);
      }}
      onOpenCreateModal={() => setCreateDriveOpen(true)}
    />
  );

  const createDriveModal = (
    <CreateHiringDriveModal
      open={createDriveOpen}
      onClose={() => setCreateDriveOpen(false)}
      onCreated={handleDriveCreated}
    />
  );

  if (activeTab === "shortlist") {
    return (
      <div className="w-full space-y-6">
        {feedbackBanner}
        {policyDrawer}
        {createDriveModal}
        {drivesBar}
        <VerifiedShortlistView
          candidates={candidates}
          isLoading={isLoading}
          error={error}
          onRetry={handleRetry}
          mutatingIds={mutatingIds}
          onDecision={(candidate, decision) => {
            void handleDecision(candidate, decision);
          }}
          policyTrigger={policyButton}
        />
      </div>
    );
  }

  if (activeTab === "analytics") {
    return (
      <div className="w-full space-y-6">
        {feedbackBanner}
        {policyDrawer}
        {createDriveModal}
        {drivesBar}
        <HiringAnalyticsView
          candidates={candidates}
          isLoading={isLoading}
          error={error}
          onRetry={handleRetry}
          policyTrigger={policyButton}
        />
      </div>
    );
  }

  const showOnboardingNoDrives =
    drivesLoaded && drives.length === 0 && !isLoading && !error;
  const emptyInviteDrive = selectedDrive ?? drives[0] ?? null;
  const showEmptyDriveInviteCard =
    drivesLoaded &&
    drives.length > 0 &&
    !isLoading &&
    !error &&
    candidates.length === 0 &&
    !hasActiveCommittedFilters &&
    emptyInviteDrive !== null;

  return (
    <div className="w-full space-y-6">
      {feedbackBanner}
      {policyDrawer}
      {createDriveModal}
      {/* Executive Obsidian Studio Command Header */}
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#6D28D9]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 h-64 w-64 rounded-full bg-[#FF5C1C]/15 blur-3xl"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE] tabular-nums">
                STAGE 02 · TALENT SKILLS INTELLIGENCE
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-300">
                <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                <span>Audit-Only RBAC Mode</span>
              </span>
              {drivesLoaded ? (
                <span className="rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#E9E2F8] tabular-nums">
                  {drives.filter((d) => d.is_active).length} Active Drives
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Candidate Verification Ledger
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Separate commit-verified engineering proof from unsubstantiated
              resume claims, and inspect any candidate&rsquo;s 3D graph and
              interview replay.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {policyButton}
            <button
              type="button"
              onClick={() => setCreateDriveOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5C1C] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span>New Hiring Drive</span>
            </button>
          </div>
        </div>

        {/* Portfolio KPI Strip inside Obsidian Command Header */}
        <div className="relative mt-6 grid grid-cols-2 gap-3.5 border-t border-white/[0.10] pt-6 lg:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                Total Candidates
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#6D28D9]/25 text-[#C4B5FD]">
                <Users className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
              {isLoading ? "…" : portfolioKpis.total}
            </div>
            <p className="mt-0.5 text-[11px] text-[#9D91B8]">
              {drivesLoaded
                ? `${drives.length} ${drives.length === 1 ? "drive" : "drives"} · active scope`
                : "Matching active filter scope"}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                Verified Pool
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {isLoading ? "…" : portfolioKpis.verifiedPool}
            </div>
            <p className="mt-0.5 text-[11px] text-[#9D91B8]">
              Candidates with commit/live proofs
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                High-Authenticity (≥90%)
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FF5C1C]/20 text-[#FF7139]">
                <Award className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#FF7139] tabular-nums">
              {isLoading ? "…" : portfolioKpis.highAuthCount}
            </div>
            <p className="mt-0.5 text-[11px] text-[#9D91B8]">
              Trap-resilient engineers
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8]">
                Avg Suitability &amp; Flags
              </span>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#6D28D9]/25 text-[#C4B5FD]">
                <BarChart3 className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2 font-mono text-2xl font-bold text-white tabular-nums">
              <span>
                {isLoading
                  ? "…"
                  : `${portfolioKpis.avgSuitability.toFixed(1)}`}
              </span>
              <span className="text-xs font-normal text-[#9D91B8]">/100</span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9D91B8] tabular-nums">
              {flaggedIntegrityTotal > 0
                ? `${flaggedIntegrityTotal} integrity ${flaggedIntegrityTotal === 1 ? "flag" : "flags"} detected`
                : `${(portfolioKpis.avgSuitability / 20).toFixed(1)} / 5.0 · 0 integrity flags`}
            </p>
          </div>
        </div>
      </motion.header>

      {/* Multi-Tenant Hiring Drives Command Bar */}
      {drivesBar}

      {showOnboardingNoDrives ? (
        <section className="rounded-2xl border border-[#E8E2F4] bg-white p-8 text-center shadow-xs sm:p-10">
          <div className="mx-auto flex max-w-lg flex-col items-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#6D28D9]/25 bg-[#F9F7FD] text-[#6D28D9]">
              <Briefcase className="h-6 w-6" strokeWidth={1.75} />
            </span>
            <span className="mt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
              DAY-1 WORKSPACE READY
            </span>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-primary">
              Create your first Hiring Drive to start receiving verified candidates
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              Each Hiring Drive generates a unique invite code and isolates your
              candidate ledger, audit policy, and shortlist decisions.
            </p>
            <button
              type="button"
              onClick={() => setCreateDriveOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#FF5C1C] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              <span>Create Hiring Drive</span>
            </button>
          </div>
        </section>
      ) : showEmptyDriveInviteCard && emptyInviteDrive ? (
        <section className="rounded-2xl border border-[#E8E2F4] bg-white p-8 text-center shadow-xs sm:p-10">
          <div className="mx-auto flex max-w-lg flex-col items-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#6D28D9]/25 bg-[#F9F7FD] text-[#6D28D9]">
              <Users className="h-6 w-6" strokeWidth={1.75} />
            </span>
            <span className="mt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
              {emptyInviteDrive.title} · {emptyInviteDrive.company_name}
            </span>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-primary">
              Waiting for verified applicants
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              Share this invite code with candidates so they can apply directly
              from their Student Proof Portfolio.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#E8E2F4] bg-[#F9F7FD] px-5 py-3.5">
              <span className="font-mono text-xl font-extrabold tracking-widest text-[#6D28D9]">
                {emptyInviteDrive.invite_code}
              </span>
              <button
                type="button"
                onClick={() => handleCopyInviteCode(emptyInviteDrive.invite_code)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5C1C] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#E5490B]"
              >
                {copiedCode === emptyInviteDrive.invite_code ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                ) : (
                  <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                )}
                <span>
                  {copiedCode === emptyInviteDrive.invite_code
                    ? "Copied!"
                    : "Copy Invite Code"}
                </span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Truth Filter Command Bar */}
          <TruthFilterBar
            filters={uiFilters}
            onChange={handleFiltersChange}
            onReset={handleReset}
            resultCount={ledgerCandidates.length}
            pipelineCounts={pipelineCounts}
            isLoading={isLoading}
            hasActiveFilters={hasActiveUiFilters}
          />

          {/* Quick Proctoring Integrity Filter Strip */}
          {flaggedIntegrityTotal > 0 || flaggedIntegrityOnly ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E8E2F4] bg-white px-4 py-2.5 shadow-2xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
                  PROCTORING INTEGRITY
                </span>
                <button
                  type="button"
                  aria-pressed={flaggedIntegrityOnly}
                  onClick={() => setFlaggedIntegrityOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
                    flaggedIntegrityOnly
                      ? "border-[#DC2626] bg-[#DC2626] text-white shadow-xs"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Flagged Integrity</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      flaggedIntegrityOnly
                        ? "bg-white/20 text-white"
                        : "bg-white text-[#DC2626]"
                    }`}
                  >
                    {flaggedIntegrityInStage}
                  </span>
                </button>
              </div>

              {flaggedIntegrityOnly ? (
                <button
                  type="button"
                  onClick={() => setFlaggedIntegrityOnly(false)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-secondary hover:text-primary"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                  <span>Show all candidates</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Full-Width Candidate Verification Ledger */}
          <CandidateLedger
            candidates={ledgerCandidates}
            isLoading={isLoading}
            error={error}
            onRetry={handleRetry}
            hasActiveFilters={hasActiveCommittedFilters}
            onResetFilters={handleReset}
            pipelineStage={uiFilters.pipelineStage}
            mutatingIds={mutatingIds}
            onDecision={(candidate, decision) => {
              void handleDecision(candidate, decision);
            }}
            onDeleteCandidate={(candidate) => {
              void handleDeleteCandidate(candidate);
            }}
          />
        </>
      )}
    </div>
  );
}

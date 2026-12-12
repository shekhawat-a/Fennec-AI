"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileUp,
  GitBranch,
  Loader2,
  Network,
  Send,
  ShieldAlert,
  ShieldCheck,
  Video,
} from "lucide-react";
import {
  applyToDrive,
  getCandidateDetail,
  getCandidates,
  getSkillGap,
  getSkillGraph,
  listDrives,
  listMyApplications,
} from "@/lib/api";
import type {
  ApplicationStatus,
  CandidateDetailResponse,
  CandidateSuitability,
  GitHubVerifyResponse,
  JobApplication,
  JobDrive,
  ResumeUploadResponse,
  SkillGapResponse,
  SkillGapStatus,
  SkillGraphResponse,
  SkillStatus,
  VerifiedSkillItem,
} from "@/types/skillproof";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";
import { ResumeUploadPanel } from "@/components/student/ResumeUploadPanel";
import { GitHubVerifyBar } from "@/components/student/GitHubVerifyBar";
import { SkillGraphStage } from "@/components/student/SkillGraphStage";
import { SkillProofLedger } from "@/components/student/SkillProofLedger";
import { ResumeDossierPanel } from "@/components/student/ResumeDossierPanel";

interface LoadedPortfolio {
  candidateId: string;
  detail: CandidateDetailResponse;
  gap: SkillGapResponse;
  graph: SkillGraphResponse;
}

interface PortfolioError {
  candidateId: string;
  message: string;
}

interface InspectorSkillItem {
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

function buildInspectorSkills(
  detailSkills: VerifiedSkillItem[],
  gapSkills: SkillStatus[]
): InspectorSkillItem[] {
  const detailMap = new Map<string, VerifiedSkillItem>();
  for (const item of detailSkills) {
    detailMap.set(item.skill_name.trim().toLowerCase(), item);
  }

  const rows: InspectorSkillItem[] = [];
  const seen = new Set<string>();

  for (const gapItem of gapSkills) {
    const key = gapItem.skill.trim().toLowerCase();
    seen.add(key);
    const detailItem = detailMap.get(key);
    rows.push({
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
    rows.push({
      skillName: detailItem.skill_name,
      category: detailItem.category,
      score: detailItem.score,
      status: detailItem.is_verified
        ? detailItem.score >= 3.5
          ? "verified_strength"
          : "skill_gap"
        : "unverified_claim",
      isVerified: detailItem.is_verified,
      source: detailItem.source,
      marketDemand: 50,
      proofUrl: detailItem.proof_url,
      commitSummary: detailItem.commit_summary,
      benchmarkMatched: false,
    });
  }

  return rows;
}

function GraphSkillProofInspector({
  candidateId,
  detailSkills,
  gapSkills,
}: {
  candidateId: string;
  detailSkills: VerifiedSkillItem[];
  gapSkills: SkillStatus[];
}) {
  const [filter, setFilter] = React.useState<"all" | "verified" | "claims">(
    "all"
  );
  const [selectedSkillName, setSelectedSkillName] = React.useState<
    string | null
  >(null);

  const skills = React.useMemo(
    () => buildInspectorSkills(detailSkills, gapSkills),
    [detailSkills, gapSkills]
  );

  const filteredSkills = React.useMemo(() => {
    if (filter === "verified") return skills.filter((s) => s.isVerified);
    if (filter === "claims") return skills.filter((s) => !s.isVerified);
    return skills;
  }, [skills, filter]);

  const activeSkill = React.useMemo(() => {
    if (filteredSkills.length === 0) return null;
    if (selectedSkillName) {
      const match = filteredSkills.find(
        (s) => s.skillName === selectedSkillName
      );
      if (match) return match;
    }
    return filteredSkills[0];
  }, [filteredSkills, selectedSkillName]);

  const verifiedCount = skills.filter((s) => s.isVerified).length;
  const claimsCount = skills.length - verifiedCount;

  return (
    <section
      aria-label="Clickable Skill Proof Inspector"
      className="saas-card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-4">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
            INTERACTIVE SKILL PROOF INSPECTOR
          </span>
          <h2 className="mt-0.5 font-display text-lg font-bold tracking-tight text-primary sm:text-xl">
            Click any skill node record to inspect commit &amp; interview proof
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Filter inspected skills"
          className="inline-flex rounded-full border border-hairline bg-elevated p-1"
        >
          {(
            [
              { id: "all" as const, label: "All", count: skills.length },
              {
                id: "verified" as const,
                label: "Verified",
                count: verifiedCount,
              },
              { id: "claims" as const, label: "Claims", count: claimsCount },
            ] as const
          ).map((pill) => {
            const isSelected = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setFilter(pill.id)}
                className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? "bg-purple text-white shadow-xs"
                    : "text-secondary hover:text-primary"
                }`}
              >
                {pill.label}{" "}
                <span
                  className={isSelected ? "text-white/80" : "text-muted"}
                >
                  ({pill.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredSkills.length === 0 ? (
        <div className="p-5">
          <EmptyState
            icon={Network}
            eyebrow="NO SKILLS IN FILTER"
            title="No skills match this proof filter."
            description="Switch filters above or upload a resume in Proof Portfolio to index skills for this candidate."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 divide-y divide-hairline lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
          {/* Clickable Skill Selector Grid */}
          <div className="p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredSkills.map((item) => {
                const isActive = activeSkill?.skillName === item.skillName;
                return (
                  <button
                    key={item.skillName}
                    type="button"
                    onClick={() => setSelectedSkillName(item.skillName)}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      isActive
                        ? "border-[#6D28D9] bg-[#6D28D9]/10 shadow-xs"
                        : "border-hairline bg-surface hover:border-purple/40 hover:bg-elevated"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            item.isVerified ? "bg-verified" : "bg-claim"
                          }`}
                        />
                        <span className="truncate font-display text-sm font-bold text-primary">
                          {item.skillName}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate pl-4 font-mono text-[10px] text-muted">
                        {item.category} · {item.source}
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                        item.isVerified
                          ? "border-verified/35 bg-verified/10 text-verified"
                          : "border-claim/35 bg-claim/10 text-claim"
                      }`}
                    >
                      {item.score.toFixed(1)}/5
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Skill Proof Detail Pane */}
          {activeSkill ? (
            <div className="flex flex-col justify-between gap-4 bg-surface/60 p-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-xl font-extrabold text-primary">
                        {activeSkill.skillName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          activeSkill.isVerified
                            ? "border-verified/40 bg-verified/10 text-verified"
                            : "border-claim/40 bg-claim/10 text-claim"
                        }`}
                      >
                        {activeSkill.isVerified ? (
                          <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                        ) : (
                          <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                        )}
                        {activeSkill.isVerified
                          ? "VERIFIED PROOF"
                          : "UNVERIFIED CLAIM"}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      Category: {activeSkill.category} · Source:{" "}
                      {activeSkill.source}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-hairline bg-elevated p-3.5">
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-muted tabular-nums">
                      <span>VERIFIED PROFICIENCY</span>
                      <strong className="text-primary">
                        {activeSkill.score.toFixed(1)} / 5.0 (
                        {Math.round((activeSkill.score / 5) * 100)}%)
                      </strong>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, (activeSkill.score / 5) * 100)
                          )}%`,
                        }}
                        className={`h-full rounded-full ${
                          activeSkill.isVerified ? "bg-verified" : "bg-claim"
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-muted tabular-nums">
                      <span>MARKET DEMAND</span>
                      <strong className="text-purple">
                        {activeSkill.marketDemand}/100
                      </strong>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, activeSkill.marketDemand)
                          )}%`,
                        }}
                        className="h-full rounded-full bg-purple/75"
                      />
                    </div>
                  </div>
                </div>

                {activeSkill.commitSummary || activeSkill.proofUrl ? (
                  <div className="rounded-xl border border-hairline bg-elevated p-3.5 text-xs leading-relaxed text-secondary">
                    <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-verified">
                      Evidence Summary
                    </div>
                    {activeSkill.commitSummary ? (
                      <p>{activeSkill.commitSummary}</p>
                    ) : null}
                    {activeSkill.proofUrl ? (
                      <a
                        href={activeSkill.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-purple hover:underline break-all"
                      >
                        <span>Inspect Commit / Proof Artifact</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-xl border border-claim/30 bg-claim/5 p-3.5 text-xs leading-relaxed text-secondary">
                    This skill is currently claimed on the resume without
                    cryptographic commit or live interrogation proof.
                  </div>
                )}
              </div>

              {!activeSkill.isVerified ? (
                <Link
                  href={`/interview?candidateId=${encodeURIComponent(
                    candidateId
                  )}&skill=${encodeURIComponent(activeSkill.skillName)}`}
                  className="saas-btn-orange w-full px-4 py-2.5 text-xs"
                >
                  <Video className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Defend {activeSkill.skillName} in Voice Arena</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

function getApplicationStatusStyle(status: ApplicationStatus | string): {
  label: string;
  className: string;
} {
  const normalized = (status || "applied").toLowerCase();
  if (normalized === "shortlisted") {
    return {
      label: "Shortlisted",
      className: "border-emerald-300 bg-emerald-50 text-emerald-700",
    };
  }
  if (normalized === "hired") {
    return {
      label: "Hired",
      className: "border-[#6D28D9]/35 bg-[#6D28D9]/10 text-[#6D28D9]",
    };
  }
  if (normalized === "rejected") {
    return {
      label: "Rejected",
      className: "border-rose-300 bg-rose-50 text-rose-700",
    };
  }
  return {
    label: "Applied",
    className: "border-[#E8E2F4] bg-[#F9F7FD] text-secondary",
  };
}

function StudentHiringDrivesPanel({
  activeCandidateId,
  hasProfile,
  drives,
  applications,
  drivesLoading,
  onApplied,
}: {
  activeCandidateId: string | null;
  hasProfile: boolean;
  drives: JobDrive[];
  applications: JobApplication[];
  drivesLoading: boolean;
  onApplied: () => void;
}) {
  const [inviteCodeInput, setInviteCodeInput] = React.useState("");
  const [isApplying, setIsApplying] = React.useState(false);
  const [applyingDriveId, setApplyingDriveId] = React.useState<string | null>(
    null
  );
  const [showActiveDrives, setShowActiveDrives] = React.useState(true);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const handleApply = async (opts: {
    invite_code?: string;
    drive_id?: string;
  }) => {
    if (!hasProfile) {
      setFeedback({
        tone: "warning",
        text: "Upload your PDF resume first to apply with a verified profile.",
      });
      return;
    }

    if (opts.invite_code !== undefined) {
      const cleaned = opts.invite_code.trim().toUpperCase();
      if (!cleaned) {
        setFeedback({
          tone: "warning",
          text: "Enter a Hiring Drive invite code (e.g., SP-8F3A2C or APEX-AI26).",
        });
        return;
      }
      setIsApplying(true);
    } else if (opts.drive_id) {
      setApplyingDriveId(opts.drive_id);
    }

    setFeedback(null);
    try {
      const res = await applyToDrive({
        invite_code: opts.invite_code?.trim().toUpperCase(),
        drive_id: opts.drive_id,
        candidate_id: activeCandidateId ?? undefined,
      });
      setInviteCodeInput("");
      setFeedback({
        tone: "success",
        text: res.already_applied
          ? `Already applied to ${res.title} (${res.company_name}).`
          : `Application submitted to ${res.title} (${res.company_name})!`,
      });
      onApplied();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to submit application to hiring drive.";
      const isNoResume =
        message.toLowerCase().includes("upload") &&
        message.toLowerCase().includes("resume");
      setFeedback({
        tone: isNoResume ? "warning" : "error",
        text: isNoResume
          ? "Upload your PDF resume first to apply."
          : message,
      });
    } finally {
      setIsApplying(false);
      setApplyingDriveId(null);
    }
  };

  return (
    <section
      aria-label="Apply to Hiring Drive"
      className="saas-card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-4">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
            HIRING DRIVES &amp; APPLICATIONS
          </span>
          <h2 className="mt-0.5 font-display text-lg font-extrabold text-primary">
            Apply to a Recruiter Hiring Drive
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowActiveDrives((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DED6F0] bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-secondary hover:border-[#6D28D9]/40 hover:text-primary"
        >
          <Briefcase className="h-3.5 w-3.5 text-[#6D28D9]" strokeWidth={2} />
          <span>
            {showActiveDrives
              ? `Hide Open Drives (${drives.length})`
              : `Browse Open Drives (${drives.length})`}
          </span>
        </button>
      </div>

      <div className="space-y-5 p-5">
        {/* Invite Code Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleApply({ invite_code: inviteCodeInput });
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <label htmlFor="student-drive-invite-code" className="sr-only">
              Hiring Drive Invite Code
            </label>
            <input
              id="student-drive-invite-code"
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter invite code (e.g. SP-8F3A2C or APEX-AI26)"
              maxLength={32}
              className="h-11 w-full rounded-xl border border-[#DED6F0] bg-[#F7F4FC] px-4 font-mono text-sm font-semibold uppercase tracking-wider text-primary placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-muted focus:border-[#6D28D9] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isApplying}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FF5C1C] px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#E5490B] disabled:opacity-50 sm:text-sm"
          >
            {isApplying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" strokeWidth={2} />
            )}
            <span>
              {isApplying ? "Applying…" : "Apply with Verified Profile"}
            </span>
          </button>
        </form>

        {feedback ? (
          <div
            role={feedback.tone === "success" ? "status" : "alert"}
            className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
              feedback.tone === "success"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : feedback.tone === "warning"
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-rose-300 bg-rose-50 text-rose-800"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {/* Active Hiring Drives */}
        {showActiveDrives ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                Active Hiring Drives
              </span>
              {drivesLoading ? (
                <span className="font-mono text-[10px] text-muted">
                  Loading…
                </span>
              ) : null}
            </div>

            {drives.length === 0 ? (
              <p className="rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-4 py-3 text-xs text-secondary">
                No public active drives listed yet. Enter a recruiter invite
                code above to apply directly.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {drives.map((drive) => {
                  const isBusy = applyingDriveId === drive.id;
                  const alreadyApplied = Boolean(drive.already_applied);
                  return (
                    <div
                      key={drive.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[#DED6F0] bg-[#F7F4FC] p-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6D28D9]">
                            {drive.company_name}
                          </span>
                          <span className="rounded-md border border-[#E8E2F4] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-muted">
                            {drive.invite_code}
                          </span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-primary">
                          {drive.title}
                        </h3>
                        {drive.required_skills.length > 0 ? (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {drive.required_skills.slice(0, 4).map((sk) => (
                              <span
                                key={sk}
                                className="rounded-full border border-[#E8E2F4] bg-white px-2 py-0.5 font-mono text-[10px] text-secondary"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[#E8E2F4] pt-2.5">
                        {alreadyApplied ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#059669]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              Applied ({drive.application_status ?? "applied"})
                            </span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleApply({ drive_id: drive.id })
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#6D28D9] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#5B21B6] disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="h-3 w-3" />
                            )}
                            <span>{isBusy ? "Applying…" : "Apply"}</span>
                          </button>
                        )}

                        {alreadyApplied ? (
                          <Link
                            href={`/interview?drive_id=${encodeURIComponent(
                              drive.id
                            )}${
                              activeCandidateId
                                ? `&candidateId=${encodeURIComponent(
                                    activeCandidateId
                                  )}`
                                : ""
                            }`}
                            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#FF5C1C] hover:underline"
                          >
                            <span>Start Drive Audit</span>
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* My Applications */}
        {applications.length > 0 ? (
          <div className="space-y-2.5 border-t border-[#E8E2F4] pt-4">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
              My Applications ({applications.length})
            </span>

            <div className="divide-y divide-[#E8E2F4] overflow-hidden rounded-xl border border-[#E8E2F4] bg-white">
              {applications.map((appItem) => {
                const badge = getApplicationStatusStyle(appItem.status);
                const auditHref = `/interview?drive_id=${encodeURIComponent(
                  appItem.drive_id
                )}&candidateId=${encodeURIComponent(appItem.candidate_id)}`;
                return (
                  <div
                    key={appItem.application_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-primary">
                          {appItem.title}
                        </span>
                        <span className="text-xs text-secondary">
                          · {appItem.company_name}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-muted tabular-nums">
                        Code: {appItem.invite_code} · Applied{" "}
                        {new Date(appItem.applied_at).toLocaleDateString()}
                      </div>
                    </div>

                    <Link
                      href={auditHref}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FF5C1C]/35 bg-[#FF5C1C]/8 px-3 font-mono text-[11px] font-semibold text-[#FF5C1C] transition-colors hover:bg-[#FF5C1C] hover:text-white"
                    >
                      <span>Start Drive Audit</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function StudentWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryCandidateId = searchParams.get("candidateId")?.trim() || null;
  const isGraphTab = searchParams.get("tab") === "graph";

  const [candidates, setCandidates] = React.useState<CandidateSuitability[]>([]);
  const [candidatesLoaded, setCandidatesLoaded] = React.useState(false);
  const [candidatesError, setCandidatesError] = React.useState<string | null>(
    null
  );
  const [candidatesNonce, setCandidatesNonce] = React.useState(0);

  const [manualCandidateId, setManualCandidateId] = React.useState<
    string | null
  >(null);
  const [uploadPanelOpen, setUploadPanelOpen] = React.useState(false);

  const [portfolio, setPortfolio] = React.useState<LoadedPortfolio | null>(
    null
  );
  const [portfolioError, setPortfolioError] =
    React.useState<PortfolioError | null>(null);
  const [portfolioNonce, setPortfolioNonce] = React.useState(0);

  const [drives, setDrives] = React.useState<JobDrive[]>([]);
  const [applications, setApplications] = React.useState<JobApplication[]>([]);
  const [drivesLoading, setDrivesLoading] = React.useState(true);
  const [drivesNonce, setDrivesNonce] = React.useState(0);

  // Load active drives & student's own applications
  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    Promise.all([
      listDrives(controller.signal).catch(() => [] as JobDrive[]),
      listMyApplications(controller.signal).catch(() => [] as JobApplication[]),
    ])
      .then(([driveList, appList]) => {
        if (!active) return;
        setDrives(driveList);
        setApplications(appList);
        setDrivesLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setDrivesLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [drivesNonce]);

  // Load cohort list for candidate switcher & default selection
  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getCandidates({ limit: 100 }, controller.signal)
      .then((list) => {
        if (!active) return;
        setCandidates(list);
        setCandidatesError(null);
        setCandidatesLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCandidates([]);
        setCandidatesError(
          err instanceof Error
            ? err.message
            : "Unable to load candidate list from SkillProof API."
        );
        setCandidatesLoaded(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [candidatesNonce]);

  const effectiveCandidateId = React.useMemo(() => {
    if (manualCandidateId) return manualCandidateId;
    if (queryCandidateId) return queryCandidateId;
    if (candidates.length > 0) return candidates[0].candidate_id;
    return null;
  }, [manualCandidateId, queryCandidateId, candidates]);

  // Load candidate detail, skill gap, and 3D graph telemetry
  React.useEffect(() => {
    if (!effectiveCandidateId) return;
    let active = true;
    const controller = new AbortController();

    Promise.all([
      getCandidateDetail(effectiveCandidateId, controller.signal),
      getSkillGap(effectiveCandidateId, controller.signal),
      getSkillGraph(effectiveCandidateId, controller.signal),
    ])
      .then(([detail, gap, graph]) => {
        if (!active) return;
        setPortfolio({
          candidateId: effectiveCandidateId,
          detail,
          gap,
          graph,
        });
        setPortfolioError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPortfolioError({
          candidateId: effectiveCandidateId,
          message:
            err instanceof Error
              ? err.message
              : "Failed to load student proof portfolio.",
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [effectiveCandidateId, portfolioNonce]);

  const syncCandidateUrl = React.useCallback(
    (nextId: string) => {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.set("candidateId", nextId);
      router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const handleSelectCandidate = React.useCallback(
    (nextId: string) => {
      setManualCandidateId(nextId);
      setPortfolioError(null);
      syncCandidateUrl(nextId);
    },
    [syncCandidateUrl]
  );

  const handleUploadSuccess = React.useCallback(
    (response: ResumeUploadResponse) => {
      const optimisticItem: CandidateSuitability = {
        candidate_id: response.candidate_id,
        name: response.name,
        dataset_source: "resume_upload",
        target_role: response.target_role,
        github_username: response.github_username,
        suitability_score: response.suitability_score,
        authenticity_score: response.authenticity_score,
        strengths: [],
        weaknesses: [],
        verified_skill_count: response.skills.filter((s) => s.is_verified).length,
        claimed_skill_count: response.skills.filter((s) => !s.is_verified).length,
      };
      setCandidates((prev) => [
        optimisticItem,
        ...prev.filter((c) => c.candidate_id !== response.candidate_id),
      ]);
      setCandidatesError(null);
      setCandidatesLoaded(true);
      setManualCandidateId(response.candidate_id);
      setPortfolioError(null);
      setPortfolioNonce((n) => n + 1);
      setCandidatesNonce((n) => n + 1);
      syncCandidateUrl(response.candidate_id);
    },
    [syncCandidateUrl]
  );

  const handleGitHubVerified = React.useCallback(
    (result: GitHubVerifyResponse) => {
      setCandidates((prev) =>
        prev.map((c) =>
          c.candidate_id === result.candidate_id
            ? {
                ...c,
                github_username: result.github_username,
                suitability_score: result.updated_suitability_score,
              }
            : c
        )
      );
      setPortfolioError(null);
      setPortfolioNonce((n) => n + 1);
      setCandidatesNonce((n) => n + 1);
    },
    []
  );

  const handleRetryCandidates = React.useCallback(() => {
    setCandidatesLoaded(false);
    setCandidatesError(null);
    setCandidatesNonce((n) => n + 1);
  }, []);

  const handleRetryPortfolio = React.useCallback(() => {
    setPortfolioError(null);
    setPortfolioNonce((n) => n + 1);
  }, []);

  const selectedSummary = candidates.find(
    (c) => c.candidate_id === effectiveCandidateId
  );

  const currentPortfolio =
    portfolio && portfolio.candidateId === effectiveCandidateId
      ? portfolio
      : null;
  const currentPortfolioError =
    portfolioError && portfolioError.candidateId === effectiveCandidateId
      ? portfolioError.message
      : null;

  const isInitialLoading = !candidatesLoaded && !queryCandidateId;
  const isPortfolioLoading =
    Boolean(effectiveCandidateId) &&
    !currentPortfolio &&
    !currentPortfolioError;

  const isOnboardingEmpty =
    candidatesLoaded &&
    !candidatesError &&
    candidates.length === 0 &&
    !effectiveCandidateId;

  const detail = currentPortfolio?.detail ?? null;
  const gap = currentPortfolio?.gap ?? null;
  const graph = currentPortfolio?.graph ?? null;

  const mastheadTitle =
    detail?.name ?? selectedSummary?.name ?? "Proof Portfolio";

  const totalSkills = detail
    ? detail.verified_skill_count + detail.claimed_skill_count
    : 0;
  const commitProofRatio =
    totalSkills > 0 && detail
      ? Math.round((detail.verified_skill_count / totalSkills) * 100)
      : 0;

  const candidateSwitcher =
    candidates.length > 0 ? (
      <div className="relative min-w-[230px] flex-1 sm:flex-initial">
        <label htmlFor="student-candidate-switcher" className="sr-only">
          Switch active candidate portfolio
        </label>
        <select
          id="student-candidate-switcher"
          value={effectiveCandidateId ?? ""}
          onChange={(e) => handleSelectCandidate(e.target.value)}
          className="h-10 w-full appearance-none rounded-xl border border-white/[0.14] bg-[#140E24] pl-4 pr-9 font-mono text-[11px] font-medium text-white focus:border-[#FF7139] focus:outline-none sm:max-w-xs"
        >
          {!candidates.some(
            (c) => c.candidate_id === effectiveCandidateId
          ) && effectiveCandidateId ? (
            <option value={effectiveCandidateId}>{effectiveCandidateId}</option>
          ) : null}
          {candidates.map((c) => (
            <option key={c.candidate_id} value={c.candidate_id}>
              {c.name} · {c.candidate_id} · {c.target_role}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#C4B5FD]"
          strokeWidth={2}
        />
      </div>
    ) : null;

  const voiceInterviewCta = effectiveCandidateId ? (
    <Link
      href={`/interview?candidateId=${encodeURIComponent(
        effectiveCandidateId
      )}`}
      className="group inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#FF5C1C] px-5 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12] sm:text-sm"
    >
      <Video className="h-4 w-4" strokeWidth={2} />
      <span>Join Live Video Interview</span>
      <ArrowRight
        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
        strokeWidth={2}
      />
    </Link>
  ) : null;

  return (
    <div className="w-full space-y-6">
      {isGraphTab ? (
        /* Streamlined Compact 3D Skill Graph Obsidian Header Bar */
        <motion.header
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] px-5 py-4 text-white shadow-xl sm:px-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                  <Network className="h-3 w-3" strokeWidth={2} />
                  <span>3D SKILL GRAPH</span>
                </span>
                <h1 className="truncate font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  {mastheadTitle}
                </h1>
                {detail ? (
                  <span className="truncate font-mono text-xs text-[#B8B0C8]">
                    · {detail.target_role}
                  </span>
                ) : null}
              </div>

              {detail ? (
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span className="rounded-full border border-white/[0.10] bg-[#140E24] px-2.5 py-0.5 text-white">
                    Suitability{" "}
                    <strong className="text-[#C4B5FD]">
                      {detail.suitability_score.toFixed(1)}/100
                    </strong>
                  </span>
                  <span className="rounded-full border border-white/[0.10] bg-[#140E24] px-2.5 py-0.5 text-white">
                    Authenticity{" "}
                    <strong className="text-emerald-400">
                      {detail.authenticity_score.toFixed(1)}%
                    </strong>
                  </span>
                  <span className="rounded-full border border-white/[0.10] bg-[#140E24] px-2.5 py-0.5 text-white">
                    Verified{" "}
                    <strong className="text-emerald-400">
                      {detail.verified_skill_count}/{totalSkills}
                    </strong>
                  </span>
                  <span className="rounded-full border border-white/[0.10] bg-[#140E24] px-2.5 py-0.5 text-white">
                    Proof Ratio{" "}
                    <strong className="text-[#FF7139]">
                      {commitProofRatio}%
                    </strong>
                  </span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {candidateSwitcher}
              {voiceInterviewCta}
            </div>
          </div>
        </motion.header>
      ) : (
        /* Executive Obsidian Studio Hero Banner */
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#6D28D9]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-[#FF5C1C]/15 blur-3xl"
          />

          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                  STAGE 01 · STUDENT PROOF PORTFOLIO
                </span>
                {detail ? (
                  <span className="rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {detail.candidate_id}
                  </span>
                ) : null}
                {detail?.github_username ? (
                  <a
                    href={`https://github.com/${encodeURIComponent(
                      detail.github_username
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                  >
                    <GitBranch className="h-3 w-3" strokeWidth={2} />
                    <span>@{detail.github_username}</span>
                    <ExternalLink className="h-2.5 w-2.5" strokeWidth={2} />
                  </a>
                ) : null}
              </div>

              <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                {mastheadTitle}
              </h1>

              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
                {detail
                  ? `${detail.target_role} — Audit extracted resume claims against live GitHub commits, explore your 3D Skill Graph, and defend unverified claims live.`
                  : "Ingest a PDF resume, extract project assertions, and verify skills against live GitHub commits."}
              </p>
            </div>

            {/* Banner Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {candidateSwitcher}

              {!isOnboardingEmpty ? (
                <button
                  type="button"
                  onClick={() => setUploadPanelOpen((open) => !open)}
                  aria-expanded={uploadPanelOpen}
                  className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors ${
                    uploadPanelOpen
                      ? "border-[#FF7139] bg-[#FF5C1C]/20 text-white"
                      : "border-white/[0.14] bg-white/[0.07] text-[#E9E2F8] hover:border-[#A78BFA]/50 hover:bg-white/[0.12] hover:text-white"
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>
                    {uploadPanelOpen ? "Close Upload" : "Upload Resume"}
                  </span>
                </button>
              ) : null}

              {voiceInterviewCta}
            </div>
          </div>

          {/* 4 Crisp KPI Tiles inside Executive Obsidian Hero */}
          {detail ? (
            <div className="relative mt-6 grid grid-cols-2 gap-3.5 border-t border-white/[0.10] pt-6 lg:grid-cols-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                  Suitability Score
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5 font-mono text-2xl font-bold text-white tabular-nums">
                  <span>{detail.suitability_score.toFixed(1)}</span>
                  <span className="text-xs font-normal text-[#9D91B8]">
                    /100
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                  Authenticity Score
                </div>
                <div
                  className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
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

              <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                  Verified Skills
                </div>
                <div className="mt-1.5 flex items-center gap-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  <ShieldCheck className="h-5 w-5 shrink-0" strokeWidth={2} />
                  <span>
                    {detail.verified_skill_count}
                    <span className="text-sm font-normal text-[#B8B0C8]">
                      /{totalSkills}
                    </span>
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                  Commit Proof Ratio
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-[#FF7139] tabular-nums">
                    {commitProofRatio}%
                  </span>
                  <span className="font-mono text-[11px] text-[#B8B0C8]">
                    {detail.claimed_skill_count} unverified
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </motion.header>
      )}

      {/* Collapsible Resume Dropzone Drawer (Proof Portfolio tab only) */}
      <AnimatePresence>
        {!isGraphTab && uploadPanelOpen && !isOnboardingEmpty ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            <ResumeUploadPanel
              onUploadSuccess={handleUploadSuccess}
              onClose={() => setUploadPanelOpen(false)}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Cohort Error State */}
      {candidatesError && !effectiveCandidateId ? (
        <ErrorBanner
          title="Portfolio Cohort Unavailable"
          message={candidatesError}
          onRetry={handleRetryCandidates}
        />
      ) : null}

      {/* Initial Loading State */}
      {isInitialLoading ? (
        <div className="space-y-5">
          <LoadingSkeleton variant="ledger" rows={2} />
          <LoadingSkeleton variant="card" rows={5} />
        </div>
      ) : null}

      {/* Empty Cohort Onboarding State */}
      {isOnboardingEmpty ? (
        isGraphTab ? (
          <EmptyState
            icon={Network}
            eyebrow="NO GRAPH TOPOLOGY YET"
            title="No candidate portfolios indexed yet."
            description="Upload your resume in the Proof Portfolio tab to generate an interactive 3D Skill Graph and cryptographic proof ledger."
            action={
              <Link href="/student" className="saas-btn-orange px-4 py-2 text-xs">
                <FileUp className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Go to Proof Portfolio</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            <ResumeUploadPanel
              isOnboarding
              onUploadSuccess={handleUploadSuccess}
            />
            <StudentHiringDrivesPanel
              activeCandidateId={effectiveCandidateId}
              hasProfile={false}
              drives={drives}
              applications={applications}
              drivesLoading={drivesLoading}
              onApplied={() => setDrivesNonce((n) => n + 1)}
            />
          </div>
        )
      ) : null}

      {/* Active Candidate Portfolio / 3D Graph Content */}
      {effectiveCandidateId ? (
        <>
          {currentPortfolioError ? (
            <ErrorBanner
              title="Candidate Portfolio Unavailable"
              message={currentPortfolioError}
              onRetry={handleRetryPortfolio}
            />
          ) : isPortfolioLoading || !detail || !gap ? (
            <div className="space-y-5">
              <LoadingSkeleton variant="ledger" rows={2} />
              <LoadingSkeleton variant="card" rows={5} />
              {!isGraphTab ? (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                  <LoadingSkeleton variant="table" rows={5} />
                  <LoadingSkeleton variant="card" rows={4} />
                </div>
              ) : null}
            </div>
          ) : isGraphTab ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-6"
            >
              {/* Front-and-Center PBR 3D Skill Graph Studio */}
              <div className="lg:[&_.lg\:min-h-\[600px\]]:min-h-[660px]">
                <SkillGraphStage
                  graph={graph}
                  candidateSummary={detail.resume_summary}
                  isLoading={isPortfolioLoading}
                  error={currentPortfolioError}
                  onRetry={handleRetryPortfolio}
                />
              </div>

              {/* Clickable Skill Proof Inspector directly below */}
              <GraphSkillProofInspector
                candidateId={detail.candidate_id}
                detailSkills={detail.skills}
                gapSkills={gap.skills}
              />
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-6"
            >
              {/* Live GitHub Commit/PR Proof Bar */}
              <GitHubVerifyBar
                candidateId={detail.candidate_id}
                initialGithubUsername={detail.github_username}
                onVerified={handleGitHubVerified}
              />

              {/* Apply to Recruiter Hiring Drive & Track Applications */}
              <StudentHiringDrivesPanel
                activeCandidateId={detail.candidate_id}
                hasProfile
                drives={drives}
                applications={applications}
                drivesLoading={drivesLoading}
                onApplied={() => setDrivesNonce((n) => n + 1)}
              />

              {/* 3D Skill Graph Stage Frame */}
              <SkillGraphStage
                graph={graph}
                candidateSummary={detail.resume_summary}
                isLoading={isPortfolioLoading}
                error={currentPortfolioError}
                onRetry={handleRetryPortfolio}
              />

              {/* Asymmetric Two-Column Ledger (~60% Proof Ledger / ~40% Resume Dossier) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
                <div className="min-w-0">
                  <SkillProofLedger
                    candidateId={detail.candidate_id}
                    detailSkills={detail.skills}
                    gapSkills={gap.skills}
                  />
                </div>

                <div className="min-w-0">
                  <ResumeDossierPanel
                    resumeSummary={detail.resume_summary}
                    claimedProjects={detail.claimed_projects}
                  />
                </div>
              </div>
            </motion.div>
          )}
        </>
      ) : null}
    </div>
  );
}

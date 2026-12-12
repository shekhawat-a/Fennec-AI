"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  Video,
} from "lucide-react";
import type {
  SkillGapStatus,
  SkillStatus,
  VerifiedSkillItem,
} from "@/types/skillproof";
import { EmptyState } from "@/components/ui/StateViews";

type LedgerTab = "all" | "verified" | "unverified";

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

interface SkillProofLedgerProps {
  candidateId: string;
  detailSkills: VerifiedSkillItem[];
  gapSkills: SkillStatus[];
}

function mergeSkillsWithGap(
  detailSkills: VerifiedSkillItem[],
  gapSkills: SkillStatus[]
): MergedSkillRow[] {
  const detailByLower = new Map<string, VerifiedSkillItem>();
  for (const item of detailSkills) {
    detailByLower.set(item.skill_name.trim().toLowerCase(), item);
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

function getSemanticStamp(row: MergedSkillRow): {
  label: "VERIFIED" | "UNVERIFIED CLAIM" | "SKILL GAP";
  className: string;
} {
  if (row.isVerified) {
    return {
      label: "VERIFIED",
      className: "border-verified/40 bg-verified/10 text-verified",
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

export function SkillProofLedger({
  candidateId,
  detailSkills,
  gapSkills,
}: SkillProofLedgerProps) {
  const [activeTab, setActiveTab] = React.useState<LedgerTab>("all");

  const mergedSkills = React.useMemo(
    () => mergeSkillsWithGap(detailSkills, gapSkills),
    [detailSkills, gapSkills]
  );

  const verifiedCount = mergedSkills.filter((row) => row.isVerified).length;
  const unverifiedCount = mergedSkills.filter((row) => !row.isVerified).length;

  const filteredSkills = mergedSkills.filter((row) => {
    if (activeTab === "verified") return row.isVerified;
    if (activeTab === "unverified") return !row.isVerified;
    return true;
  });

  const tabs: Array<{ id: LedgerTab; label: string; count: number }> = [
    { id: "all", label: "All", count: mergedSkills.length },
    { id: "verified", label: "Verified", count: verifiedCount },
    { id: "unverified", label: "Unverified Claims", count: unverifiedCount },
  ];

  return (
    <section
      aria-label="Skill Proof Ledger"
      className="saas-card overflow-hidden"
    >
      {/* Header + Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface px-5 py-4">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
            SKILL PROOF LEDGER
          </span>
          <h2 className="mt-0.5 font-display text-xl font-bold leading-tight tracking-tight text-primary sm:text-2xl">
            Claimed vs. Verified Evidence
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Filter skill proof ledger"
          className="inline-flex rounded-full border border-hairline bg-elevated p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active ? "text-white" : "text-secondary hover:text-primary"
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="student-skill-tab"
                    transition={{ type: "spring", stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-purple shadow-xs"
                  />
                ) : null}
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 font-mono text-[10px] tabular-nums ${
                    active ? "text-white/85" : "text-muted"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ledger Rows */}
      {filteredSkills.length === 0 ? (
        <div className="p-5">
          <EmptyState
            eyebrow="LEDGER FILTER EMPTY"
            title={
              activeTab === "verified"
                ? "No verified skills recorded yet."
                : activeTab === "unverified"
                ? "All listed skills have been verified."
                : "No skills extracted for this candidate."
            }
            description={
              activeTab === "verified"
                ? "Run GitHub Commit Proof above or challenge unverified claims in a live video interview to promote skills to verified status."
                : "Upload a PDF resume or adjust the active filter tab to inspect all recorded claims."
            }
          />
        </div>
      ) : (
        <div className="divide-y divide-hairline">
          {filteredSkills.map((row) => {
            const stamp = getSemanticStamp(row);
            const scorePct = Math.min(100, Math.max(0, (row.score / 5) * 100));
            const demandPct = Math.min(100, Math.max(0, row.marketDemand));

            return (
              <div
                key={row.skillName}
                className="space-y-3 px-5 py-4 transition-colors hover:bg-surface/70"
              >
                {/* Row Top: Identity + Tags + Semantic Stamp */}
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="font-display text-sm font-bold text-primary">
                        {row.skillName}
                      </h3>
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
                        {row.category}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] text-secondary">
                      {row.source}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${stamp.className}`}
                    >
                      {row.isVerified ? (
                        <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                      ) : (
                        <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                      )}
                      {stamp.label}
                    </span>
                  </div>
                </div>

                {/* Animated Proficiency vs. Market Demand Bar */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted tabular-nums">
                    <span>
                      PROFICIENCY:{" "}
                      <strong className="text-primary">
                        {row.score.toFixed(1)}/5.0 ({Math.round(scorePct)}%)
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
                        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full ${
                          row.isVerified
                            ? "bg-verified"
                            : row.status === "skill_gap"
                            ? "bg-flag"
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
                          duration: 0.6,
                          delay: 0.08,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="h-full rounded-full bg-purple/70"
                      />
                    </div>
                  </div>
                </div>

                {/* Proof Artifact OR Voice Arena Challenge Link */}
                {row.isVerified ? (
                  row.commitSummary || row.proofUrl ? (
                    <div className="rounded-xl border border-hairline bg-surface p-3 text-xs leading-relaxed text-secondary">
                      {row.commitSummary ? <p>{row.commitSummary}</p> : null}
                      {row.proofUrl ? (
                        <a
                          href={row.proofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-purple hover:underline break-all"
                        >
                          <span>Inspect Commit / Proof Artifact</span>
                          <ExternalLink
                            className="h-3 w-3 shrink-0"
                            strokeWidth={2}
                          />
                        </a>
                      ) : null}
                    </div>
                  ) : null
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono text-[10px] text-muted">
                      No cryptographic commit or interview verdict attached yet.
                    </span>
                    <Link
                      href={`/interview?candidateId=${encodeURIComponent(
                        candidateId
                      )}&skill=${encodeURIComponent(row.skillName)}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-brand-orange/10 px-3 py-1 font-mono text-[11px] font-bold text-brand-orange transition-colors hover:bg-brand-orange hover:text-white"
                    >
                      <Video className="h-3 w-3" strokeWidth={2} />
                      <span>Verify in Live Interview</span>
                      <ArrowRight className="h-3 w-3" strokeWidth={2} />
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

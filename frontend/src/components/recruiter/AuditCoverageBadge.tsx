"use client";

import * as React from "react";
import { Clock3, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditCoverage } from "@/types/skillproof";

interface AuditCoverageBadgeProps {
  coverage?: AuditCoverage | null;
  compact?: boolean;
  showSubtext?: boolean;
  variant?: "default" | "banner";
}

const DEFAULT_COVERAGE: AuditCoverage = {
  official_questions_evaluated: 0,
  policy_target_questions: 8,
  unverified_skills_remaining: 0,
  status: "NOT_AUDITED",
};

export function AuditCoverageBadge({
  coverage,
  compact = false,
  showSubtext = false,
  variant = "default",
}: AuditCoverageBadgeProps) {
  const resolved = coverage ?? DEFAULT_COVERAGE;
  const {
    official_questions_evaluated: evaluated,
    policy_target_questions: target,
    unverified_skills_remaining: unverifiedRemaining,
    status,
  } = resolved;

  const isBanner = variant === "banner";

  let label = "Awaiting Official Audit";
  let badgeClass = isBanner
    ? "border-slate-400/40 bg-slate-500/20 text-slate-200"
    : "border-slate-300/80 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/75 dark:text-slate-300";
  let Icon = Clock3;

  if (status === "FULL_AUDIT") {
    label = `Full Audit · ${evaluated} Qs Verified`;
    badgeClass = isBanner
      ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
      : "border-verified/40 bg-verified/12 text-verified";
    Icon = ShieldCheck;
  } else if (status === "PARTIAL_AUDIT") {
    label = `Partial Audit · ${evaluated}/${target} Target Qs`;
    badgeClass = isBanner
      ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
      : "border-claim/40 bg-claim/12 text-claim";
    Icon = ShieldAlert;
  }

  const subtext = `${unverifiedRemaining} unverified ${
    unverifiedRemaining === 1 ? "claim" : "claims"
  } remaining`;

  return (
    <div
      className={
        showSubtext
          ? "inline-flex flex-col items-start gap-1"
          : "inline-flex items-center"
      }
    >
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold tabular-nums ${
          compact
            ? "px-2 py-0.5 text-[10px]"
            : "px-3 py-1 text-[11px]"
        } ${badgeClass}`}
      >
        <Icon
          className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"}
          strokeWidth={2}
        />
        <span>{label}</span>
      </span>

      {showSubtext ? (
        <span
          className={`font-mono text-[10px] tabular-nums ${
            isBanner ? "text-[#C7B8E6]" : "text-muted"
          }`}
        >
          {subtext}
        </span>
      ) : null}
    </div>
  );
}

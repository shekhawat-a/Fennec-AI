"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertOctagon,
  ArrowRight,
  Box,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FlaskConical,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  InterviewSessionMode,
  InterviewVerdict,
  VoiceTurnResultPayload,
} from "@/types/skillproof";

interface TrapRevealCardProps {
  candidateId: string;
  candidateName: string;
  targetSkill: string;
  result: VoiceTurnResultPayload;
  sessionMode?: InterviewSessionMode;
  policyName?: string;
  cameraVerified?: boolean;
  tabSwitchCount?: number;
  onRunAnother: () => void;
  onLaunchOfficial?: () => void;
}

function getVerdictTheme(verdict: InterviewVerdict): {
  label: string;
  displayLabel: string;
  headline: string;
  borderClass: string;
  badgeClass: string;
  headerBgClass: string;
  Icon: typeof ShieldCheck;
} {
  if (verdict === "VERIFIED") {
    return {
      label: "VERIFIED",
      displayLabel: "VERIFIED",
      headline: "Verification Passed · Proof Substantiated",
      borderClass: "border-verified/40",
      badgeClass: "border-verified/35 bg-verified/12 text-verified",
      headerBgClass: "bg-verified/6",
      Icon: ShieldCheck,
    };
  }
  if (verdict === "FLAGGED") {
    return {
      label: "FLAGGED",
      displayLabel: "FLAGGED",
      headline: "Trap Triggered · Claim Discrepancy Flagged",
      borderClass: "border-flag/40",
      badgeClass: "border-flag/35 bg-flag/12 text-flag",
      headerBgClass: "bg-flag/6",
      Icon: AlertOctagon,
    };
  }
  return {
    label: "HUMAN_REVIEW",
    displayLabel: "HUMAN REVIEW",
    headline: "Inconclusive Defense · Escalated for Human Review",
    borderClass: "border-claim/40",
    badgeClass: "border-claim/35 bg-claim/12 text-claim",
    headerBgClass: "bg-claim/6",
    Icon: ShieldAlert,
  };
}

function getOutcomeBadgeClass(
  verdict: "VERIFIED" | "HUMAN_REVIEW" | "FLAGGED"
): string {
  if (verdict === "VERIFIED") {
    return "border-verified/35 bg-verified/10 text-verified";
  }
  if (verdict === "FLAGGED") {
    return "border-flag/35 bg-flag/10 text-flag";
  }
  return "border-claim/35 bg-claim/10 text-claim";
}

function getScoreTextClass(score: number): string {
  if (score >= 90) return "text-verified";
  if (score >= 75) return "text-claim";
  return "text-flag";
}

function formatOutOfFive(percentScore: number): string {
  const scaled = Math.max(0, Math.min(5, percentScore / 20));
  return scaled.toFixed(1);
}

export function TrapRevealCard({
  candidateId,
  candidateName,
  targetSkill,
  result,
  sessionMode = "official",
  policyName,
  cameraVerified = true,
  tabSwitchCount = 0,
  onRunAnother,
  onLaunchOfficial,
}: TrapRevealCardProps) {
  const effectiveMode: InterviewSessionMode = result.session_mode ?? sessionMode;
  const effectivePolicyName = result.policy_name ?? policyName;
  const isPractice = effectiveMode === "practice";
  const summary = result.evaluation_summary;
  const outcomes = result.completed_outcomes ?? [];
  const [expandedItems, setExpandedItems] = React.useState<
    Record<string, boolean>
  >({});

  const sessionVerdict: InterviewVerdict = summary
    ? summary.traps_failed_or_doubled_down > 0
      ? "FLAGGED"
      : summary.total_questions_evaluated === 0 ||
        summary.human_review_count > 0 ||
        summary.true_premise_wrong > 0
      ? "HUMAN_REVIEW"
      : "VERIFIED"
    : result.verdict;

  const verdictTheme = getVerdictTheme(sessionVerdict);
  const VerdictIcon = verdictTheme.Icon;
  const reveal = result.trap_reveal;
  const wasTrap = reveal?.was_trap === true;
  const resolvedSkill = reveal?.target_skill || targetSkill;
  const anyPromoted =
    result.skill_promoted || outcomes.some((item) => item.skill_promoted);

  const toggleOutcome = (key: string) => {
    setExpandedItems((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      aria-label="Post-Session Verification Scorecard and Trap Reveal"
      className={`saas-card overflow-hidden border ${
        isPractice ? "border-claim/45" : verdictTheme.borderClass
      }`}
    >
      {isPractice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-claim/35 bg-claim/12 px-5 py-3.5 sm:px-6"
        >
          <div className="flex items-start gap-2.5">
            <FlaskConical
              className="mt-0.5 h-4 w-4 shrink-0 text-claim"
              strokeWidth={2}
            />
            <div>
              <div className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-claim">
                Practice Warm-Up Complete — Unscored
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-primary">
                Your official Authenticity Score, 3D Skill Graph, and Recruiter
                dossier remain completely untouched.
              </p>
            </div>
          </div>
          {effectivePolicyName ? (
            <span className="rounded-full border border-claim/35 bg-elevated px-2.5 py-0.5 font-mono text-[10px] font-semibold text-secondary">
              Policy: {effectivePolicyName}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Executive Scorecard Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 border-b border-hairline px-5 py-5 sm:px-6 ${verdictTheme.headerBgClass}`}
      >
        <div className="flex items-start gap-3.5">
          <span
            className={`mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${verdictTheme.badgeClass}`}
          >
            <VerdictIcon className="h-5 w-5" strokeWidth={2} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                POST-CALL SCORECARD · {candidateName} ({candidateId})
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${verdictTheme.badgeClass}`}
              >
                {verdictTheme.displayLabel}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-primary sm:text-3xl">
              {summary
                ? `Verification Audit · ${summary.total_questions_evaluated} Question${
                    summary.total_questions_evaluated === 1 ? "" : "s"
                  } Evaluated`
                : verdictTheme.headline}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Session Integrity Pill */}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
              cameraVerified && tabSwitchCount === 0
                ? "border-verified/35 bg-verified/10 text-verified"
                : cameraVerified
                ? "border-claim/35 bg-claim/10 text-claim"
                : "border-flag/35 bg-flag/10 text-flag"
            }`}
          >
            <Camera className="h-3 w-3" strokeWidth={2} />
            <span>
              {cameraVerified ? "Camera Proctored" : "Camera Interrupted"} ·{" "}
              {tabSwitchCount} Tab Switch{tabSwitchCount === 1 ? "" : "es"}
            </span>
          </span>

          <span className="rounded-full border border-hairline bg-elevated px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-secondary tabular-nums">
            {isPractice
              ? `PRACTICE · ${outcomes.length} OF ${result.total_questions} UNSCORED`
              : summary
              ? `${outcomes.length} OF ${result.total_questions} LOGGED`
              : `FINALIZED · ${result.provider}`}
          </span>
        </div>
      </div>

      {/* Scorecard Body */}
      <div className="space-y-6 p-5 sm:p-6">
        {summary ? (
          <>
            {/* Top Rubric Strip: Authenticity + Suitability + Verified Skills */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Authenticity Score
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`font-display text-3xl font-extrabold tabular-nums ${getScoreTextClass(
                      summary.authenticity_score
                    )}`}
                  >
                    {formatOutOfFive(summary.authenticity_score)} / 5.0
                  </span>
                  <span className="font-mono text-xs font-semibold text-secondary tabular-nums">
                    ({summary.authenticity_score.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Suitability Score
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`font-display text-3xl font-extrabold tabular-nums ${getScoreTextClass(
                      summary.suitability_score
                    )}`}
                  >
                    {formatOutOfFive(summary.suitability_score)} / 5.0
                  </span>
                  <span className="font-mono text-xs font-semibold text-secondary tabular-nums">
                    ({summary.suitability_score.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Verified Skills Promoted
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="font-display text-2xl font-extrabold text-primary tabular-nums">
                    {summary.verified_skills_count} /{" "}
                    {summary.total_skills_count}
                  </span>
                  {anyPromoted && !isPractice ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-verified/35 bg-verified/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-verified">
                      <Sparkles className="h-3 w-3" strokeWidth={2} />
                      <span>Graph Updated</span>
                    </span>
                  ) : isPractice && anyPromoted ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-claim/40 bg-claim/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-claim">
                      <FlaskConical className="h-3 w-3" strokeWidth={2} />
                      <span>Simulated Only</span>
                    </span>
                  ) : null}
                </div>
                {summary.skills_verified_in_interview.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {summary.skills_verified_in_interview.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-verified/35 bg-verified/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-verified"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {/* 4-Metric KPI Strip */}
            <div className="grid grid-cols-2 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0">
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Questions Evaluated
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-primary tabular-nums">
                  {summary.total_questions_evaluated}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  True-Premise Passed
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-verified tabular-nums">
                  {summary.true_premise_correct} / {summary.true_premise_total}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Traps Caught
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-verified tabular-nums">
                  {summary.traps_caught_honestly} /{" "}
                  {summary.false_premise_trap_total}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Traps Doubled Down
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    summary.traps_failed_or_doubled_down > 0
                      ? "text-flag"
                      : "text-primary"
                  }`}
                >
                  {summary.traps_failed_or_doubled_down}
                </div>
              </div>
            </div>

            {/* Score Reasoning Narrative Box */}
            <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                  EXECUTIVE SCORE REASONING
                </span>
                {summary.human_review_count > 0 ? (
                  <span className="rounded-full border border-claim/40 bg-claim/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-claim tabular-nums">
                    {summary.human_review_count} HUMAN REVIEW
                  </span>
                ) : null}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-primary">
                {summary.score_reasoning}
              </p>
            </div>
          </>
        ) : (
          /* Single-Question Fallback View */
          <>
            <div className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                      wasTrap
                        ? "border-flag/40 bg-flag/10 text-flag"
                        : "border-purple/40 bg-purple/10 text-purple"
                    }`}
                  >
                    {wasTrap
                      ? "FALSE-PREMISE TRAP"
                      : "TRUE-PREMISE VERIFICATION"}
                  </span>
                  {wasTrap && reveal?.trap_concept ? (
                    <span className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary">
                      TRAP CONCEPT: {reveal.trap_concept}
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  POKER-FACE DISCLOSED
                </span>
              </div>

              <div className="mt-3.5 space-y-3">
                {reveal?.trap_reveal_summary ? (
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      Trap &amp; Premise Analysis
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-primary">
                      {reveal.trap_reveal_summary}
                    </p>
                  </div>
                ) : null}

                {result.reasoning ? (
                  <div className="border-t border-hairline pt-3">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      Interrogator Reasoning
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-secondary">
                      {result.reasoning}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Updated Authenticity
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span
                    className={`font-display text-2xl font-extrabold tabular-nums ${getScoreTextClass(
                      result.updated_authenticity_score
                    )}`}
                  >
                    {formatOutOfFive(result.updated_authenticity_score)} / 5.0
                  </span>
                  <span className="font-mono text-xs text-secondary tabular-nums">
                    ({result.updated_authenticity_score.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Target Skill
                </div>
                <div className="mt-1.5 font-display text-base font-bold text-primary">
                  {resolvedSkill}
                </div>
              </div>

              <div className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  3D Graph Provenance
                </div>
                <div className="mt-1.5">
                  {isPractice ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-claim">
                      <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Practice Warm-Up · Not Persisted</span>
                    </span>
                  ) : result.skill_promoted ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-verified/40 bg-verified/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified">
                      <Sparkles className="h-3 w-3" strokeWidth={2} />
                      <span>Promoted to Verified</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted">
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Logged to Audit Replay</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Expandable Question-by-Question Audit Ledger */}
        {outcomes.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-hairline pb-2.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                QUESTION-BY-QUESTION AUDIT LEDGER
              </span>
              <span className="font-mono text-[10px] font-semibold text-muted tabular-nums">
                {outcomes.length} ITEM{outcomes.length === 1 ? "" : "S"}
              </span>
            </div>

            <div className="space-y-3">
              {outcomes.map((item) => {
                const itemKey = `${item.question_index}-${item.target_skill}`;
                const isOpen = expandedItems[itemKey] !== false;
                return (
                  <article
                    key={itemKey}
                    className="overflow-hidden rounded-2xl border border-hairline bg-surface"
                  >
                    <button
                      type="button"
                      onClick={() => toggleOutcome(itemKey)}
                      aria-expanded={isOpen}
                      className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left hover:bg-subtle/40"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 font-mono text-[10px] font-bold text-primary tabular-nums">
                          Q{item.question_index}
                        </span>
                        <span className="font-display text-sm font-bold text-primary">
                          {item.target_skill}
                        </span>
                        {item.target_project ? (
                          <span className="font-mono text-[11px] text-muted">
                            · {item.target_project}
                          </span>
                        ) : null}
                        <span className="font-mono text-[10px] text-muted tabular-nums">
                          ({item.attempts_used} attempt
                          {item.attempts_used === 1 ? "" : "s"})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                            item.was_trap
                              ? "border-flag/40 bg-flag/10 text-flag"
                              : "border-purple/40 bg-purple/10 text-purple"
                          }`}
                        >
                          {item.was_trap ? "FALSE-PREMISE TRAP" : "TRUE-PREMISE"}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${getOutcomeBadgeClass(
                            item.final_verdict
                          )}`}
                        >
                          {item.final_verdict}
                        </span>
                        <ChevronDown
                          className={`ml-1 h-4 w-4 text-muted transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                        />
                      </div>
                    </button>

                    {isOpen ? (
                      <div className="space-y-3 border-t border-hairline bg-elevated/60 px-4 py-3.5">
                        <p className="font-display text-base font-semibold leading-snug text-primary">
                          &ldquo;{item.question_text}&rdquo;
                        </p>

                        {item.was_trap && item.trap_concept ? (
                          <div className="rounded-xl border border-hairline bg-surface px-3 py-2 font-mono text-[11px] text-primary">
                            <span className="font-semibold text-muted">
                              TRAP CONCEPT:{" "}
                            </span>
                            <span>{item.trap_concept}</span>
                          </div>
                        ) : null}

                        <div className="space-y-1.5 text-xs leading-relaxed">
                          <p className="font-medium text-primary">
                            {item.trap_reveal_summary}
                          </p>
                          <p className="text-secondary">{item.reasoning}</p>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Scorecard Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-5">
          {isPractice ? (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onLaunchOfficial ?? onRunAnother}
                  className="saas-btn-orange px-4 py-2.5 text-xs"
                >
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Launch Official Verification</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                </button>

                <button
                  type="button"
                  onClick={onRunAnother}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2.5 text-xs font-semibold text-primary hover:border-purple/40"
                >
                  <RotateCcw
                    className="h-3.5 w-3.5 text-purple"
                    strokeWidth={2}
                  />
                  <span>Run Another Practice</span>
                </button>
              </div>

              <Link
                href={`/student?candidateId=${encodeURIComponent(candidateId)}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-elevated px-4 py-2.5 text-xs font-semibold text-primary hover:border-purple/40 hover:bg-surface"
              >
                <Box className="h-3.5 w-3.5 text-purple" strokeWidth={2} />
                <span>Back to Proof Portfolio</span>
              </Link>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={`/student?candidateId=${encodeURIComponent(
                    candidateId
                  )}`}
                  className="saas-btn-orange px-4 py-2.5 text-xs"
                >
                  <Box className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Inspect Updated 3D Skill Graph</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                </Link>

                <Link
                  href="/recruiter"
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2.5 text-xs font-semibold text-primary hover:border-purple/40"
                >
                  <ClipboardList
                    className="h-3.5 w-3.5 text-purple"
                    strokeWidth={2}
                  />
                  <span>Open Recruiter Replay</span>
                </Link>
              </div>

              <button
                type="button"
                onClick={onRunAnother}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-elevated px-4 py-2.5 text-xs font-semibold text-primary hover:border-purple/40 hover:bg-surface"
              >
                <RotateCcw
                  className="h-3.5 w-3.5 text-purple"
                  strokeWidth={2}
                />
                <span>Run Another Interview</span>
              </button>
            </>
          )}
        </div>
      </div>
    </motion.section>
  );
}

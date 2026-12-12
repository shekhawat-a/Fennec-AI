"use client";

import * as React from "react";
import { CheckCircle2, FileSearch, ShieldAlert, ShieldCheck } from "lucide-react";
import { AuditCoverageBadge } from "@/components/recruiter/AuditCoverageBadge";
import type { EvaluationSummaryPayload } from "@/types/skillproof";

interface EvaluationSummaryCardProps {
  summary: EvaluationSummaryPayload;
}

export function EvaluationSummaryCard({ summary }: EvaluationSummaryCardProps) {
  const hasEvaluations = summary.total_questions_evaluated > 0;

  return (
    <section
      aria-label="Forensic Score and Evaluation Summary"
      className="saas-card overflow-hidden"
    >
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-surface px-5 py-3.5">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4 w-4 text-purple" strokeWidth={2} />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
            SCORE &amp; EVALUATION REASONING
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {summary.audit_coverage ? (
            <AuditCoverageBadge
              coverage={summary.audit_coverage}
              showSubtext
            />
          ) : null}
          <span className="rounded-full border border-hairline bg-elevated px-3 py-0.5 font-mono text-[10px] font-semibold text-primary tabular-nums">
            {summary.total_questions_evaluated} QUESTION
            {summary.total_questions_evaluated === 1 ? "" : "S"} EVALUATED
          </span>
        </div>
      </div>

      {/* Soft Lavender Score Reasoning Callout + 4-Cell KPI Strip */}
      <div className="space-y-4 p-5">
        <div className="rounded-2xl border border-purple/20 bg-surface p-4 sm:p-5">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
            Score Reasoning
          </div>
          {hasEvaluations ? (
            <p className="mt-1.5 text-sm leading-relaxed text-primary">
              {summary.score_reasoning}
            </p>
          ) : (
            <div className="mt-1.5 space-y-2">
              <p className="text-sm leading-relaxed text-primary">
                No voice or text interrogation has been completed for this
                candidate yet. Current Suitability and Authenticity metrics
                reflect baseline resume claims and GitHub commit verification.
              </p>
              <p className="text-xs leading-relaxed text-secondary">
                {summary.score_reasoning}
              </p>
            </div>
          )}
        </div>

        {/* 4-Cell KPI Strip */}
        <div className="grid grid-cols-1 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {/* Total Questions Evaluated */}
          <div className="px-4 py-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Total Questions Evaluated
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
              {summary.total_questions_evaluated}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-muted tabular-nums">
              {summary.verified_skills_count}/{summary.total_skills_count} skills
              verified
            </div>
          </div>

          {/* True-Premise Passed / Wrong */}
          <div className="px-4 py-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              True-Premise Passed / Wrong
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
              {summary.true_premise_total}
              <span className="ml-1.5 text-xs font-normal text-muted">
                asked
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold tabular-nums">
              <span className="rounded-full bg-verified/12 px-2 py-0.5 text-verified">
                {summary.true_premise_correct} passed
              </span>
              <span
                className={`rounded-full px-2 py-0.5 ${
                  summary.true_premise_wrong > 0
                    ? "bg-flag/12 text-flag"
                    : "bg-elevated text-muted"
                }`}
              >
                {summary.true_premise_wrong} wrong
              </span>
            </div>
          </div>

          {/* False-Premise Traps Caught / Failed */}
          <div className="px-4 py-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              False-Premise Traps
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
              {summary.false_premise_trap_total}
              <span className="ml-1.5 text-xs font-normal text-muted">
                asked
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold tabular-nums">
              <span className="rounded-full bg-verified/12 px-2 py-0.5 text-verified">
                {summary.traps_caught_honestly} caught
              </span>
              <span
                className={`rounded-full px-2 py-0.5 ${
                  summary.traps_failed_or_doubled_down > 0
                    ? "bg-flag/12 text-flag"
                    : "bg-elevated text-muted"
                }`}
              >
                {summary.traps_failed_or_doubled_down} failed
              </span>
            </div>
          </div>

          {/* Human Review & Verified Skills */}
          <div className="px-4 py-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Human Review &amp; Verified Skills
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums ${
                  summary.human_review_count > 0 ? "text-claim" : "text-primary"
                }`}
              >
                {summary.human_review_count > 0 ? (
                  <ShieldAlert className="h-4 w-4" strokeWidth={2} />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-verified" strokeWidth={2} />
                )}
                <span>{summary.human_review_count} review</span>
              </span>
            </div>
            {summary.skills_verified_in_interview.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {summary.skills_verified_in_interview.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 rounded-full border border-verified/35 bg-verified/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-verified"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" strokeWidth={2} />
                    <span>{skill}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="mt-1 font-mono text-[10px] text-muted">
                No interview-promoted skills yet
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

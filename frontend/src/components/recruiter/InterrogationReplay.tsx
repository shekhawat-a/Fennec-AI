"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Mic,
  ShieldAlert,
} from "lucide-react";
import type {
  InterviewHistoryResponse,
  InterviewLogItem,
} from "@/types/skillproof";
import { EmptyState } from "@/components/ui/StateViews";

interface InterrogationReplayProps {
  history: InterviewHistoryResponse;
  candidateId?: string;
}

function getVerdictBadge(verdict: string): {
  label: string;
  className: string;
  Icon: typeof CheckCircle2;
} {
  switch (verdict.toUpperCase()) {
    case "VERIFIED":
      return {
        label: "VERIFIED",
        className: "border-verified/40 bg-verified/10 text-verified",
        Icon: CheckCircle2,
      };
    case "FOLLOW_UP":
      return {
        label: "FOLLOW_UP",
        className: "border-purple/40 bg-purple/10 text-purple",
        Icon: HelpCircle,
      };
    case "HUMAN_REVIEW":
      return {
        label: "HUMAN_REVIEW",
        className: "border-claim/40 bg-claim/10 text-claim",
        Icon: ShieldAlert,
      };
    case "FLAGGED":
      return {
        label: "FLAGGED",
        className: "border-flag/40 bg-flag/10 text-flag",
        Icon: AlertOctagon,
      };
    default:
      return {
        label: verdict.toUpperCase(),
        className: "border-hairline bg-surface text-muted",
        Icon: Clock,
      };
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function TimelineTurn({ log }: { log: InterviewLogItem }) {
  const verdictMeta = getVerdictBadge(log.verdict);
  const VerdictIcon = verdictMeta.Icon;

  return (
    <article className="relative pl-6">
      {/* Vertical hairline node */}
      <span
        aria-hidden="true"
        className={`absolute left-[-5px] top-4 h-2.5 w-2.5 rounded-full border-2 border-elevated ${
          log.is_trap ? "bg-flag" : "bg-purple"
        }`}
      />

      <div className="rounded-2xl border border-hairline bg-elevated p-4 shadow-2xs sm:p-5">
        {/* Meta strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                log.is_trap
                  ? "border-flag/40 bg-flag/10 text-flag"
                  : "border-purple/40 bg-purple/10 text-purple"
              }`}
            >
              {log.is_trap ? "FALSE-PREMISE TRAP" : "TRUE-PREMISE"}
            </span>
            <span className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-secondary tabular-nums">
              ATTEMPT #{log.attempt_number} · {log.interview_type}
            </span>
          </div>

          <span className="font-mono text-[10px] text-muted tabular-nums">
            {formatTimestamp(log.created_at)}
          </span>
        </div>

        {/* Question Asked */}
        <div className="mt-3.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            INTERROGATOR PROMPT
          </span>
          <p className="mt-1 font-display text-sm font-bold leading-relaxed text-primary">
            {log.question_text}
          </p>
        </div>

        {/* Candidate Transcript Quote */}
        <div className="mt-3.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            CANDIDATE TRANSCRIPT
          </span>
          <blockquote className="mt-1.5 rounded-xl border-l-4 border-purple/50 bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-primary">
            &ldquo;{log.candidate_answer}&rdquo;
          </blockquote>
        </div>

        {/* Verdict & AI Reasoning */}
        <div className="mt-3.5 flex flex-col gap-2 border-t border-hairline pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              DOUBLE-DOWN VERDICT
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${verdictMeta.className}`}
            >
              <VerdictIcon className="h-3 w-3" strokeWidth={2} />
              {verdictMeta.label}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-secondary">
            {log.reasoning}
          </p>
        </div>
      </div>
    </article>
  );
}

export function InterrogationReplay({
  history,
  candidateId,
}: InterrogationReplayProps) {
  const resolvedCandidateId = candidateId ?? history.candidate_id;
  return (
    <div className="space-y-5">
      {/* Verdict Count Strip */}
      <div className="grid grid-cols-3 divide-x divide-hairline overflow-hidden rounded-2xl border border-hairline bg-surface">
        <div className="px-4 py-3">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Verified
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-verified tabular-nums">
            {history.verified_count}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Human Review
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-claim tabular-nums">
            {history.human_review_count}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Flagged
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-flag tabular-nums">
            {history.flagged_count}
          </div>
        </div>
      </div>

      {/* Empty State vs Vertical Hairline Timeline */}
      {history.total_logs === 0 ? (
        <EmptyState
          icon={Mic}
          eyebrow="NO INTERROGATION LOGS"
          title="No Double-Down transcripts recorded."
          description="No live Voice Arena transcripts have been logged for this candidate yet."
          action={
            <Link
              href={`/interview?candidateId=${encodeURIComponent(
                resolvedCandidateId
              )}`}
              className="saas-btn-orange px-4 py-2 text-xs"
            >
              <Mic className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Start First Interrogation</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </Link>
          }
        />
      ) : (
        <div className="relative ml-2 space-y-4 border-l-2 border-hairline pb-1">
          {history.logs.map((log) => (
            <TimelineTurn key={log.id} log={log} />
          ))}
        </div>
      )}
    </div>
  );
}

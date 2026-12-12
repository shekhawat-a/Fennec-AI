"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  BriefcaseBusiness,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ingestJobDemand } from "@/lib/api";
import type {
  JobDemandIngestResponse,
  JobSkillDemandInput,
} from "@/types/skillproof";
import { ErrorBanner } from "@/components/ui/StateViews";

interface JobDemandDrawerProps {
  initialSkillName?: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

interface SkillRowDraft {
  id: number;
  skill_name: string;
  category: string;
  market_demand: number;
}

const CATEGORY_OPTIONS = [
  "General",
  "Backend",
  "Frontend",
  "Data & AI",
  "Cloud & DevOps",
  "Systems",
  "Security",
];

export function JobDemandDrawer({
  initialSkillName,
  onClose,
  onSuccess,
}: JobDemandDrawerProps) {
  const nextRowIdRef = React.useRef(2);
  const [targetRole, setTargetRole] = React.useState("General Tech");
  const [jobPostingsText, setJobPostingsText] = React.useState("");
  const [skillRows, setSkillRows] = React.useState<SkillRowDraft[]>(() =>
    initialSkillName && initialSkillName.trim()
      ? [
          {
            id: 1,
            skill_name: initialSkillName.trim(),
            category: "General",
            market_demand: 80,
          },
        ]
      : []
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<JobDemandIngestResponse | null>(
    null
  );

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const addSkillRow = () => {
    const id = nextRowIdRef.current;
    nextRowIdRef.current += 1;
    setSkillRows((prev) => [
      ...prev,
      { id, skill_name: "", category: "General", market_demand: 80 },
    ]);
  };

  const updateSkillRow = (id: number, patch: Partial<SkillRowDraft>) => {
    setSkillRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeSkillRow = (id: number) => {
    setSkillRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const jobDescriptions = jobPostingsText
      .split(/\r?\n\s*---\s*\r?\n/g)
      .map((chunk) => chunk.trim())
      .filter(Boolean);

    const skillDemands: JobSkillDemandInput[] = skillRows
      .filter((row) => row.skill_name.trim() !== "")
      .map((row) => ({
        skill_name: row.skill_name.trim(),
        category: row.category.trim() || "General",
        market_demand: Math.min(100, Math.max(0, Math.round(row.market_demand))),
      }));

    if (jobDescriptions.length === 0 && skillDemands.length === 0) {
      setError(
        "Paste at least one job description or add at least one structured skill demand."
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await ingestJobDemand({
        target_role: targetRole.trim() || "General Tech",
        job_descriptions: jobDescriptions,
        skill_demands: skillDemands,
      });
      setResult(response);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to ingest industry job demand."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={() => {
          if (!submitting) onClose();
        }}
        className="fixed inset-0 bg-[#211138]/40 backdrop-blur-xs"
        aria-hidden="true"
      />

      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        aria-label="Ingest Job Demand"
        className="fixed inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-hairline bg-elevated shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-hairline bg-surface px-5 py-4">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              MARKET DEMAND INGESTION
            </span>
            <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-primary">
              Ingest Market Job Demand
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close job demand drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-elevated text-secondary hover:border-purple/40 hover:text-primary disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto p-5"
        >
          <div>
            <label
              htmlFor="job-target-role"
              className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
            >
              Target Role Benchmark Scope
            </label>
            <input
              id="job-target-role"
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g. Backend Engineer, ML Engineer, General Tech"
              className="h-9 w-full rounded-[6px] border border-hairline bg-canvas px-3 text-xs text-primary focus:border-accent focus:outline-none"
            />
          </div>

          {/* Mode 1: Raw Job Descriptions */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="job-descriptions-textarea"
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
              >
                Raw Job Descriptions
              </label>
              <span className="font-mono text-[10px] text-muted">
                Separate multiple postings with ---
              </span>
            </div>
            <textarea
              id="job-descriptions-textarea"
              rows={6}
              value={jobPostingsText}
              onChange={(e) => setJobPostingsText(e.target.value)}
              placeholder={
                "Senior Backend Engineer — FastAPI, PostgreSQL, Docker, Kubernetes, Redis...\n---\nAI Platform Engineer — Python, LangGraph, RAG evaluation, CI/CD..."
              }
              className="w-full rounded-[6px] border border-hairline bg-canvas p-3 text-xs leading-relaxed text-primary placeholder:text-muted/60 focus:border-accent focus:outline-none"
            />
          </div>

          {/* Mode 2: Structured Skill Demands Builder */}
          <div className="space-y-3 border-t border-hairline pt-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  Structured Skill Demands
                </span>
                <span className="text-[11px] text-muted">
                  Add explicit skill weights (0–100) directly into benchmarks.
                </span>
              </div>
              <button
                type="button"
                onClick={addSkillRow}
                className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-subtle px-2.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-primary hover:border-primary/30"
              >
                <Plus className="h-3 w-3" strokeWidth={2} />
                <span>Add Skill</span>
              </button>
            </div>

            {skillRows.length === 0 ? (
              <div className="rounded-[6px] border border-dashed border-hairline bg-canvas px-4 py-4 text-center text-xs text-muted">
                No structured skill rows added. Paste job descriptions above or
                click &ldquo;Add Skill&rdquo;.
              </div>
            ) : (
              <div className="space-y-2.5">
                {skillRows.map((row) => (
                  <div
                    key={row.id}
                    className="space-y-2.5 rounded-[6px] border border-hairline bg-canvas p-3"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          aria-label="Skill name"
                          value={row.skill_name}
                          onChange={(e) =>
                            updateSkillRow(row.id, {
                              skill_name: e.target.value,
                            })
                          }
                          placeholder="Skill name (e.g. FastAPI)"
                          className="h-8 w-full rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-primary focus:border-accent focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <select
                          aria-label="Skill category"
                          value={row.category}
                          onChange={(e) =>
                            updateSkillRow(row.id, { category: e.target.value })
                          }
                          className="h-8 w-full rounded-[6px] border border-hairline bg-surface px-2 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
                        >
                          {CATEGORY_OPTIONS.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => removeSkillRow(row.id)}
                          aria-label="Remove skill row"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-hairline bg-surface text-muted hover:border-flag/40 hover:text-flag"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                        Demand
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        aria-label={`Market demand for ${row.skill_name || "skill"}`}
                        value={row.market_demand}
                        onChange={(e) =>
                          updateSkillRow(row.id, {
                            market_demand: Number(e.target.value),
                          })
                        }
                        className="h-1.5 flex-1 cursor-pointer accent-accent"
                      />
                      <span className="w-11 text-right font-mono text-xs font-semibold text-primary tabular-nums">
                        {row.market_demand}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error ? (
            <ErrorBanner title="Job Demand Ingestion Error" message={error} />
          ) : null}

          {result ? (
            <div className="space-y-3 rounded-[8px] border border-verified/40 bg-canvas p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                <div className="flex items-center gap-2 text-verified">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
                    Market Benchmarks Synchronized
                  </span>
                </div>
                <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {result.parser_provider}
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-hairline rounded-[6px] border border-hairline bg-surface">
                <div className="px-3 py-2">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Postings
                  </div>
                  <div className="font-mono text-base font-semibold text-primary tabular-nums">
                    {result.job_descriptions_processed}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Updated
                  </div>
                  <div className="font-mono text-base font-semibold text-verified tabular-nums">
                    {result.benchmarks_updated_count}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Created
                  </div>
                  <div className="font-mono text-base font-semibold text-accent tabular-nums">
                    {result.benchmarks_created_count}
                  </div>
                </div>
              </div>

              {result.items.length > 0 ? (
                <ul className="max-h-52 divide-y divide-hairline overflow-y-auto rounded-[6px] border border-hairline bg-surface">
                  {result.items.map((item) => (
                    <li
                      key={`${item.skill_name}-${item.target_role}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-primary">
                          {item.skill_name}
                        </span>
                        <span className="ml-2 font-mono text-[10px] text-muted tabular-nums">
                          Demand {item.market_demand}/100
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                          item.status === "updated"
                            ? "border-verified/40 bg-verified/10 text-verified"
                            : "border-accent/40 bg-accent/10 text-accent"
                        }`}
                      >
                        {item.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-primary hover:border-purple/35 disabled:opacity-50"
            >
              {result ? "Done" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="saas-btn-orange px-5 py-2 text-xs disabled:opacity-50 disabled:shadow-none"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BriefcaseBusiness className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>
                {submitting ? "Syncing Demand..." : "Ingest Job Demand"}
              </span>
            </button>
          </div>
        </form>
      </motion.aside>
    </div>
  );
}

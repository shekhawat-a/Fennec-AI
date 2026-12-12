"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { uploadResume } from "@/lib/api";
import type { ResumeUploadResponse } from "@/types/skillproof";
import { ErrorBanner } from "@/components/ui/StateViews";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const WORKFLOW_PILLS = [
  "1. Parse PDF",
  "2. Audit GitHub Commits",
  "3. Build 3D Proof Graph",
] as const;

const PARSING_STEPS = [
  {
    id: "extract",
    label: "Extracting PDF & embedded links",
    detail: "Scanning text layers, hyperlinks, and GitHub profile references",
  },
  {
    id: "structure",
    label: "Structuring skills & claims",
    detail: "Normalizing technical stack, categories, and project assertions",
  },
  {
    id: "persist",
    label: "Persisting to Neon",
    detail: "Writing candidate dossier and claim ledger to PostgreSQL",
  },
] as const;

interface ResumeUploadPanelProps {
  onUploadSuccess: (response: ResumeUploadResponse) => void;
  onClose?: () => void;
  isOnboarding?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validatePdfFile(file: File): string | null {
  const isPdfMime = file.type === "application/pdf";
  const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
  if (!isPdfMime && !isPdfExt) {
    return `"${file.name}" is not a PDF document. Upload a valid .pdf resume file.`;
  }
  if (file.size === 0) {
    return `"${file.name}" appears to be empty (0 bytes).`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}" (${formatBytes(file.size)}) exceeds the 10 MB limit.`;
  }
  return null;
}

export function ResumeUploadPanel({
  onUploadSuccess,
  onClose,
  isOnboarding = false,
}: ResumeUploadPanelProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [githubOverride, setGithubOverride] = React.useState("");
  const [isDragging, setIsDragging] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [parsingStep, setParsingStep] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [receipt, setReceipt] = React.useState<ResumeUploadResponse | null>(null);

  React.useEffect(() => {
    if (!isUploading) return;
    const t1 = window.setTimeout(() => {
      setParsingStep((prev) => (prev < 1 ? 1 : prev));
    }, 1100);
    const t2 = window.setTimeout(() => {
      setParsingStep((prev) => (prev < 2 ? 2 : prev));
    }, 2400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isUploading]);

  const handleSelectFile = React.useCallback((file: File | null) => {
    if (!file) return;
    const validationError = validatePdfFile(file);
    if (validationError) {
      setSelectedFile(null);
      setError(validationError);
      return;
    }
    setError(null);
    setReceipt(null);
    setSelectedFile(file);
  }, []);

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isUploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    const dropped = event.dataTransfer.files?.[0] ?? null;
    handleSelectFile(dropped);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile || isUploading) return;

    const cleanOverride = githubOverride.trim().replace(/^@+/, "");
    setError(null);
    setReceipt(null);
    setParsingStep(0);
    setIsUploading(true);

    try {
      const result = await uploadResume(
        selectedFile,
        cleanOverride || undefined
      );
      setParsingStep(2);
      setReceipt(result);
      setSelectedFile(null);
      setGithubOverride("");
      onUploadSuccess(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to parse and ingest resume PDF."
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section
      aria-label="Universal PDF Resume Dropzone"
      className="saas-card p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-purple/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              {isOnboarding ? "ONBOARDING INGEST" : "RESUME INGESTION"}
            </span>
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
              PDF · MAX 10 MB
            </span>
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-primary sm:text-3xl">
            {isOnboarding
              ? "Ingest your first candidate resume"
              : "Upload PDF Resume for Claim Extraction"}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-secondary">
            Extracts embedded GitHub links, claimed projects, and skill
            assertions into a verifiable 3D Proof Portfolio.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
            {WORKFLOW_PILLS.map((label) => (
              <span
                key={label}
                className="rounded-full border border-hairline bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold text-secondary"
              >
                {label}
              </span>
            ))}
          </div>

          {onClose && !isOnboarding ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close resume upload panel"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-surface text-secondary hover:border-purple/40 hover:text-primary"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile Step Pills */}
      <div className="mt-3 flex flex-wrap gap-1.5 lg:hidden">
        {WORKFLOW_PILLS.map((label) => (
          <span
            key={label}
            className="rounded-full border border-hairline bg-surface px-2.5 py-1 font-mono text-[10px] font-semibold text-secondary"
          >
            {label}
          </span>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* Royal-Purple Dashed Dropzone */}
        <div
          onDragEnter={handleDragOver}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => {
            if (!isUploading) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !isUploading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={isUploading ? -1 : 0}
          aria-label="Drop a PDF resume or press Enter to choose a file"
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            isDragging
              ? "border-purple bg-purple/10"
              : selectedFile
              ? "border-verified/60 bg-verified/5"
              : "border-purple/35 bg-surface hover:border-purple hover:bg-purple/5"
          } ${isUploading ? "pointer-events-none opacity-75" : ""}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            disabled={isUploading}
            onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              handleSelectFile(picked);
              e.target.value = "";
            }}
            className="sr-only"
          />

          {selectedFile ? (
            <div className="flex w-full max-w-md flex-col items-center gap-2">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-verified/35 bg-verified/10 text-verified">
                <FileText className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="font-mono text-xs font-semibold text-primary break-all">
                {selectedFile.name}
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px] text-secondary tabular-nums">
                <span>{formatBytes(selectedFile.size)}</span>
                <span>·</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFile(null);
                    setError(null);
                  }}
                  className="font-semibold text-flag hover:underline"
                >
                  Clear selection
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-purple/25 bg-purple/10 text-purple transition-transform group-hover:scale-105">
                <FileUp className="h-5 w-5" strokeWidth={2} />
              </span>
              <p className="font-display text-sm font-bold text-primary">
                Drop a candidate PDF resume here, or{" "}
                <span className="text-purple underline underline-offset-4">
                  browse files
                </span>
              </p>
              <p className="font-mono text-[11px] text-muted">
                Accepted: .pdf up to 10 MB · Embedded URLs &amp; GitHub links
                extracted automatically
              </p>
            </div>
          )}
        </div>

        {/* GitHub Username Override + Vibrant Orange Submit */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-8">
            <label
              htmlFor="resume-github-override"
              className="mb-1.5 block text-xs font-semibold text-secondary"
            >
              GitHub Username Override{" "}
              <span className="font-normal text-muted">(Optional)</span>
            </label>
            <input
              id="resume-github-override"
              type="text"
              value={githubOverride}
              disabled={isUploading}
              onChange={(e) => setGithubOverride(e.target.value)}
              placeholder="e.g. torvalds (auto-detected from PDF links if blank)"
              className="h-11 w-full rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-xs text-primary placeholder:font-sans placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-4">
            <button
              type="submit"
              disabled={!selectedFile || isUploading}
              className="saas-btn-orange h-11 w-full px-4 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  <span>Parsing Resume...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" strokeWidth={2} />
                  <span>Extract &amp; Ingest PDF</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Multi-step Animated Parsing Telemetry */}
        <AnimatePresence>
          {isUploading ? (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div
                aria-live="polite"
                className="rounded-2xl border border-hairline bg-surface p-4"
              >
                <div className="mb-3 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                  <span>INGESTION PIPELINE ACTIVE</span>
                  <span className="tabular-nums">
                    STEP {parsingStep + 1} / {PARSING_STEPS.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {PARSING_STEPS.map((step, idx) => {
                    const isDone = idx < parsingStep;
                    const isCurrent = idx === parsingStep;
                    return (
                      <div
                        key={step.id}
                        className={`rounded-xl border px-3.5 py-3 transition-colors ${
                          isCurrent
                            ? "border-purple/50 bg-elevated shadow-2xs"
                            : isDone
                            ? "border-verified/40 bg-elevated"
                            : "border-hairline bg-canvas/50 opacity-60"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isDone ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-verified"
                              strokeWidth={2}
                            />
                          ) : isCurrent ? (
                            <Loader2
                              className="h-4 w-4 shrink-0 animate-spin text-purple"
                              strokeWidth={2}
                            />
                          ) : (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-hairline" />
                          )}
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {step.label}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-secondary">
                          {step.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Error Banner */}
        {error ? (
          <ErrorBanner title="Resume Extraction Failed" message={error} />
        ) : null}

        {/* Inline Success Receipt */}
        <AnimatePresence>
          {receipt ? (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              role="status"
              className="rounded-2xl border border-verified/40 bg-verified/5 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-verified" strokeWidth={2} />
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-verified">
                    INGESTION RECEIPT · DOSSIER CREATED
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-muted hover:text-primary"
                >
                  Dismiss
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    Candidate ID
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                    {receipt.candidate_id}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    Parser Provider
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-primary">
                    {receipt.parser_provider}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    Skills Extracted
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                    {receipt.extracted_skills_count}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    Projects Extracted
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                    {receipt.extracted_projects_count}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    GitHub Handle
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-primary">
                    {receipt.github_username
                      ? `@${receipt.github_username}`
                      : "Not detected"}
                  </div>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </form>
    </section>
  );
}

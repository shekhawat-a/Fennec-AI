"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { uploadSyllabus } from "@/lib/api";
import type { SyllabusUploadResponse } from "@/types/skillproof";
import { ErrorBanner } from "@/components/ui/StateViews";

interface SyllabusUploadDrawerProps {
  onClose: () => void;
  onSuccess: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SyllabusUploadDrawer({
  onClose,
  onSuccess,
}: SyllabusUploadDrawerProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [departmentName, setDepartmentName] = React.useState(
    "Computer Science & Engineering"
  );
  const [targetRole, setTargetRole] = React.useState("General Tech");
  const [resetMissing, setResetMissing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<SyllabusUploadResponse | null>(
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

  const validateAndSelectFile = (candidate: File | null) => {
    if (!candidate) return;
    if (!candidate.name.toLowerCase().endsWith(".pdf")) {
      setError("Invalid file type. Only .pdf syllabus files are accepted.");
      setFile(null);
      return;
    }
    if (candidate.size === 0) {
      setError("Selected PDF file is empty.");
      setFile(null);
      return;
    }
    if (candidate.size > MAX_BYTES) {
      setError("Selected PDF exceeds the 10 MB size limit.");
      setFile(null);
      return;
    }
    setError(null);
    setResult(null);
    setFile(candidate);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      setError("Select a syllabus PDF file before uploading.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await uploadSyllabus(file, {
        department_name:
          departmentName.trim() || "Computer Science & Engineering",
        target_role: targetRole.trim() || "General Tech",
        reset_missing_in_syllabus: resetMissing,
      });
      setResult(response);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to ingest syllabus PDF."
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
        aria-label="Upload Syllabus PDF"
        className="fixed inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-hairline bg-elevated shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-hairline bg-surface px-5 py-4">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              SYLLABUS BENCHMARK INGESTION
            </span>
            <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-primary">
              Upload Department Syllabus PDF
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close syllabus drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-elevated text-secondary hover:border-purple/40 hover:text-primary disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto p-5"
        >
          {/* Dropzone */}
          <div>
            <span className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Syllabus Document (.pdf, max 10 MB)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) =>
                validateAndSelectFile(e.target.files?.[0] ?? null)
              }
              className="sr-only"
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                validateAndSelectFile(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? "border-purple bg-purple/10"
                  : "border-purple/35 bg-surface hover:border-purple hover:bg-purple/5"
              }`}
            >
              {file ? (
                <div className="flex flex-col items-center gap-1.5">
                  <FileText
                    className="h-6 w-6 text-verified"
                    strokeWidth={1.75}
                  />
                  <span className="text-xs font-medium text-primary">
                    {file.name}
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {formatBytes(file.size)} · Click or drop to replace
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="h-5 w-5 text-muted" strokeWidth={1.75} />
                  <p className="text-xs font-medium text-primary">
                    Drop course syllabus PDF here, or click to browse
                  </p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                    EXTRACTS COURSE MODULES &amp; BENCHMARK COVERAGE
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="syllabus-dept"
                className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
              >
                Department Name
              </label>
              <input
                id="syllabus-dept"
                type="text"
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                className="h-9 w-full rounded-[6px] border border-hairline bg-canvas px-3 text-xs text-primary focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="syllabus-role"
                className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
              >
                Target Role Scope
              </label>
              <input
                id="syllabus-role"
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Backend Engineer, General Tech"
                className="h-9 w-full rounded-[6px] border border-hairline bg-canvas px-3 text-xs text-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-[6px] border border-hairline bg-canvas p-3">
            <input
              type="checkbox"
              checked={resetMissing}
              onChange={(e) => setResetMissing(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded-[3px] accent-accent"
            />
            <div>
              <span className="block text-xs font-medium text-primary">
                Reset unmatched syllabus topics
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                Mark existing benchmarks within this target role as{" "}
                <code className="font-mono text-[10px]">in_syllabus = false</code>{" "}
                if they are absent from this uploaded PDF.
              </span>
            </div>
          </label>

          {error ? (
            <ErrorBanner title="Syllabus Ingestion Error" message={error} />
          ) : null}

          {result ? (
            <div className="space-y-3 rounded-[8px] border border-verified/40 bg-canvas p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
                <div className="flex items-center gap-2 text-verified">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em]">
                    Syllabus Benchmarks Updated
                  </span>
                </div>
                <span className="rounded-[4px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {result.parser_provider}
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-hairline rounded-[6px] border border-hairline bg-surface">
                <div className="px-3 py-2">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Topics
                  </div>
                  <div className="font-mono text-base font-semibold text-primary tabular-nums">
                    {result.extracted_topics_count}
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

              {result.skills.length > 0 ? (
                <ul className="max-h-52 divide-y divide-hairline overflow-y-auto rounded-[6px] border border-hairline bg-surface">
                  {result.skills.map((skill) => (
                    <li
                      key={`${skill.skill_name}-${skill.status}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-primary">
                          {skill.skill_name}
                        </span>
                        {skill.syllabus_topic ? (
                          <span className="ml-2 text-[11px] text-muted">
                            · {skill.syllabus_topic}
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                          skill.status === "matched_updated"
                            ? "border-verified/40 bg-verified/10 text-verified"
                            : "border-accent/40 bg-accent/10 text-accent"
                        }`}
                      >
                        {skill.status === "matched_updated"
                          ? "UPDATED"
                          : "ADDED"}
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
              disabled={submitting || !file}
              className="saas-btn-orange px-5 py-2 text-xs disabled:opacity-50 disabled:shadow-none"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>
                {submitting ? "Parsing Syllabus..." : "Ingest Syllabus PDF"}
              </span>
            </button>
          </div>
        </form>
      </motion.aside>
    </div>
  );
}

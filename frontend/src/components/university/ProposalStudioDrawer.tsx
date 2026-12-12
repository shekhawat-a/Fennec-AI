"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { exportCurriculumProposal } from "@/lib/api";
import type { ProposalExportResponse } from "@/types/skillproof";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface ProposalStudioDrawerProps {
  defaultTargetRole?: string;
  onClose: () => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={`code-${keyIdx++}`}
          className="rounded-[4px] border border-hairline bg-subtle px-1 py-0.5 font-mono text-[11px] text-primary"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong
          key={`bold-${keyIdx++}`}
          className="font-semibold text-primary"
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(
        <em key={`em-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function MarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push(
        <hr key={`hr-${blockKey++}`} className="my-4 border-hairline" />
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h1
          key={`h1-${blockKey++}`}
          className="font-display text-2xl font-bold leading-tight tracking-tight text-primary"
        >
          {renderInlineMarkdown(trimmed.slice(2).trim())}
        </h1>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h2
          key={`h2-${blockKey++}`}
          className="mt-5 border-b border-hairline pb-1.5 font-display text-xl font-bold tracking-tight text-primary"
        >
          {renderInlineMarkdown(trimmed.slice(3).trim())}
        </h2>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h3
          key={`h3-${blockKey++}`}
          className="mt-4 text-xs font-semibold uppercase tracking-[0.06em] text-primary"
        >
          {renderInlineMarkdown(trimmed.slice(4).trim())}
        </h3>
      );
      i += 1;
      continue;
    }

    // Markdown Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = parseTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseTableCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`table-${blockKey++}`}
          className="my-3 overflow-x-auto rounded-[6px] border border-hairline"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-hairline bg-subtle font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
              <tr>
                {headers.map((head, idx) => (
                  <th key={idx} className="px-3 py-2 font-medium">
                    {renderInlineMarkdown(head)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline bg-surface">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-primary/90">
                      {renderInlineMarkdown(row[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered List
    if (/^[-*]\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="my-2 space-y-1.5 pl-4 text-xs leading-relaxed text-muted"
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="list-disc marker:text-accent">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered List
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="my-2 space-y-1.5 pl-4 text-xs leading-relaxed text-muted"
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="list-decimal marker:font-mono marker:text-primary">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`quote-${blockKey++}`}
          className="my-2 border-l-2 border-accent bg-subtle/50 px-3 py-2 text-xs leading-relaxed text-muted"
        >
          {renderInlineMarkdown(quoteLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    // Paragraph
    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("#") &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("> ") &&
      !/^---+$/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }

    blocks.push(
      <p
        key={`p-${blockKey++}`}
        className="my-2 text-xs leading-relaxed text-muted"
      >
        {renderInlineMarkdown(paragraphLines.join(" "))}
      </p>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}

export function ProposalStudioDrawer({
  defaultTargetRole = "",
  onClose,
}: ProposalStudioDrawerProps) {
  const [departmentName, setDepartmentName] = React.useState(
    "Computer Science & Engineering"
  );
  const [academicTerm, setAcademicTerm] = React.useState(
    "Upcoming Academic Year"
  );
  const [targetRole, setTargetRole] = React.useState(defaultTargetRole);
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [proposal, setProposal] = React.useState<ProposalExportResponse | null>(
    null
  );
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !generating) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, generating]);

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    setGenerating(true);
    setError(null);
    setCopied(false);
    try {
      const response = await exportCurriculumProposal({
        department_name:
          departmentName.trim() || "Computer Science & Engineering",
        academic_term: academicTerm.trim() || "Upcoming Academic Year",
        target_role: targetRole.trim() || null,
      });
      setProposal(response);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate curriculum modernization proposal."
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!proposal) return;
    try {
      await navigator.clipboard.writeText(proposal.proposal_markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  };

  const handleDownload = () => {
    if (!proposal) return;
    const slug = proposal.department_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const filename = `curriculum-proposal-${slug || "department"}.md`;
    const blob = new Blob([proposal.proposal_markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={() => {
          if (!generating) onClose();
        }}
        className="fixed inset-0 bg-[#211138]/40 backdrop-blur-xs"
        aria-hidden="true"
      />

      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        aria-label="AI Curriculum Proposal Studio"
        className="fixed inset-y-0 right-0 flex w-full max-w-2xl flex-col border-l border-hairline bg-elevated shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline bg-surface px-5 py-4">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              EXECUTIVE PROPOSAL EXPORT
            </span>
            <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-primary">
              AI Curriculum Proposal Studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={generating}
            aria-label="Close proposal studio"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-elevated text-secondary hover:border-purple/40 hover:text-primary disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Parameters Form */}
          <form
            onSubmit={handleGenerate}
            className="space-y-4 rounded-[8px] border border-hairline bg-canvas p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="proposal-dept"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
                >
                  Department Name
                </label>
                <input
                  id="proposal-dept"
                  type="text"
                  value={departmentName}
                  onChange={(e) => setDepartmentName(e.target.value)}
                  className="h-9 w-full rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-primary focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="proposal-term"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
                >
                  Academic Term
                </label>
                <input
                  id="proposal-term"
                  type="text"
                  value={academicTerm}
                  onChange={(e) => setAcademicTerm(e.target.value)}
                  className="h-9 w-full rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-primary focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="proposal-role"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
                >
                  Target Role (Optional)
                </label>
                <input
                  id="proposal-role"
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="All Tech Roles"
                  className="h-9 w-full rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-primary focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
              <span className="font-mono text-[10px] text-muted">
                Synthesizes live Neon DB curriculum gaps into an executive
                syllabus roadmap.
              </span>
              <button
                type="submit"
                disabled={generating}
                className="saas-btn-orange px-5 py-2 text-xs disabled:opacity-50 disabled:shadow-none"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>
                  {generating
                    ? "Synthesizing Proposal..."
                    : proposal
                    ? "Regenerate Proposal"
                    : "Generate Proposal"}
                </span>
              </button>
            </div>
          </form>

          {error ? (
            <ErrorBanner title="Proposal Synthesis Error" message={error} />
          ) : null}

          {generating ? (
            <LoadingSkeleton variant="card" rows={6} />
          ) : proposal ? (
            <div className="space-y-3">
              {/* Metadata & Export Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-hairline bg-canvas px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-[4px] border border-accent/40 bg-accent/10 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-accent">
                    {proposal.provider}
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {new Date(proposal.generated_at).toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-primary hover:border-primary/30"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-verified" strokeWidth={2} />
                        <span className="text-verified">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" strokeWidth={1.75} />
                        <span>Copy Markdown</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="saas-btn-orange px-3.5 py-1.5 font-mono text-[11px]"
                  >
                    <Download className="h-3 w-3" strokeWidth={1.75} />
                    <span>Download .md</span>
                  </button>
                </div>
              </div>

              {/* Rendered Proposal Document */}
              <article className="rounded-[8px] border border-hairline bg-surface p-5 sm:p-6">
                <MarkdownPreview markdown={proposal.proposal_markdown} />
              </article>
            </div>
          ) : (
            <div className="flex flex-col items-start rounded-[8px] border border-hairline bg-canvas p-6">
              <FileSpreadsheet
                className="h-5 w-5 text-muted"
                strokeWidth={1.75}
              />
              <h3 className="mt-3 font-display text-xl font-bold text-primary">
                Ready to draft curriculum modernization proposal
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Adjust the department metadata above and click{" "}
                <strong className="text-primary">Generate Proposal</strong> to
                produce an executive Markdown roadmap grounded in live student
                proof and industry demand metrics.
              </p>
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}

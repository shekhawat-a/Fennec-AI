"use client";

import * as React from "react";
import { FileText, FolderGit2 } from "lucide-react";
import type { ExtractedProject } from "@/types/skillproof";

interface ResumeDossierPanelProps {
  resumeSummary: string | null;
  claimedProjects: Array<Partial<ExtractedProject> & Record<string, unknown>>;
}

export function ResumeDossierPanel({
  resumeSummary,
  claimedProjects,
}: ResumeDossierPanelProps) {
  return (
    <aside
      aria-label="Resume Dossier and Claimed Projects"
      className="space-y-5"
    >
      {/* Resume Summary Block */}
      <section className="saas-card p-5">
        <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-purple" strokeWidth={2} />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              RESUME DOSSIER
            </span>
          </div>
          <span className="font-mono text-[10px] text-muted">
            EXTRACTED SUMMARY
          </span>
        </div>

        {resumeSummary && resumeSummary.trim() ? (
          <p className="mt-3.5 text-sm leading-relaxed text-primary">
            {resumeSummary}
          </p>
        ) : (
          <p className="mt-3.5 text-xs leading-relaxed text-muted">
            No narrative resume summary was recorded for this candidate profile.
          </p>
        )}
      </section>

      {/* Claimed Projects List */}
      <section className="saas-card p-5">
        <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-purple" strokeWidth={2} />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              CLAIMED PROJECTS
            </span>
          </div>
          <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-secondary tabular-nums">
            {claimedProjects.length} RECORDED
          </span>
        </div>

        {claimedProjects.length === 0 ? (
          <p className="mt-3.5 text-xs leading-relaxed text-muted">
            No project assertions extracted for this candidate yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {claimedProjects.map((proj, index) => {
              const title =
                typeof proj.title === "string" && proj.title.trim()
                  ? proj.title.trim()
                  : `Claimed Project ${index + 1}`;
              const description =
                typeof proj.description === "string"
                  ? proj.description.trim()
                  : "";
              const techStack = Array.isArray(proj.tech_stack)
                ? proj.tech_stack.filter(
                    (item): item is string =>
                      typeof item === "string" && item.trim() !== ""
                  )
                : [];
              const keyClaims = Array.isArray(proj.key_claims)
                ? proj.key_claims.filter(
                    (item): item is string =>
                      typeof item === "string" && item.trim() !== ""
                  )
                : [];

              return (
                <article
                  key={`${title}-${index}`}
                  className="rounded-2xl border border-hairline bg-surface p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-bold leading-snug tracking-tight text-primary">
                      {title}
                    </h3>
                    <span className="font-mono text-[10px] font-semibold text-muted tabular-nums">
                      #{String(index + 1).padStart(2, "0")}
                    </span>
                  </div>

                  {description ? (
                    <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                      {description}
                    </p>
                  ) : null}

                  {techStack.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {techStack.map((tech) => (
                        <span
                          key={tech}
                          className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {keyClaims.length > 0 ? (
                    <div className="mt-3 border-t border-hairline pt-2.5">
                      <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                        Verifiable Key Claims
                      </div>
                      <ul className="space-y-1.5">
                        {keyClaims.map((claim, cIdx) => (
                          <li
                            key={cIdx}
                            className="flex items-start gap-2 text-xs leading-relaxed text-secondary"
                          >
                            <span className="mt-0.5 font-mono text-[10px] font-bold text-purple">
                              →
                            </span>
                            <span>{claim}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}

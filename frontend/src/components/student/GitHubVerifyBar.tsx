"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, GitBranch, Loader2, ShieldCheck, X } from "lucide-react";
import { verifyGitHub } from "@/lib/api";
import type { GitHubVerifyResponse } from "@/types/skillproof";
import { ErrorBanner } from "@/components/ui/StateViews";

const REPO_DEPTH_OPTIONS = [4, 6, 10] as const;

interface GitHubVerifyBarProps {
  candidateId: string;
  initialGithubUsername: string | null;
  onVerified: (result: GitHubVerifyResponse) => void;
}

export function GitHubVerifyBar({
  candidateId,
  initialGithubUsername,
  onVerified,
}: GitHubVerifyBarProps) {
  const [draftUsernames, setDraftUsernames] = React.useState<
    Record<string, string>
  >({});
  const [maxRepos, setMaxRepos] =
    React.useState<(typeof REPO_DEPTH_OPTIONS)[number]>(6);
  const [isVerifying, setIsVerifying] = React.useState(false);
  const [verifyError, setVerifyError] = React.useState<{
    candidateId: string;
    message: string;
  } | null>(null);
  const [proofDiff, setProofDiff] = React.useState<{
    candidateId: string;
    data: GitHubVerifyResponse;
  } | null>(null);

  const githubUsername =
    draftUsernames[candidateId] ?? initialGithubUsername ?? "";

  const activeError =
    verifyError && verifyError.candidateId === candidateId
      ? verifyError.message
      : null;

  const activeProofDiff =
    proofDiff && proofDiff.candidateId === candidateId ? proofDiff.data : null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = githubUsername.trim().replace(/^@+/, "");
    if (!cleaned) {
      setVerifyError({
        candidateId,
        message:
          "Enter a GitHub username to inspect public repositories and commit evidence.",
      });
      return;
    }

    setVerifyError(null);
    setIsVerifying(true);

    try {
      const response = await verifyGitHub(candidateId, {
        github_username: cleaned,
        max_repos: maxRepos,
      });
      setDraftUsernames((prev) => ({
        ...prev,
        [candidateId]: response.github_username,
      }));
      setProofDiff({ candidateId, data: response });
      onVerified(response);
    } catch (err) {
      setVerifyError({
        candidateId,
        message:
          err instanceof Error
            ? err.message
            : "GitHub commit verification failed.",
      });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <section
      aria-label="Live GitHub Commit Verification Bar"
      className="saas-card p-4 sm:p-5"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
          {/* GitHub Username Input */}
          <div className="min-w-0 flex-1">
            <label
              htmlFor="github-verify-username"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-secondary"
            >
              <GitBranch className="h-3.5 w-3.5 text-purple" strokeWidth={2} />
              <span>GitHub Handle for Commit Proof</span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-muted">
                @
              </span>
              <input
                id="github-verify-username"
                type="text"
                value={githubUsername}
                disabled={isVerifying}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftUsernames((prev) => ({
                    ...prev,
                    [candidateId]: val,
                  }));
                }}
                placeholder="username"
                className="h-10 w-full rounded-xl border border-hairline bg-surface pl-8 pr-3.5 font-mono text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          {/* Compact max_repos Selector */}
          <div className="shrink-0">
            <span className="mb-1.5 block text-xs font-semibold text-secondary">
              Max Repos
            </span>
            <div
              role="group"
              aria-label="Maximum repositories to analyze"
              className="inline-flex h-10 items-center rounded-xl border border-hairline bg-surface p-1"
            >
              {REPO_DEPTH_OPTIONS.map((count) => {
                const selected = maxRepos === count;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={isVerifying}
                    onClick={() => setMaxRepos(count)}
                    className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                      selected
                        ? "bg-purple text-white shadow-xs"
                        : "text-secondary hover:text-primary"
                    }`}
                  >
                    {count}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={isVerifying || !githubUsername.trim()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-purple px-5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-purple-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                <span>Scanning Commits...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Verify via GitHub Commits</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Error State */}
      {activeError ? (
        <div className="mt-3.5">
          <ErrorBanner
            title="GitHub Verification Error"
            message={activeError}
          />
        </div>
      ) : null}

      {/* Crisp Inline Proof Diff Banner */}
      <AnimatePresence>
        {activeProofDiff ? (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            role="status"
            className="mt-4 rounded-2xl border border-verified/35 bg-verified/5 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2
                  className="h-4 w-4 text-verified"
                  strokeWidth={2}
                />
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-verified">
                  GITHUB PROOF DIFF · @{activeProofDiff.github_username}
                </span>
                <span className="font-mono text-[10px] text-secondary tabular-nums">
                  ({activeProofDiff.repos_analyzed} repos ·{" "}
                  {activeProofDiff.commits_analyzed} commits analyzed)
                </span>
              </div>

              <button
                type="button"
                onClick={() => setProofDiff(null)}
                aria-label="Dismiss GitHub proof diff"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-primary"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                  Claims Promoted
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-verified tabular-nums">
                  +{activeProofDiff.verified_claims_count} verified
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                  Newly Discovered
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-purple tabular-nums">
                  +{activeProofDiff.newly_discovered_count} skills
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                  Unverified Remaining
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-claim tabular-nums">
                  {activeProofDiff.unverified_remaining_count}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                  Updated Suitability
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-primary tabular-nums">
                  {activeProofDiff.updated_suitability_score.toFixed(1)}/100
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

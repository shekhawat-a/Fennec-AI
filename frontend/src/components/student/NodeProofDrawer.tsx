"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Layers,
  ShieldAlert,
  UserCheck,
  Video,
  X,
} from "lucide-react";
import type { GraphLink, GraphNode } from "@/types/skillproof";

interface NodeProofDrawerProps {
  node: GraphNode | null;
  nodes: GraphNode[];
  links: GraphLink[];
  candidateId: string;
  targetRole: string;
  candidateSummary?: string | null;
  allowVoiceLaunch?: boolean;
  isFullscreen?: boolean;
  onSelectNode: (node: GraphNode) => void;
  onClose: () => void;
}

export function NodeProofDrawer({
  node,
  nodes,
  links,
  candidateId,
  targetRole,
  candidateSummary,
  allowVoiceLaunch = true,
  isFullscreen = false,
  onSelectNode,
  onClose,
}: NodeProofDrawerProps) {
  React.useEffect(() => {
    if (!node) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [node, onClose]);

  const { connectedNodes, connectedProjects, connectedSkills } =
    React.useMemo(() => {
      if (!node) {
        return {
          connectedNodes: [] as GraphNode[],
          connectedProjects: [] as GraphNode[],
          connectedSkills: [] as GraphNode[],
        };
      }
      const nodeById = new Map<string, GraphNode>();
      for (const n of nodes) {
        nodeById.set(n.id, n);
      }

      const neighborIds = new Set<string>();
      for (const link of links) {
        if (link.source === node.id) neighborIds.add(link.target);
        if (link.target === node.id) neighborIds.add(link.source);
      }

      const neighbors = Array.from(neighborIds)
        .map((id) => nodeById.get(id))
        .filter((item): item is GraphNode => Boolean(item));

      const projects = neighbors.filter((n) => n.group === "project");
      let skills = neighbors.filter((n) => n.group === "skill");

      if (node.group === "candidate") {
        skills = nodes.filter((n) => n.group === "skill");
      } else if (node.group === "category" && skills.length === 0) {
        skills = nodes.filter(
          (n) =>
            n.group === "skill" &&
            n.category?.toLowerCase() === node.label.toLowerCase()
        );
      }

      return {
        connectedNodes: neighbors,
        connectedProjects: projects,
        connectedSkills: skills,
      };
    }, [node, nodes, links]);

  const verifiedSkillsCount = connectedSkills.filter(
    (s) => s.is_verified === true
  ).length;
  const unverifiedSkillsCount = connectedSkills.length - verifiedSkillsCount;

  const skillScorePct =
    node && typeof node.score === "number"
      ? Math.min(100, Math.max(0, Math.round((node.score / 5) * 100)))
      : 0;

  return (
    <AnimatePresence>
      {node ? (
        <>
          {/* Mobile Backdrop */}
          <motion.div
            key="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            aria-hidden="true"
            className={`fixed inset-0 bg-[#211138]/40 backdrop-blur-xs md:hidden ${
              isFullscreen ? "z-[105]" : "z-40"
            }`}
          />

          {/* Side Proof Card (Floating Glass in Fullscreen / Inline Overlay) */}
          <motion.aside
            key="drawer-panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Node proof inspector"
            className={
              isFullscreen
                ? "fixed inset-y-3 right-3 z-[110] flex w-[calc(100%-1.5rem)] max-w-md flex-col overflow-hidden rounded-2xl border border-hairline bg-elevated/95 shadow-2xl backdrop-blur-xl sm:inset-y-4 sm:right-4"
                : "fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-hairline bg-elevated shadow-2xl md:absolute md:inset-y-0 md:right-0 md:z-20 md:w-96 md:max-w-none"
            }
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-2 border-b border-hairline bg-surface px-4 py-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                NODE PROOF INSPECTOR · {node.group.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close node proof drawer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline bg-elevated text-secondary hover:border-purple/40 hover:text-primary"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* SKILL NODE VIEW */}
              {node.group === "skill" ? (
                <>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                          node.is_verified
                            ? "border-verified/40 bg-verified/10 text-verified"
                            : "border-claim/40 bg-claim/10 text-claim"
                        }`}
                      >
                        {node.is_verified ? (
                          <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                        ) : (
                          <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                        )}
                        {node.is_verified ? "VERIFIED" : "UNVERIFIED CLAIM"}
                      </span>

                      {node.source ? (
                        <span className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-medium text-secondary">
                          {node.source}
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-primary">
                      {node.label}
                    </h3>

                    {node.category ? (
                      <p className="mt-1 font-mono text-[11px] font-medium text-muted">
                        CATEGORY · {node.category}
                      </p>
                    ) : null}
                  </div>

                  {/* Score + Animated Demand/Proficiency Meter */}
                  <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
                    <div className="grid grid-cols-2 divide-x divide-hairline">
                      <div className="pr-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          Skill Score
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-bold text-primary tabular-nums">
                          {typeof node.score === "number"
                            ? node.score.toFixed(1)
                            : "—"}
                          <span className="text-xs font-normal text-muted">
                            {" "}
                            / 5.0
                          </span>
                        </div>
                      </div>
                      <div className="pl-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          Graph Links
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-bold text-purple tabular-nums">
                          {connectedNodes.length}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-muted tabular-nums">
                        <span>Proficiency Benchmark</span>
                        <span className="font-semibold text-primary">
                          {skillScorePct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                        <motion.div
                          key={node.id}
                          initial={{ width: "0%" }}
                          animate={{ width: `${skillScorePct}%` }}
                          transition={{
                            duration: 0.55,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className={`h-full rounded-full ${
                            node.is_verified ? "bg-verified" : "bg-claim"
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Verified Commit Evidence OR Voice Arena CTA */}
                  {node.is_verified ? (
                    <div className="space-y-2.5 rounded-2xl border border-verified/35 bg-verified/5 p-4">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-verified">
                        CRYPTOGRAPHIC / COMMIT EVIDENCE
                      </div>
                      <p className="text-xs leading-relaxed text-primary">
                        {node.commit_summary ||
                          "Verified via repository commit inspection or live adversarial interview."}
                      </p>
                      {node.proof_url ? (
                        <a
                          href={node.proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-purple/30 bg-elevated px-3.5 py-1.5 font-mono text-[11px] font-semibold text-purple hover:border-purple"
                        >
                          <span>Inspect Commit Evidence</span>
                          <ExternalLink className="h-3 w-3" strokeWidth={2} />
                        </a>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-claim/35 bg-claim/5 p-4">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-claim">
                        UNSUBSTANTIATED RESUME CLAIM
                      </div>
                      <p className="text-xs leading-relaxed text-secondary">
                        This skill appears on the candidate&rsquo;s resume
                        without supporting public GitHub commit evidence or a
                        passing live interview defense.
                      </p>
                      {allowVoiceLaunch ? (
                        <Link
                          href={`/interview?candidateId=${encodeURIComponent(
                            candidateId
                          )}&skill=${encodeURIComponent(node.label)}`}
                          className="saas-btn-orange w-full py-2.5 text-xs"
                        >
                          <Video className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>Verify in Live Interview</span>
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                        </Link>
                      ) : null}
                    </div>
                  )}

                  {/* Connected Projects */}
                  <div className="space-y-2.5 border-t border-hairline pt-4">
                    <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <span>CONNECTED PROJECTS</span>
                      <span className="tabular-nums">
                        {connectedProjects.length}
                      </span>
                    </div>
                    {connectedProjects.length === 0 ? (
                      <p className="text-xs text-muted">
                        Not directly linked to an extracted project node.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {connectedProjects.map((proj) => (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => onSelectNode(proj)}
                            className="flex w-full items-center justify-between gap-2 rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-left text-xs text-primary transition-colors hover:border-purple/40"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <FolderGit2
                                className="h-3.5 w-3.5 shrink-0 text-purple"
                                strokeWidth={2}
                              />
                              <span className="truncate font-semibold">
                                {proj.label}
                              </span>
                            </span>
                            <ArrowRight
                              className="h-3.5 w-3.5 shrink-0 text-muted"
                              strokeWidth={2}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}

              {/* PROJECT NODE VIEW */}
              {node.group === "project" ? (
                <>
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-purple/35 bg-purple/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-purple">
                      <FolderGit2 className="h-3 w-3" strokeWidth={2} />
                      PROJECT ASSERTION
                    </span>
                    <h3 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-primary">
                      {node.label}
                    </h3>
                  </div>

                  {node.description ? (
                    <div className="rounded-2xl border border-hairline bg-surface p-4">
                      <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                        PROJECT SUMMARY
                      </div>
                      <p className="text-xs leading-relaxed text-primary">
                        {node.description}
                      </p>
                    </div>
                  ) : null}

                  <div className="space-y-2.5 border-t border-hairline pt-4">
                    <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <span>CONNECTED TECH-STACK SKILLS</span>
                      <span className="tabular-nums">
                        {connectedSkills.length}
                      </span>
                    </div>

                    {connectedSkills.length === 0 ? (
                      <p className="text-xs text-muted">
                        No linked skill nodes recorded for this project.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {connectedSkills.map((skill) => (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() => onSelectNode(skill)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-primary hover:border-purple/40"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                skill.is_verified ? "bg-verified" : "bg-claim"
                              }`}
                            />
                            <span>{skill.label}</span>
                            {typeof skill.score === "number" ? (
                              <span className="text-[10px] text-muted tabular-nums">
                                {skill.score.toFixed(1)}
                              </span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}

              {/* CANDIDATE OR CATEGORY NODE VIEW */}
              {node.group === "candidate" || node.group === "category" ? (
                <>
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-purple">
                      {node.group === "candidate" ? (
                        <UserCheck className="h-3 w-3" strokeWidth={2} />
                      ) : (
                        <Layers className="h-3 w-3" strokeWidth={2} />
                      )}
                      {node.group === "candidate"
                        ? "CANDIDATE ROOT"
                        : "SKILL CATEGORY"}
                    </span>
                    <h3 className="mt-3 font-display text-2xl font-extrabold leading-tight tracking-tight text-primary">
                      {node.label}
                    </h3>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      TARGET ROLE · {targetRole}
                    </p>
                  </div>

                  {node.group === "candidate" &&
                  (node.description || candidateSummary) ? (
                    <div className="rounded-2xl border border-hairline bg-surface p-4">
                      <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                        DOSSIER SUMMARY
                      </div>
                      <p className="text-xs leading-relaxed text-primary">
                        {node.description || candidateSummary}
                      </p>
                    </div>
                  ) : null}

                  {/* Verified vs Unverified Breakdown */}
                  <div className="grid grid-cols-3 divide-x divide-hairline rounded-2xl border border-hairline bg-surface">
                    <div className="px-3 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                        Total
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-bold text-primary tabular-nums">
                        {connectedSkills.length}
                      </div>
                    </div>
                    <div className="px-3 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                        Verified
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-bold text-verified tabular-nums">
                        {verifiedSkillsCount}
                      </div>
                    </div>
                    <div className="px-3 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                        Claims
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-bold text-claim tabular-nums">
                        {unverifiedSkillsCount}
                      </div>
                    </div>
                  </div>

                  {connectedSkills.length > 0 ? (
                    <div className="space-y-2.5 border-t border-hairline pt-4">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                        LINKED SKILLS (CLICK TO FOCUS)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {connectedSkills.map((skill) => (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() => onSelectNode(skill)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 font-mono text-[11px] font-medium text-primary hover:border-purple/40"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                skill.is_verified ? "bg-verified" : "bg-claim"
                              }`}
                            />
                            <span>{skill.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}

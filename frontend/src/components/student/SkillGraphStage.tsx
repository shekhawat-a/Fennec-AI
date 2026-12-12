"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import {
  Crosshair,
  Expand,
  Maximize2,
  Minimize2,
  Moon,
  Network,
  Orbit,
  RotateCcw,
  Search,
  Sun,
  Tag,
  X,
} from "lucide-react";
import type { GraphNode, SkillGraphResponse } from "@/types/skillproof";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";
import type {
  LabelMode,
  LegendFilter,
  StudioTheme,
} from "@/components/student/ForceGraph3DCanvas";
import { NodeProofDrawer } from "@/components/student/NodeProofDrawer";

const ForceGraph3DCanvas = dynamic(
  () =>
    import("@/components/student/ForceGraph3DCanvas").then(
      (mod) => mod.ForceGraph3DCanvas
    ),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          background:
            "radial-gradient(ellipse 72% 66% at 50% 48%, #251345 0%, #160B2B 48%, #0C0618 100%)",
        }}
        className="flex min-h-[540px] w-full items-center justify-center p-6 lg:min-h-[600px]"
      >
        <div className="space-y-2.5 text-center">
          <div className="mx-auto h-5 w-44 animate-pulse rounded-full bg-white/10" />
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#A79AC2]">
            Initializing PBR 3D Skill Graph Studio...
          </p>
        </div>
      </div>
    ),
  }
);

interface SkillGraphStageProps {
  graph: SkillGraphResponse | null;
  candidateSummary?: string | null;
  allowVoiceLaunch?: boolean;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

function matchesLegendFilter(node: GraphNode, filter: LegendFilter): boolean {
  if (filter === "all") return true;
  if (filter === "verified_skill") {
    return node.group === "skill" && node.is_verified === true;
  }
  if (filter === "unverified_skill") {
    return node.group === "skill" && node.is_verified !== true;
  }
  return node.group === filter;
}

function getNodeTypeMeta(node: GraphNode): {
  badge: string;
  badgeClass: string;
  dotClass: string;
} {
  if (node.group === "candidate") {
    return {
      badge: "CANDIDATE",
      badgeClass: "border-[#FF5C1C]/40 bg-[#FF5C1C]/15 text-[#FF7139]",
      dotClass: "bg-[#FF5C1C]",
    };
  }
  if (node.group === "project") {
    return {
      badge: "PROJECT",
      badgeClass: "border-[#8B5CF6]/40 bg-[#6D28D9]/15 text-[#A78BFA]",
      dotClass: "bg-[#8B5CF6]",
    };
  }
  if (node.group === "category") {
    return {
      badge: "CATEGORY",
      badgeClass: "border-slate-400/35 bg-slate-500/15 text-slate-300",
      dotClass: "bg-slate-400",
    };
  }
  if (node.is_verified) {
    return {
      badge: "VERIFIED SKILL",
      badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-400",
      dotClass: "bg-emerald-500",
    };
  }
  return {
    badge: "UNVERIFIED CLAIM",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-400",
    dotClass: "bg-amber-500",
  };
}

function buildHoverClaritySummary(
  node: GraphNode,
  graph: SkillGraphResponse
): string {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const neighbors: GraphNode[] = [];
  for (const l of graph.links) {
    if (l.source === node.id) {
      const target = nodeById.get(l.target);
      if (target) neighbors.push(target);
    } else if (l.target === node.id) {
      const source = nodeById.get(l.source);
      if (source) neighbors.push(source);
    }
  }

  const projectCount = neighbors.filter((n) => n.group === "project").length;
  const linkedSkills = neighbors.filter((n) => n.group === "skill");

  if (node.group === "skill") {
    if (node.is_verified) {
      const sourceLabel = node.source?.toLowerCase().includes("interview")
        ? "Verified in live AI interview"
        : "Verified via GitHub commit proof";
      if (projectCount > 0) {
        return `${sourceLabel} · Linked to ${projectCount} ${
          projectCount === 1 ? "project" : "projects"
        }`;
      }
      return `${sourceLabel} · Authenticated engineering evidence`;
    }
    if (projectCount > 0) {
      return `Claimed on resume (${projectCount} linked ${
        projectCount === 1 ? "project" : "projects"
      }) · No commit proof yet`;
    }
    return "Claimed on resume · No commit proof yet";
  }

  if (node.group === "project") {
    const verifiedCount = linkedSkills.filter((s) => s.is_verified).length;
    const unverifiedCount = linkedSkills.length - verifiedCount;
    return `Linked to ${verifiedCount} verified ${
      verifiedCount === 1 ? "skill" : "skills"
    } · ${unverifiedCount} ${unverifiedCount === 1 ? "claim" : "claims"}`;
  }

  if (node.group === "category") {
    return `Domain cluster · ${linkedSkills.length} linked ${
      linkedSkills.length === 1 ? "skill" : "skills"
    }`;
  }

  return `Root identity · ${graph.verified_count} verified proofs · ${graph.unverified_count} resume claims`;
}

export function SkillGraphStage({
  graph,
  candidateSummary,
  allowVoiceLaunch = true,
  isLoading,
  error,
  onRetry,
}: SkillGraphStageProps) {
  const [legendFilter, setLegendFilter] = React.useState<LegendFilter>("all");
  const [focusMode, setFocusMode] = React.useState(true);
  const [labelMode, setLabelMode] = React.useState<LabelMode>("smart");
  const [autoOrbit, setAutoOrbit] = React.useState(true);
  const [studioTheme, setStudioTheme] = React.useState<StudioTheme>("dark");
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = React.useState(false);
  const [resetNonce, setResetNonce] = React.useState(0);
  const [hoveredNode, setHoveredNode] = React.useState<GraphNode | null>(null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selection, setSelection] = React.useState<{
    candidateId: string;
    node: GraphNode | null;
  } | null>(null);

  const portalRootRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const selectedNode = React.useMemo(() => {
    if (!graph || !selection || selection.candidateId !== graph.candidate_id) {
      return null;
    }
    if (!selection.node) return null;
    return graph.nodes.find((n) => n.id === selection.node?.id) ?? null;
  }, [graph, selection]);

  const handleSelectNode = React.useCallback(
    (node: GraphNode | null) => {
      if (!graph) return;
      if (node && !matchesLegendFilter(node, legendFilter)) {
        setLegendFilter("all");
      }
      setSelection({ candidateId: graph.candidate_id, node });
    },
    [graph, legendFilter]
  );

  const handleResetView = React.useCallback(() => {
    setResetNonce((n) => n + 1);
  }, []);

  const exitExpanded = React.useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setIsExpanded(false);
  }, []);

  const handleToggleNativeFullscreen = React.useCallback(() => {
    const target = portalRootRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void target.requestFullscreen?.().catch(() => {});
    }
  }, []);

  // Lock body scroll & listen for Escape when Fullscreen Studio is open
  React.useEffect(() => {
    if (!isExpanded) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery("");
          return;
        }
        if (selectedNode) return;
        exitExpanded();
      }
    };

    const onFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [isExpanded, selectedNode, searchOpen, exitExpanded]);

  const searchResults = React.useMemo(() => {
    if (!graph) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? graph.nodes.filter(
          (n) =>
            n.label.toLowerCase().includes(q) ||
            (n.category && n.category.toLowerCase().includes(q)) ||
            n.group.toLowerCase().includes(q)
        )
      : graph.nodes;
    return list.slice(0, 8);
  }, [graph, searchQuery]);

  if (error) {
    return (
      <ErrorBanner
        title="Skill Graph Telemetry Unavailable"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (isLoading || !graph) {
    return (
      <section
        aria-label="3D Skill Graph Stage"
        className="saas-card min-h-[540px] p-5 lg:min-h-[600px]"
      >
        <LoadingSkeleton
          variant="card"
          rows={7}
          className="border-0 p-0 shadow-none"
        />
      </section>
    );
  }

  if (graph.nodes.length === 0) {
    return (
      <section aria-label="3D Skill Graph Stage" className="saas-card p-6">
        <EmptyState
          icon={Network}
          eyebrow="EMPTY TOPOLOGY"
          title="No skill graph nodes indexed yet."
          description="Upload a resume or run GitHub Commit Proof to populate nodes and provenance links for this candidate."
        />
      </section>
    );
  }

  const categoryCount = graph.nodes.filter((n) => n.group === "category").length;
  const projectCount = graph.nodes.filter((n) => n.group === "project").length;
  const candidateCount = graph.nodes.filter(
    (n) => n.group === "candidate"
  ).length;

  const isStudioDark = studioTheme === "dark";

  const glassSurface = isStudioDark
    ? "border-white/12 bg-[#140E24]/86 text-[#FAF8FF] shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
    : "border-[#E8E2F4] bg-white/92 text-[#1A1423] shadow-[0_12px_32px_rgba(33,17,56,0.10)]";

  const glassSubtleText = isStudioDark ? "text-[#B6ABD0]" : "text-[#5C536E]";
  const glassPillInactive = isStudioDark
    ? "border-white/10 bg-white/5 text-[#D4CBE8] hover:border-white/25 hover:bg-white/10 hover:text-white"
    : "border-[#E8E2F4] bg-[#F9F7FD]/90 text-[#4A4358] hover:border-[#6D28D9]/40 hover:text-[#1A1423]";
  const glassControlInactive = isStudioDark
    ? "text-[#D4CBE8] hover:bg-white/10 hover:text-white"
    : "text-[#4A4358] hover:bg-[#F3EEFC] hover:text-[#1A1423]";

  const filterPills: Array<{
    id: LegendFilter;
    label: string;
    count: number;
    dotColor?: string;
  }> = [
    { id: "all", label: "All", count: graph.nodes.length },
    {
      id: "verified_skill",
      label: "Verified",
      count: graph.verified_count,
      dotColor: "bg-emerald-500",
    },
    {
      id: "unverified_skill",
      label: "Claims",
      count: graph.unverified_count,
      dotColor: "bg-amber-500",
    },
    {
      id: "project",
      label: "Projects",
      count: projectCount,
      dotColor: "bg-[#8B5CF6]",
    },
    {
      id: "category",
      label: "Categories",
      count: categoryCount,
      dotColor: "bg-slate-400",
    },
    {
      id: "candidate",
      label: "Candidate",
      count: candidateCount,
      dotColor: "bg-[#FF5C1C]",
    },
  ];

  const hoveredMeta = hoveredNode ? getNodeTypeMeta(hoveredNode) : null;

  const studioViewport = (
    <div
      ref={portalRootRef}
      className={
        isExpanded
          ? "fixed inset-0 z-[100] h-screen w-screen overflow-hidden"
          : "relative w-full overflow-hidden rounded-2xl border border-hairline shadow-lg"
      }
    >
      {/* Layer 0: Architectural Studio Backdrop (Deep Royal-Plum Dark / CAD Light) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden"
      >
        {/* Base Radial Studio Lighting */}
        <div
          style={{
            background: isStudioDark
              ? "radial-gradient(ellipse 72% 66% at 50% 48%, #251345 0%, #160B2B 48%, #0C0618 100%)"
              : "radial-gradient(ellipse 74% 68% at 50% 48%, #FFFFFF 0%, #F5F0FC 52%, #EAE2F8 100%)",
          }}
          className="absolute inset-0"
        />

        {/* Ambient Corner Light Washes */}
        <div
          style={{
            opacity: 0.9,
            backgroundImage: isStudioDark
              ? "radial-gradient(circle at 14% 18%, rgba(109, 40, 217, 0.22) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(255, 92, 28, 0.11) 0%, transparent 44%)"
              : "radial-gradient(circle at 14% 18%, rgba(109, 40, 217, 0.08) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(255, 92, 28, 0.06) 0%, transparent 44%)",
          }}
          className="absolute inset-0"
        />

        {/* Radially Masked Micro-Dot Architectural Blueprint Grid */}
        <div
          style={{
            backgroundImage: isStudioDark
              ? "radial-gradient(rgba(196, 181, 253, 0.16) 1px, transparent 1px)"
              : "radial-gradient(rgba(109, 40, 217, 0.14) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
            maskImage:
              "radial-gradient(ellipse 78% 74% at 50% 50%, black 35%, transparent 96%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 78% 74% at 50% 50%, black 35%, transparent 96%)",
          }}
          className="absolute inset-0"
        />

        {/* Corner Calibration Reticles (16px Hairline L-Brackets) */}
        <span
          className={`absolute left-3 top-3 h-4 w-4 border-l border-t opacity-20 ${
            isStudioDark ? "border-[#C4B5FD]" : "border-[#6D28D9]"
          }`}
        />
        <span
          className={`absolute right-3 top-3 h-4 w-4 border-r border-t opacity-20 ${
            isStudioDark ? "border-[#C4B5FD]" : "border-[#6D28D9]"
          }`}
        />
        <span
          className={`absolute bottom-3 left-3 h-4 w-4 border-b border-l opacity-20 ${
            isStudioDark ? "border-[#C4B5FD]" : "border-[#6D28D9]"
          }`}
        />
        <span
          className={`absolute bottom-3 right-3 h-4 w-4 border-b border-r opacity-20 ${
            isStudioDark ? "border-[#C4B5FD]" : "border-[#6D28D9]"
          }`}
        />
      </div>
      {/* Top-Left Floating Glass Bar: Title, Quick-Jump Search & Filter Pills */}
      <div
        className={`pointer-events-auto absolute left-3.5 top-3.5 z-20 flex max-w-[calc(100%-1.75rem)] flex-col gap-2 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md lg:max-w-[50%] ${glassSurface}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="h-2 w-2 rounded-full bg-[#FF5C1C]" />
            <span className="font-display text-sm font-bold tracking-tight">
              {graph.candidate_name}
            </span>
            <span className={`text-xs font-medium ${glassSubtleText}`}>
              · {graph.target_role}
            </span>
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tabular-nums">
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                {graph.verified_count} Verified
              </span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-400">
                {graph.unverified_count} Claims
              </span>
            </div>
          </div>

          {/* Expandable Quick-Jump Node Search Button / Input */}
          <div className="relative">
            {searchOpen ? (
              <div
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                  isStudioDark
                    ? "border-white/20 bg-black/35 text-white"
                    : "border-[#6D28D9]/30 bg-white text-[#1A1423]"
                }`}
              >
                <Search className="h-3 w-3 shrink-0 opacity-70" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Jump to skill or project…"
                  aria-label="Search graph nodes"
                  autoFocus
                  className="w-36 bg-transparent text-[11px] outline-none placeholder:text-current/50 sm:w-44"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery("");
                  }}
                  aria-label="Close node search"
                  className="rounded-full p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(true);
                  window.requestAnimationFrame(() =>
                    searchInputRef.current?.focus()
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${glassPillInactive}`}
              >
                <Search className="h-3 w-3" strokeWidth={2} />
                <span>Jump to Node</span>
              </button>
            )}

            {/* Quick-Jump Dropdown Results */}
            {searchOpen ? (
              <div
                className={`absolute left-0 top-9 z-40 max-h-64 w-64 overflow-y-auto rounded-xl border p-1.5 shadow-2xl backdrop-blur-xl sm:w-72 ${glassSurface}`}
              >
                {searchResults.length === 0 ? (
                  <p className={`px-2.5 py-2 text-xs ${glassSubtleText}`}>
                    No matching nodes found.
                  </p>
                ) : (
                  searchResults.map((item) => {
                    const meta = getNodeTypeMeta(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          handleSelectNode(item);
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                          isStudioDark
                            ? "hover:bg-white/10"
                            : "hover:bg-[#F3EEFC]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`}
                          />
                          <span className="truncate font-semibold">
                            {item.label}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.badge}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter 3D graph nodes"
          className="flex flex-wrap items-center gap-1"
        >
          {filterPills.map((pill) => {
            const active = legendFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() =>
                  setLegendFilter((prev) =>
                    prev === pill.id && pill.id !== "all" ? "all" : pill.id
                  )
                }
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${
                  active
                    ? "border-[#6D28D9] bg-[#6D28D9] text-white shadow-xs"
                    : glassPillInactive
                }`}
              >
                {pill.dotColor ? (
                  <span className={`h-1.5 w-1.5 rounded-full ${pill.dotColor}`} />
                ) : null}
                <span>{pill.label}</span>
                <span className="tabular-nums opacity-75">({pill.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top-Right Studio Controls + Labels Segmented Toggle */}
      <div className="pointer-events-none absolute right-3.5 top-3.5 z-20 flex max-w-[calc(100%-1.75rem)] flex-col items-end gap-2 max-md:top-auto max-md:bottom-14 max-md:left-3.5 max-md:right-auto max-md:items-start">
        <div
          role="toolbar"
          aria-label="3D Studio viewport controls"
          className={`pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border p-1 backdrop-blur-md ${glassSurface}`}
        >
          <button
            type="button"
            onClick={() => setFocusMode((prev) => !prev)}
            aria-pressed={focusMode}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${
              focusMode ? "bg-[#6D28D9] text-white" : glassControlInactive
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" strokeWidth={2} />
            <span className="hidden sm:inline">Focus</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoOrbit((prev) => !prev)}
            aria-pressed={autoOrbit}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${
              autoOrbit ? "bg-[#6D28D9] text-white" : glassControlInactive
            }`}
          >
            <Orbit className="h-3.5 w-3.5" strokeWidth={2} />
            <span className="hidden sm:inline">Orbit</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStudioTheme((prev) => (prev === "dark" ? "light" : "dark"))
            }
            title={
              isStudioDark
                ? "Switch to CAD Studio Light"
                : "Switch to Obsidian Studio Dark"
            }
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${glassControlInactive}`}
          >
            {isStudioDark ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" strokeWidth={2} />
            ) : (
              <Moon className="h-3.5 w-3.5 text-[#6D28D9]" strokeWidth={2} />
            )}
            <span className="hidden xl:inline">
              {isStudioDark ? "Dark" : "Light"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${glassControlInactive}`}
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            <span className="hidden sm:inline">Reset</span>
          </button>

          {isExpanded ? (
            <button
              type="button"
              onClick={handleToggleNativeFullscreen}
              title={
                isNativeFullscreen
                  ? "Exit browser fullscreen"
                  : "Enter native browser fullscreen"
              }
              aria-label="Toggle native browser fullscreen"
              className={`hidden items-center justify-center rounded-full p-1.5 transition-colors sm:inline-flex ${
                isNativeFullscreen
                  ? "bg-[#6D28D9] text-white"
                  : glassControlInactive
              }`}
            >
              <Expand className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => (isExpanded ? exitExpanded() : setIsExpanded(true))}
            aria-pressed={isExpanded}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5C1C] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] text-white transition-colors hover:bg-[#E5490B]"
          >
            {isExpanded ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Exit Fullscreen (ESC)</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Expand</span>
              </>
            )}
          </button>
        </div>

        {/* Labels: Smart | All | Minimal Segmented Toggle */}
        <div
          role="group"
          aria-label="3D label visibility mode"
          className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border p-1 backdrop-blur-md ${glassSurface}`}
        >
          <span
            className={`inline-flex items-center gap-1 pl-2 pr-1 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] ${glassSubtleText}`}
          >
            <Tag className="h-3 w-3" strokeWidth={2} />
            <span>Labels:</span>
          </span>
          {(["smart", "all", "minimal"] as const).map((mode) => {
            const active = labelMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setLabelMode(mode)}
                aria-pressed={active}
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${
                  active ? "bg-[#6D28D9] text-white" : glassControlInactive
                }`}
              >
                {mode}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom-Left Architectural Legend Strip (Shape + Meaning) */}
      <div
        className={`pointer-events-none absolute bottom-3.5 left-3.5 z-20 hidden max-w-[calc(100%-1.75rem)] flex-wrap items-center gap-x-4 gap-y-1.5 rounded-full border px-4 py-2 backdrop-blur-md md:flex ${glassSurface}`}
      >
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            className="shrink-0"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="3.2" fill="#FF5C1C" />
            <ellipse
              cx="8"
              cy="8"
              rx="6.8"
              ry="2.6"
              fill="none"
              stroke="#FDBA74"
              strokeWidth="1.2"
              transform="rotate(-24 8 8)"
            />
          </svg>
          <span>Candidate</span>
        </span>

        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            className="shrink-0"
            aria-hidden="true"
          >
            <polygon
              points="8,1.5 14,8 8,14.5 2,8"
              fill="#6D28D9"
              stroke="#C4B5FD"
              strokeWidth="1.2"
            />
          </svg>
          <span>Project</span>
        </span>

        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            className="shrink-0"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="3.4" fill="#10B981" />
            <ellipse
              cx="8"
              cy="8"
              rx="6.6"
              ry="2.3"
              fill="none"
              stroke="#6EE7B7"
              strokeWidth="1.2"
              transform="rotate(22 8 8)"
            />
          </svg>
          <span>Verified Proof</span>
        </span>

        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            className="shrink-0"
            aria-hidden="true"
          >
            <circle
              cx="8"
              cy="8"
              r="5"
              fill="#F59E0B"
              fillOpacity="0.24"
              stroke="#F59E0B"
              strokeWidth="1.3"
              strokeDasharray="2.5 1.8"
            />
          </svg>
          <span>Unverified Claim</span>
        </span>

        <span className={`font-mono text-[10px] ${glassSubtleText}`}>
          Drag to orbit · Scroll to zoom · Click node to inspect
        </span>
      </div>

      {/* Bottom-Right Live Hover Readout Card */}
      {hoveredNode && hoveredMeta ? (
        <div
          className={`pointer-events-none absolute bottom-3.5 z-20 hidden w-80 rounded-2xl border p-3.5 backdrop-blur-md transition-all sm:block ${
            selectedNode
              ? isExpanded
                ? "right-[29.5rem]"
                : "right-[25.25rem]"
              : "right-3.5"
          } ${glassSurface}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.06em] ${hoveredMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${hoveredMeta.dotClass}`} />
              <span>{hoveredMeta.badge}</span>
            </span>
            {typeof hoveredNode.score === "number" ? (
              <span className="font-mono text-[10px] font-bold tabular-nums">
                {hoveredNode.score.toFixed(1)} / 5.0
              </span>
            ) : null}
          </div>

          <h4 className="mt-2 font-display text-sm font-bold leading-snug">
            {hoveredNode.label}
          </h4>

          <p className={`mt-1 text-xs leading-relaxed ${glassSubtleText}`}>
            {buildHoverClaritySummary(hoveredNode, graph)}
          </p>

          <p className="mt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#FF7139]">
            Click node to open full proof dossier →
          </p>
        </div>
      ) : null}

      {/* Transparent 3D PBR Force Graph / 3D Projected Fallback Canvas */}
      <div className="relative z-10 w-full">
        <ForceGraph3DCanvas
          nodes={graph.nodes}
          links={graph.links}
          legendFilter={legendFilter}
          focusMode={focusMode}
          labelMode={labelMode}
          selectedNodeId={selectedNode?.id ?? null}
          onSelectNode={handleSelectNode}
          onHoverNode={setHoveredNode}
          resetNonce={resetNonce}
          isExpanded={isExpanded}
          studioTheme={studioTheme}
          autoOrbit={autoOrbit}
        />
      </div>

      {/* Node Proof Drawer */}
      <NodeProofDrawer
        node={selectedNode}
        nodes={graph.nodes}
        links={graph.links}
        candidateId={graph.candidate_id}
        targetRole={graph.target_role}
        candidateSummary={candidateSummary}
        allowVoiceLaunch={allowVoiceLaunch}
        isFullscreen={isExpanded}
        onSelectNode={(next) => handleSelectNode(next)}
        onClose={() => handleSelectNode(null)}
      />
    </div>
  );

  if (isExpanded && typeof document !== "undefined") {
    return (
      <>
        <section
          aria-label="3D Skill Graph Stage (Fullscreen Active)"
          className="saas-card flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-purple/30 bg-purple/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
            FULLSCREEN 3D STUDIO ACTIVE
          </span>
          <p className="font-display text-lg font-bold text-primary">
            Inspecting {graph.candidate_name}&rsquo;s 3D Proof Topology
          </p>
          <button
            type="button"
            onClick={exitExpanded}
            className="saas-btn-orange px-5 py-2 text-xs"
          >
            <Minimize2 className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Return to Inline View</span>
          </button>
        </section>
        {createPortal(studioViewport, document.body)}
      </>
    );
  }

  return (
    <section aria-label="3D Skill Graph Stage" className="w-full">
      {studioViewport}
    </section>
  );
}

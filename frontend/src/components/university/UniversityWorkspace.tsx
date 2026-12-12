"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  FileUp,
  FilterX,
  GraduationCap,
  Lock,
  Plus,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { getCurriculumGap } from "@/lib/api";
import type {
  CurriculumGapItem,
  UniversityCurriculumGapResponse,
} from "@/types/skillproof";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";
import { SyllabusUploadDrawer } from "@/components/university/SyllabusUploadDrawer";
import { JobDemandDrawer } from "@/components/university/JobDemandDrawer";
import { ProposalStudioDrawer } from "@/components/university/ProposalStudioDrawer";

type GapSeverity = "critical" | "moderate" | "on_track";
type GapSeverityFilter = "all" | GapSeverity;
type DemandTierFilter = "all" | "high" | "core" | "emerging";

function getReadinessColorClass(score: number): string {
  if (score >= 70) return "text-emerald-400";
  if (score >= 45) return "text-amber-400";
  return "text-rose-400";
}

function getItemSeverity(item: CurriculumGapItem): GapSeverity {
  if (item.gap_status === "critical_gap") return "critical";
  if (item.gap_status === "outdated_topic" || item.gap_score >= 25) {
    return "moderate";
  }
  return "on_track";
}

function getSeverityBadge(item: CurriculumGapItem): {
  label: string;
  className: string;
  Icon: typeof AlertTriangle;
} {
  const severity = getItemSeverity(item);
  if (severity === "critical") {
    return {
      label: "CRITICAL",
      className: "border-flag/40 bg-flag/10 text-flag",
      Icon: AlertTriangle,
    };
  }
  if (severity === "moderate") {
    return {
      label: item.gap_status === "outdated_topic" ? "OUTDATED" : "MODERATE",
      className: "border-claim/40 bg-claim/10 text-claim",
      Icon: Clock3,
    };
  }
  return {
    label: "ON TRACK",
    className: "border-verified/40 bg-verified/10 text-verified",
    Icon: CheckCircle2,
  };
}

function getSyllabusUpgradeRecommendation(item: CurriculumGapItem): string {
  if (item.gap_status === "critical_gap") {
    return item.in_syllabus
      ? `Add practical lab milestones and GitHub-graded projects to raise verified ${item.skill_name} proficiency (${item.avg_verified_score.toFixed(1)}/5.0).`
      : `Introduce a dedicated ${item.skill_name} core module for the ${item.target_role} track (demand ${item.market_demand}/100).`;
  }
  if (item.gap_status === "outdated_topic") {
    return `Market demand is low (${item.market_demand}/100) — condense lecture hours and reallocate credits to high-demand skills.`;
  }
  if (item.gap_score >= 25) {
    return item.in_syllabus
      ? `Topic covered in syllabus, but cohort proof trails market demand by ${item.gap_score.toFixed(0)} pts — reinforce with capstone sprints.`
      : `Emerging demand (${item.market_demand}/100) — integrate ${item.skill_name} into ${item.target_role} electives.`;
  }
  return `Syllabus coverage and verified cohort proficiency are well aligned with employer demand.`;
}

function CampusOverviewSummary({
  data,
  onOpenSyllabusDrawer,
  onOpenJobDrawer,
  onAddEmergingSkill,
}: {
  data: UniversityCurriculumGapResponse;
  onOpenSyllabusDrawer: () => void;
  onOpenJobDrawer: () => void;
  onAddEmergingSkill: (skillName: string) => void;
}) {
  const roleSummaries = React.useMemo(() => {
    const grouped = new Map<
      string,
      {
        role: string;
        count: number;
        inSyllabus: number;
        totalDemand: number;
        totalReadiness: number;
        criticalCount: number;
      }
    >();

    for (const item of data.items) {
      const role = item.target_role || "General Track";
      const current = grouped.get(role) ?? {
        role,
        count: 0,
        inSyllabus: 0,
        totalDemand: 0,
        totalReadiness: 0,
        criticalCount: 0,
      };
      current.count += 1;
      if (item.in_syllabus) current.inSyllabus += 1;
      current.totalDemand += item.market_demand;
      current.totalReadiness += Math.min(100, item.avg_verified_score * 20);
      if (item.gap_status === "critical_gap") current.criticalCount += 1;
      grouped.set(role, current);
    }

    return Array.from(grouped.values())
      .map((entry) => ({
        role: entry.role,
        count: entry.count,
        syllabusPct: Math.round((entry.inSyllabus / entry.count) * 100),
        avgDemand: Math.round(entry.totalDemand / entry.count),
        avgReadiness: Math.round(entry.totalReadiness / entry.count),
        criticalCount: entry.criticalCount,
      }))
      .sort((a, b) => b.avgDemand - a.avgDemand);
  }, [data.items]);

  const topCriticalGaps = React.useMemo(
    () =>
      data.items
        .filter((i) => i.gap_status === "critical_gap")
        .sort((a, b) => b.gap_score - a.gap_score)
        .slice(0, 4),
    [data.items]
  );

  const topBenchmarks = React.useMemo(
    () =>
      [...data.items]
        .sort((a, b) => b.market_demand - a.market_demand)
        .slice(0, 4),
    [data.items]
  );

  if (data.items.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        eyebrow="BENCHMARK CATALOG EMPTY"
        title="No curriculum benchmarks or market postings indexed yet."
        description="Upload a department syllabus PDF or ingest industry job descriptions to populate Campus Overview telemetry."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSyllabusDrawer}
              className="saas-btn-orange px-4 py-2 text-xs"
            >
              <span>Upload Syllabus PDF</span>
            </button>
            <button
              type="button"
              onClick={onOpenJobDrawer}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-primary hover:border-purple/40"
            >
              <span>Ingest Job Demand</span>
            </button>
          </div>
        }
      />
    );
  }

  return (
    <div className="w-full space-y-6">
      {data.summary.total_candidates === 0 ? (
        <div className="saas-card flex flex-col justify-between gap-3 border-claim/40 bg-claim/5 px-5 py-4 sm:flex-row sm:items-center">
          <div className="space-y-0.5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-claim">
              BENCHMARKS LIVE · AWAITING STUDENT COHORT
            </div>
            <p className="text-xs leading-relaxed text-secondary">
              {data.summary.total_benchmarks} industry benchmarks are active,
              but 0 student candidates are currently indexed. Upload student
              resumes to measure verified cohort readiness.
            </p>
          </div>
          <Link
            href="/student"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-hairline bg-elevated px-4 py-2 font-mono text-[11px] font-semibold text-primary hover:border-purple/40 sm:self-center"
          >
            <span>Upload Student Resume</span>
            <ArrowRight className="h-3.5 w-3.5 text-purple" strokeWidth={2} />
          </Link>
        </div>
      ) : null}

      {/* High-Level Market Demand vs. Cohort Readiness Summary */}
      <section className="saas-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-4">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
              MARKET DEMAND VS. COHORT READINESS
            </span>
            <h2 className="mt-0.5 font-display text-xl font-bold text-primary">
              Readiness Alignment by Target Role
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-secondary">
              <span className="h-2.5 w-2.5 rounded-full bg-[#6D28D9]" />
              Market Demand
            </span>
            <span className="inline-flex items-center gap-1.5 text-secondary">
              <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
              Verified Readiness
            </span>
          </div>
        </div>

        <div className="divide-y divide-hairline">
          {roleSummaries.map((row) => (
            <div
              key={row.role}
              className="grid grid-cols-1 gap-3 px-5 py-4 md:grid-cols-12 md:items-center md:gap-4"
            >
              <div className="md:col-span-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-primary">
                    {row.role}
                  </span>
                  {row.criticalCount > 0 ? (
                    <span className="rounded-full border border-flag/35 bg-flag/10 px-2 py-0.5 font-mono text-[10px] font-bold text-flag tabular-nums">
                      {row.criticalCount} critical
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">
                  {row.count} benchmarks · {row.syllabusPct}% syllabus covered
                </p>
              </div>

              <div className="space-y-2 md:col-span-6">
                <div className="flex items-center justify-between font-mono text-[10px] text-muted tabular-nums">
                  <span>
                    Avg Demand:{" "}
                    <strong className="text-purple">{row.avgDemand}/100</strong>
                  </span>
                  <span>
                    Verified Readiness:{" "}
                    <strong className="text-verified">
                      {row.avgReadiness}%
                    </strong>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                  <motion.div
                    initial={{ width: "0%" }}
                    whileInView={{ width: `${row.avgDemand}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full bg-[#6D28D9]"
                  />
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                  <motion.div
                    initial={{ width: "0%" }}
                    whileInView={{ width: `${row.avgReadiness}%` }}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.6,
                      delay: 0.06,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full rounded-full bg-[#059669]"
                  />
                </div>
              </div>

              <div className="md:col-span-2 md:text-right">
                <Link
                  href="/university?tab=benchmarks"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-purple hover:underline"
                >
                  <span>Inspect Role</span>
                  <ArrowRight className="h-3 w-3" strokeWidth={2} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Two-Column Executive Previews: Top Critical Gaps + High-Demand Benchmarks */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <section className="saas-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-4">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-flag">
                PRIORITY INTERVENTIONS
              </span>
              <h3 className="mt-0.5 font-display text-lg font-bold text-primary">
                Top Critical Curriculum Gaps
              </h3>
            </div>
            <Link
              href="/university?tab=gaps"
              className="inline-flex items-center gap-1 rounded-full border border-hairline bg-elevated px-3 py-1 font-mono text-[11px] font-semibold text-purple hover:border-purple/40"
            >
              <span>Full Matrix</span>
              <ArrowRight className="h-3 w-3" strokeWidth={2} />
            </Link>
          </div>

          {topCriticalGaps.length === 0 ? (
            <div className="p-6 text-center font-mono text-xs text-verified">
              No critical curriculum gaps detected across active benchmarks.
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {topCriticalGaps.map((item) => (
                <div
                  key={`${item.skill_name}-${item.target_role}`}
                  className="space-y-1.5 px-5 py-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-primary">
                        {item.skill_name}
                      </span>
                      <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-secondary">
                        {item.target_role}
                      </span>
                    </div>
                    <span className="rounded-full border border-flag/35 bg-flag/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-flag tabular-nums">
                      GAP {item.gap_score.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-secondary">
                    {getSyllabusUpgradeRecommendation(item)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="saas-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-4">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple">
                EMPLOYER DEMAND PULSE
              </span>
              <h3 className="mt-0.5 font-display text-lg font-bold text-primary">
                Top Industry Benchmarks
              </h3>
            </div>
            <Link
              href="/university?tab=benchmarks"
              className="inline-flex items-center gap-1 rounded-full border border-hairline bg-elevated px-3 py-1 font-mono text-[11px] font-semibold text-purple hover:border-purple/40"
            >
              <span>All Benchmarks</span>
              <ArrowRight className="h-3 w-3" strokeWidth={2} />
            </Link>
          </div>

          <div className="divide-y divide-hairline">
            {topBenchmarks.map((item) => (
              <div
                key={`${item.skill_name}-${item.target_role}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-primary">
                      {item.skill_name}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                        item.in_syllabus
                          ? "border-verified/35 bg-verified/10 text-verified"
                          : "border-flag/35 bg-flag/10 text-flag"
                      }`}
                    >
                      {item.in_syllabus ? "IN SYLLABUS" : "MISSING"}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted">
                    {item.target_role} · {item.category}
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono tabular-nums">
                  <div className="text-sm font-bold text-purple">
                    {item.market_demand}/100
                  </div>
                  <div className="text-[10px] text-muted">demand</div>
                </div>
              </div>
            ))}
          </div>

          {data.unbenchmarked_student_skills.length > 0 ? (
            <div className="border-t border-hairline bg-surface/60 px-5 py-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Emerging Unbenchmarked Skills (
                  {data.unbenchmarked_student_skills.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {data.unbenchmarked_student_skills.slice(0, 6).map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => onAddEmergingSkill(skill)}
                    className="inline-flex items-center gap-1 rounded-full border border-purple/30 bg-elevated px-2.5 py-1 font-mono text-[10px] font-semibold text-purple transition-colors hover:bg-purple hover:text-white"
                  >
                    <Plus className="h-3 w-3" strokeWidth={2} />
                    <span>{skill}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function CurriculumGapsView({
  data,
  selectedCategory,
  selectedRole,
  onCategoryChange,
  onRoleChange,
  availableCategories,
  availableRoles,
  onOpenSyllabusDrawer,
  onOpenJobDrawer,
  onOpenProposalDrawer,
}: {
  data: UniversityCurriculumGapResponse;
  selectedCategory: string;
  selectedRole: string;
  onCategoryChange: (category: string) => void;
  onRoleChange: (role: string) => void;
  availableCategories: string[];
  availableRoles: string[];
  onOpenSyllabusDrawer: () => void;
  onOpenJobDrawer: () => void;
  onOpenProposalDrawer: () => void;
}) {
  const [severityFilter, setSeverityFilter] =
    React.useState<GapSeverityFilter>("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  const counts = React.useMemo(() => {
    let critical = 0;
    let moderate = 0;
    let onTrack = 0;
    for (const item of data.items) {
      const sev = getItemSeverity(item);
      if (sev === "critical") critical += 1;
      else if (sev === "moderate") moderate += 1;
      else onTrack += 1;
    }
    return {
      all: data.items.length,
      critical,
      moderate,
      on_track: onTrack,
    };
  }, [data.items]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.items.filter((item) => {
      if (severityFilter !== "all" && getItemSeverity(item) !== severityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.skill_name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.target_role.toLowerCase().includes(q) ||
        (item.syllabus_topic ?? "").toLowerCase().includes(q)
      );
    });
  }, [data.items, severityFilter, searchQuery]);

  const hasFilters =
    severityFilter !== "all" ||
    searchQuery.trim() !== "" ||
    selectedCategory !== "" ||
    selectedRole !== "";

  const resetFilters = () => {
    setSeverityFilter("all");
    setSearchQuery("");
    if (selectedCategory) onCategoryChange("");
    if (selectedRole) onRoleChange("");
  };

  return (
    <div className="w-full space-y-6">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-7"
      >
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                <span>CURRICULUM GAP MATRIX</span>
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8] tabular-nums">
                {counts.critical} CRITICAL · {counts.moderate} MODERATE ·{" "}
                {counts.on_track} ON TRACK
              </span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Curriculum Gaps
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Filter syllabus coverage gaps by severity and review actionable
              curriculum upgrade recommendations derived from live demand and
              verified cohort proof.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenSyllabusDrawer}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.07] px-3.5 text-xs font-semibold text-[#E9E2F8] transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12] hover:text-white"
            >
              <FileUp className="h-3.5 w-3.5 text-[#C4B5FD]" strokeWidth={2} />
              <span>Upload Syllabus</span>
            </button>
            <button
              type="button"
              onClick={onOpenProposalDrawer}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5C1C] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12]"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Generate Proposal</span>
            </button>
          </div>
        </div>
      </motion.header>

      {/* Severity Filter Pills + Search + Category/Role Selectors */}
      <div className="saas-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Curriculum gap severity filter"
            className="flex flex-wrap items-center gap-1 rounded-full border border-hairline bg-surface p-1"
          >
            {(
              [
                { id: "all" as const, label: "All Gaps", count: counts.all },
                {
                  id: "critical" as const,
                  label: "Critical",
                  count: counts.critical,
                },
                {
                  id: "moderate" as const,
                  label: "Moderate",
                  count: counts.moderate,
                },
                {
                  id: "on_track" as const,
                  label: "On Track",
                  count: counts.on_track,
                },
              ] as const
            ).map((pill) => {
              const active = severityFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSeverityFilter(pill.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-purple text-white shadow-xs"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`tabular-nums ${
                      active ? "text-white/85" : "text-muted"
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
            <select
              aria-label="Filter gaps by category"
              value={selectedCategory}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="h-9 rounded-xl border border-hairline bg-surface px-3 font-mono text-[11px] font-medium text-primary focus:border-purple focus:outline-none"
            >
              <option value="">All Categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter gaps by target role"
              value={selectedRole}
              onChange={(e) => onRoleChange(e.target.value)}
              className="h-9 rounded-xl border border-hairline bg-surface px-3 font-mono text-[11px] font-medium text-primary focus:border-purple focus:outline-none"
            >
              <option value="">All Target Roles</option>
              {availableRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={2}
              />
              <input
                type="text"
                aria-label="Search curriculum gaps"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skill or topic..."
                className="h-9 w-full rounded-xl border border-hairline bg-surface pl-8.5 pr-3 text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none lg:w-48"
              />
            </div>
          </div>
        </div>
      </div>

      {data.items.length === 0 && !selectedCategory && !selectedRole ? (
        <EmptyState
          icon={FileUp}
          eyebrow="NO CURRICULUM DATA"
          title="No curriculum benchmarks indexed yet."
          description="Upload a department syllabus PDF or ingest employer job descriptions to compute curriculum gaps."
          action={
            <button
              type="button"
              onClick={onOpenJobDrawer}
              className="saas-btn-orange px-4 py-2 text-xs"
            >
              <span>Ingest Job Demand</span>
            </button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={FilterX}
          eyebrow="ZERO GAP MATCHES"
          title="No curriculum gaps match the active filters."
          description="Adjust the severity pill, role, category, or search term to inspect all syllabus benchmarks."
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="saas-btn-orange px-4 py-2 text-xs"
              >
                Reset Gap Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="hidden grid-cols-12 items-center gap-4 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted md:grid">
            <div className="col-span-5">
              Skill &amp; Syllabus Upgrade Recommendation
            </div>
            <div className="col-span-3">Demand vs. Readiness</div>
            <div className="col-span-2 text-right">Cohort Proof</div>
            <div className="col-span-2 text-right">Severity</div>
          </div>

          <div className="divide-y divide-hairline">
            {filteredItems.map((item) => {
              const badge = getSeverityBadge(item);
              const StatusIcon = badge.Icon;
              const demandPct = Math.min(100, Math.max(0, item.market_demand));
              const verifiedPct = Math.min(
                100,
                Math.max(0, item.avg_verified_score * 20)
              );

              return (
                <div
                  key={`${item.skill_name}-${item.target_role}`}
                  className="grid grid-cols-1 gap-4 bg-elevated px-5 py-4 transition-colors hover:bg-surface/70 md:grid-cols-12 md:items-center"
                >
                  <div className="min-w-0 md:col-span-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-primary">
                        {item.skill_name}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          item.in_syllabus
                            ? "border-verified/35 bg-verified/10 text-verified"
                            : "border-flag/35 bg-flag/10 text-flag"
                        }`}
                      >
                        {item.in_syllabus ? "IN SYLLABUS" : "NOT IN SYLLABUS"}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-secondary">
                      <span className="rounded-full border border-hairline bg-surface px-2 py-0.5">
                        {item.category}
                      </span>
                      <span className="rounded-full border border-hairline bg-surface px-2 py-0.5">
                        {item.target_role}
                      </span>
                      {item.syllabus_topic ? (
                        <span className="truncate text-purple">
                          · {item.syllabus_topic}
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-2 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs leading-relaxed text-secondary">
                      <strong className="font-mono text-[10px] uppercase tracking-wider text-purple">
                        Upgrade Action:{" "}
                      </strong>
                      {getSyllabusUpgradeRecommendation(item)}
                    </p>
                  </div>

                  <div className="space-y-2 md:col-span-3">
                    <div className="flex items-center justify-between font-mono text-[10px] text-muted tabular-nums">
                      <span>
                        Demand{" "}
                        <strong className="text-purple">
                          {item.market_demand}/100
                        </strong>
                      </span>
                      <span>
                        Verified{" "}
                        <strong className="text-verified">
                          {item.avg_verified_score.toFixed(1)}/5
                        </strong>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{ width: `${demandPct}%` }}
                        className="h-full rounded-full bg-[#6D28D9]"
                      />
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{ width: `${verifiedPct}%` }}
                        className="h-full rounded-full bg-[#059669]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:col-span-2 md:block md:text-right">
                    <span className="font-mono text-[10px] uppercase text-muted md:hidden">
                      Cohort Proof
                    </span>
                    <div>
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {item.verified_student_count}
                        <span className="text-muted">
                          /{item.total_student_count}
                        </span>
                      </span>
                      <div className="hidden font-mono text-[10px] text-muted md:block">
                        verified students
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 md:col-span-2 md:flex-col md:items-end">
                    <span className="font-mono text-sm font-bold text-primary tabular-nums">
                      {item.gap_score.toFixed(1)}{" "}
                      <span className="text-[10px] font-normal text-muted">
                        GAP
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${badge.className}`}
                    >
                      <StatusIcon className="h-3 w-3" strokeWidth={2} />
                      {badge.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function IndustryBenchmarksView({
  data,
  availableRoles,
  onOpenJobDrawer,
}: {
  data: UniversityCurriculumGapResponse;
  availableRoles: string[];
  onOpenJobDrawer: () => void;
}) {
  const [roleFilter, setRoleFilter] = React.useState("");
  const [demandTier, setDemandTier] = React.useState<DemandTierFilter>("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  const filteredBenchmarks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.items
      .filter((item) => {
        if (roleFilter && item.target_role !== roleFilter) return false;
        if (demandTier === "high" && item.market_demand < 80) return false;
        if (
          demandTier === "core" &&
          (item.market_demand < 60 || item.market_demand >= 80)
        ) {
          return false;
        }
        if (demandTier === "emerging" && item.market_demand >= 60) return false;
        if (!q) return true;
        return (
          item.skill_name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.target_role.toLowerCase().includes(q) ||
          (item.syllabus_topic ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.market_demand - a.market_demand);
  }, [data.items, roleFilter, demandTier, searchQuery]);

  const groupedByRole = React.useMemo(() => {
    const groups = new Map<string, CurriculumGapItem[]>();
    for (const item of filteredBenchmarks) {
      const role = item.target_role || "General Track";
      const list = groups.get(role) ?? [];
      list.push(item);
      groups.set(role, list);
    }
    return Array.from(groups.entries()).map(([role, items]) => {
      const avgDemand = Math.round(
        items.reduce((sum, i) => sum + i.market_demand, 0) / items.length
      );
      const syllabusCovered = items.filter((i) => i.in_syllabus).length;
      return {
        role,
        items,
        avgDemand,
        syllabusCovered,
      };
    });
  }, [filteredBenchmarks]);

  const resetFilters = () => {
    setRoleFilter("");
    setDemandTier("all");
    setSearchQuery("");
  };

  return (
    <div className="w-full space-y-6">
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-7"
      >
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                <Target className="h-3 w-3" strokeWidth={2} />
                <span>EMPLOYER SKILL STANDARDS</span>
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B8B0C8] tabular-nums">
                {filteredBenchmarks.length} OF {data.items.length} BENCHMARKS
              </span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Industry Benchmarks
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Explore indexed employer skill benchmarks grouped by target role and
              ranked by live market demand score.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenJobDrawer}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF5C1C] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12]"
          >
            <BriefcaseBusiness className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Ingest Job Demand</span>
          </button>
        </div>
      </motion.header>

      {/* Search + Role + Market Demand Score Filters */}
      <div className="saas-card space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-hairline bg-surface p-1">
            {(
              [
                { id: "all" as const, label: "All Demand" },
                { id: "high" as const, label: "High Demand (≥ 80)" },
                { id: "core" as const, label: "Core (60–79)" },
                { id: "emerging" as const, label: "Emerging (< 60)" },
              ] as const
            ).map((pill) => {
              const active = demandTier === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setDemandTier(pill.id)}
                  className={`rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-purple text-white shadow-xs"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Filter benchmarks by target role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-xl border border-hairline bg-surface px-3 font-mono text-[11px] font-medium text-primary focus:border-purple focus:outline-none"
            >
              <option value="">All Target Roles</option>
              {availableRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                strokeWidth={2}
              />
              <input
                type="text"
                aria-label="Search industry benchmarks"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skill, category, or role..."
                className="h-9 w-full rounded-xl border border-hairline bg-surface pl-8.5 pr-3 text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none sm:w-56"
              />
            </div>
          </div>
        </div>
      </div>

      {groupedByRole.length === 0 ? (
        <EmptyState
          icon={FilterX}
          eyebrow="NO BENCHMARK MATCHES"
          title="No industry benchmarks match the active filters."
          description="Clear the role, market demand tier, or search query to inspect all indexed benchmarks."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="saas-btn-orange px-4 py-2 text-xs"
            >
              Reset Benchmark Filters
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          {groupedByRole.map((group) => (
            <section key={group.role} className="saas-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DED6F0] bg-[#F7F4FC] px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-lg font-extrabold text-primary">
                    {group.role}
                  </h2>
                  <span className="rounded-full bg-purple/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-purple tabular-nums">
                    {group.items.length} skills
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted tabular-nums">
                  <span>
                    Avg Demand:{" "}
                    <strong className="text-purple">
                      {group.avgDemand}/100
                    </strong>
                  </span>
                  <span>
                    Syllabus Covered:{" "}
                    <strong className="text-verified">
                      {group.syllabusCovered}/{group.items.length}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((item) => (
                  <div
                    key={`${group.role}-${item.skill_name}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-hairline bg-surface/70 p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-sm font-bold text-primary">
                            {item.skill_name}
                          </h3>
                          <span className="font-mono text-[10px] text-muted">
                            {item.category}
                          </span>
                        </div>
                        <span className="shrink-0 rounded-full bg-purple/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-purple tabular-nums">
                          {item.market_demand}/100
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                        <div
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, item.market_demand)
                            )}%`,
                          }}
                          className="h-full rounded-full bg-[#6D28D9]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5 font-mono text-[10px]">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-bold uppercase ${
                          item.in_syllabus
                            ? "border-verified/35 bg-verified/10 text-verified"
                            : "border-flag/35 bg-flag/10 text-flag"
                        }`}
                      >
                        {item.in_syllabus ? "IN SYLLABUS" : "GAP"}
                      </span>

                      <span className="text-muted tabular-nums">
                        Cohort: {item.avg_verified_score.toFixed(1)}/5 ·{" "}
                        {item.verified_student_count}/{item.total_student_count}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function UniversityWorkspace() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const activeTab =
    tab === "gaps"
      ? "gaps"
      : tab === "benchmarks"
      ? "benchmarks"
      : "overview";

  const [selectedCategory, setSelectedCategory] = React.useState("");
  const [selectedRole, setSelectedRole] = React.useState("");
  const [data, setData] =
    React.useState<UniversityCurriculumGapResponse | null>(null);
  const [knownCategories, setKnownCategories] = React.useState<string[]>([]);
  const [knownRoles, setKnownRoles] = React.useState<string[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [syllabusDrawerOpen, setSyllabusDrawerOpen] = React.useState(false);
  const [jobDrawerState, setJobDrawerState] = React.useState<{
    open: boolean;
    prefillSkill: string | null;
    instanceKey: number;
  }>({ open: false, prefillSkill: null, instanceKey: 0 });
  const [proposalDrawerOpen, setProposalDrawerOpen] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getCurriculumGap(
      {
        target_role: selectedRole || undefined,
        category: selectedCategory || undefined,
      },
      controller.signal
    )
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
        setIsLoading(false);

        const nextCats = res.items
          .map((item) => item.category)
          .filter((v) => v && v.trim() !== "");
        const nextRoles = res.items
          .map((item) => item.target_role)
          .filter((v) => v && v.trim() !== "");

        setKnownCategories((prev) =>
          Array.from(new Set([...prev, ...nextCats])).sort((a, b) =>
            a.localeCompare(b)
          )
        );
        setKnownRoles((prev) =>
          Array.from(new Set([...prev, ...nextRoles])).sort((a, b) =>
            a.localeCompare(b)
          )
        );
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load curriculum gap telemetry from SkillProof API."
        );
        setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCategory, selectedRole, reloadNonce]);

  const triggerRefresh = React.useCallback(() => {
    setIsLoading(true);
    setError(null);
    setReloadNonce((n) => n + 1);
  }, []);

  const handleCategoryChange = React.useCallback((category: string) => {
    setIsLoading(true);
    setError(null);
    setSelectedCategory(category);
  }, []);

  const handleRoleChange = React.useCallback((role: string) => {
    setIsLoading(true);
    setError(null);
    setSelectedRole(role);
  }, []);

  const openJobDrawer = React.useCallback((prefillSkill: string | null) => {
    setJobDrawerState((prev) => ({
      open: true,
      prefillSkill,
      instanceKey: prev.instanceKey + 1,
    }));
  }, []);

  const closeJobDrawer = React.useCallback(() => {
    setJobDrawerState((prev) => ({ ...prev, open: false }));
  }, []);

  const summary = data?.summary;

  return (
    <div className="w-full space-y-6">
      {activeTab === "overview" ? (
        /* Executive Obsidian (#0B0714) Campus Readiness Banner */
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#6D28D9]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-12 h-64 w-64 rounded-full bg-[#FF5C1C]/15 blur-3xl"
          />

          <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE]">
                  STAGE 03 · UNIVERSITY SKILLS INTELLIGENCE
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  <Lock className="h-3 w-3" strokeWidth={2} />
                  <span>ZERO STUDENT PII</span>
                </span>
              </div>
              <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Campus Readiness Overview
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
                Benchmark university syllabi against live employer skill demand
                and aggregate verified student proof, then export modernization
                proposals.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSyllabusDrawerOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.07] px-4 text-xs font-semibold text-[#E9E2F8] transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12] hover:text-white"
              >
                <FileUp className="h-3.5 w-3.5 text-[#C4B5FD]" strokeWidth={2} />
                <span>Upload Syllabus PDF</span>
              </button>

              <button
                type="button"
                onClick={() => openJobDrawer(null)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.07] px-4 text-xs font-semibold text-[#E9E2F8] transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12] hover:text-white"
              >
                <BriefcaseBusiness
                  className="h-3.5 w-3.5 text-[#C4B5FD]"
                  strokeWidth={2}
                />
                <span>Ingest Job Demand</span>
              </button>

              <button
                type="button"
                onClick={() => setProposalDrawerOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5C1C] px-5 text-xs font-semibold text-white shadow-[0_6px_20px_-4px_rgba(255,92,28,0.45)] transition-colors hover:bg-[#E54E12] sm:text-sm"
              >
                <Sparkles className="h-4 w-4" strokeWidth={2} />
                <span>Generate Proposal</span>
              </button>
            </div>
          </div>

          {/* Campus Readiness KPI Bar */}
          <div className="relative mt-6 grid grid-cols-2 gap-3.5 border-t border-white/[0.10] pt-6 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                Avg Verified Readiness
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  summary
                    ? getReadinessColorClass(summary.avg_verified_readiness)
                    : "text-white"
                }`}
              >
                {summary
                  ? `${summary.avg_verified_readiness.toFixed(1)}%`
                  : "—"}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                Critical Curriculum Gaps
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-[#FF7139] tabular-nums">
                {summary ? summary.critical_gaps_count : "—"}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                Outdated Topics
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {summary ? summary.outdated_topics_count : "—"}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                Aligned Benchmarks
              </div>
              <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {summary ? summary.aligned_count : "—"}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-white/[0.08] bg-[#140E24]/90 p-4 sm:col-span-2 lg:col-span-1">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B8B0C8]">
                Cohort &amp; Benchmarks
              </div>
              <div className="mt-1.5 font-mono text-base font-bold text-white tabular-nums">
                {summary ? `${summary.total_candidates} audited` : "—"}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#B8B0C8] tabular-nums">
                {summary ? `${summary.total_benchmarks} benchmarks` : ""}
              </div>
            </div>
          </div>
        </motion.header>
      ) : null}

      {/* Main Content */}
      {error ? (
        <ErrorBanner
          title="Curriculum Intelligence Unavailable"
          message={error}
          onRetry={triggerRefresh}
        />
      ) : null}

      {isLoading && !data ? (
        <LoadingSkeleton variant="table" rows={6} />
      ) : data ? (
        <div className={isLoading ? "opacity-60 transition-opacity" : ""}>
          {activeTab === "gaps" ? (
            <CurriculumGapsView
              data={data}
              selectedCategory={selectedCategory}
              selectedRole={selectedRole}
              onCategoryChange={handleCategoryChange}
              onRoleChange={handleRoleChange}
              availableCategories={knownCategories}
              availableRoles={knownRoles}
              onOpenSyllabusDrawer={() => setSyllabusDrawerOpen(true)}
              onOpenJobDrawer={() => openJobDrawer(null)}
              onOpenProposalDrawer={() => setProposalDrawerOpen(true)}
            />
          ) : activeTab === "benchmarks" ? (
            <IndustryBenchmarksView
              data={data}
              availableRoles={knownRoles}
              onOpenJobDrawer={() => openJobDrawer(null)}
            />
          ) : (
            <CampusOverviewSummary
              data={data}
              onOpenSyllabusDrawer={() => setSyllabusDrawerOpen(true)}
              onOpenJobDrawer={() => openJobDrawer(null)}
              onAddEmergingSkill={(skillName) => openJobDrawer(skillName)}
            />
          )}
        </div>
      ) : null}

      {/* Slide-Over Ingestion & Proposal Studio Drawers */}
      <AnimatePresence>
        {syllabusDrawerOpen ? (
          <SyllabusUploadDrawer
            key="syllabus-drawer"
            onClose={() => setSyllabusDrawerOpen(false)}
            onSuccess={triggerRefresh}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {jobDrawerState.open ? (
          <JobDemandDrawer
            key={`job-drawer-${jobDrawerState.instanceKey}`}
            initialSkillName={jobDrawerState.prefillSkill}
            onClose={closeJobDrawer}
            onSuccess={triggerRefresh}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {proposalDrawerOpen ? (
          <ProposalStudioDrawer
            key="proposal-studio-drawer"
            defaultTargetRole={selectedRole}
            onClose={() => setProposalDrawerOpen(false)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

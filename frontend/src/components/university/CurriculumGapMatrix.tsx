"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileUp,
  FilterX,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import type {
  CurriculumGapItem,
  CurriculumGapStatus,
  UniversityCurriculumGapResponse,
} from "@/types/skillproof";
import { EmptyState } from "@/components/ui/StateViews";

interface CurriculumGapMatrixProps {
  data: UniversityCurriculumGapResponse;
  selectedCategory: string;
  selectedRole: string;
  onCategoryChange: (category: string) => void;
  onRoleChange: (role: string) => void;
  availableCategories: string[];
  availableRoles: string[];
  onAddEmergingSkill: (skillName: string) => void;
  onOpenSyllabusDrawer: () => void;
  onOpenJobDrawer: () => void;
}

type StatusTab = "all" | CurriculumGapStatus;

function getGapStatusBadge(status: CurriculumGapStatus): {
  label: string;
  className: string;
  Icon: typeof AlertTriangle;
} {
  switch (status) {
    case "critical_gap":
      return {
        label: "CRITICAL GAP",
        className: "border-flag/40 bg-flag/10 text-flag",
        Icon: AlertTriangle,
      };
    case "outdated_topic":
      return {
        label: "OUTDATED TOPIC",
        className: "border-claim/40 bg-claim/10 text-claim",
        Icon: Clock3,
      };
    case "aligned":
      return {
        label: "ALIGNED",
        className: "border-verified/40 bg-verified/10 text-verified",
        Icon: CheckCircle2,
      };
  }
}

function getUpgradeRecommendation(item: CurriculumGapItem): string {
  if (item.gap_status === "critical_gap") {
    return item.in_syllabus
      ? `Add hands-on lab assessments to boost verified ${item.skill_name} proficiency.`
      : `Introduce ${item.skill_name} module for ${item.target_role} track.`;
  }
  if (item.gap_status === "outdated_topic") {
    return `Low market demand (${item.market_demand}/100) — consider retiring or condensing.`;
  }
  return `Syllabus and verified cohort proficiency aligned with market demand.`;
}

export function CurriculumGapMatrix({
  data,
  selectedCategory,
  selectedRole,
  onCategoryChange,
  onRoleChange,
  availableCategories,
  availableRoles,
  onAddEmergingSkill,
  onOpenSyllabusDrawer,
  onOpenJobDrawer,
}: CurriculumGapMatrixProps) {
  const [statusTab, setStatusTab] = React.useState<StatusTab>("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  const items = data.items;

  const counts = React.useMemo(() => {
    let critical = 0;
    let outdated = 0;
    let aligned = 0;
    for (const item of items) {
      if (item.gap_status === "critical_gap") critical += 1;
      else if (item.gap_status === "outdated_topic") outdated += 1;
      else aligned += 1;
    }
    return {
      all: items.length,
      critical_gap: critical,
      outdated_topic: outdated,
      aligned,
    };
  }, [items]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusTab !== "all" && item.gap_status !== statusTab) {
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
  }, [items, statusTab, searchQuery]);

  const hasAnyFilters =
    statusTab !== "all" ||
    searchQuery.trim() !== "" ||
    selectedCategory !== "" ||
    selectedRole !== "";

  const resetLocalAndServerFilters = () => {
    setStatusTab("all");
    setSearchQuery("");
    if (selectedCategory) onCategoryChange("");
    if (selectedRole) onRoleChange("");
  };

  if (items.length === 0 && !selectedCategory && !selectedRole) {
    return (
      <EmptyState
        icon={FileUp}
        eyebrow="BENCHMARK CATALOG EMPTY"
        title="No curriculum benchmarks or market postings indexed yet."
        description="Upload a department syllabus PDF, ingest industry job descriptions, and upload student resumes in Stage 01 to compute live curriculum gaps."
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
    <div className="space-y-5">
      {/* Zero-Candidates Notice */}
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

      {/* Matrix + Emerging Skills Rail Layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_310px] xl:items-start">
        {/* Main Matrix Column */}
        <div className="min-w-0 space-y-4">
          {/* Matrix Filter Bar */}
          <div className="saas-card p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Segmented Status Tabs */}
              <div
                role="tablist"
                aria-label="Curriculum gap status filter"
                className="flex flex-wrap items-center gap-1 rounded-full border border-hairline bg-surface p-1"
              >
                {(
                  [
                    { id: "all" as const, label: "All", count: counts.all },
                    {
                      id: "critical_gap" as const,
                      label: "Critical Gaps",
                      count: counts.critical_gap,
                    },
                    {
                      id: "outdated_topic" as const,
                      label: "Outdated Topics",
                      count: counts.outdated_topic,
                    },
                    {
                      id: "aligned" as const,
                      label: "Aligned",
                      count: counts.aligned,
                    },
                  ] as const
                ).map((tab) => {
                  const active = statusTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusTab(tab.id)}
                      className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        active
                          ? "text-white"
                          : "text-secondary hover:text-primary"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="uni-gap-tab"
                          transition={{
                            type: "spring",
                            stiffness: 460,
                            damping: 36,
                          }}
                          className="absolute inset-0 rounded-full bg-purple shadow-xs"
                        />
                      ) : null}
                      <span className="relative z-10">{tab.label}</span>
                      <span
                        className={`relative z-10 font-mono text-[10px] tabular-nums ${
                          active ? "text-white/85" : "text-muted"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Category, Target Role & Local Search */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
                <select
                  aria-label="Filter by category"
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
                  aria-label="Filter by target role"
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
                    aria-label="Search curriculum benchmarks"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter skill or topic..."
                    className="h-9 w-full rounded-xl border border-hairline bg-surface pl-8.5 pr-3 text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none lg:w-44"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Skills Taxonomy & Curriculum Gap Matrix */}
          {filteredItems.length === 0 ? (
            <EmptyState
              icon={FilterX}
              eyebrow="MATRIX FILTER ZERO MATCHES"
              title="No benchmarks match the active filters."
              description="Clear the status tab, category, target role, or search query to inspect all curriculum benchmarks."
              action={
                hasAnyFilters ? (
                  <button
                    type="button"
                    onClick={resetLocalAndServerFilters}
                    className="saas-btn-orange px-4 py-2 text-xs"
                  >
                    Reset Matrix Filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="saas-card overflow-hidden">
              {/* Desktop Header */}
              <div className="hidden grid-cols-12 items-center gap-4 border-b border-hairline bg-surface px-5 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted md:grid">
                <div className="col-span-4">Skill &amp; Syllabus Coverage</div>
                <div className="col-span-4">
                  Market Demand vs. Cohort Readiness
                </div>
                <div className="col-span-2 text-right">Cohort Proof</div>
                <div className="col-span-2 text-right">Gap &amp; Status</div>
              </div>

              <div className="divide-y divide-hairline">
                {filteredItems.map((item: CurriculumGapItem) => {
                  const badge = getGapStatusBadge(item.gap_status);
                  const StatusIcon = badge.Icon;
                  const demandPct = Math.min(
                    100,
                    Math.max(0, item.market_demand)
                  );
                  const verifiedPct = Math.min(
                    100,
                    Math.max(0, item.avg_verified_score * 20)
                  );
                  const claimedPct = Math.min(
                    100,
                    Math.max(0, item.avg_student_score * 20)
                  );
                  const recommendation = getUpgradeRecommendation(item);

                  return (
                    <div
                      key={`${item.skill_name}-${item.target_role}`}
                      className="grid grid-cols-1 gap-3.5 bg-elevated px-5 py-4 transition-colors hover:bg-surface/75 md:grid-cols-12 md:items-center md:gap-4"
                    >
                      {/* Col 1: Skill, Syllabus Coverage & Recommendation */}
                      <div className="min-w-0 md:col-span-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-primary">
                            {item.skill_name}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                              item.in_syllabus
                                ? "border-verified/35 bg-verified/10 text-verified"
                                : "border-flag/35 bg-flag/10 text-flag"
                            }`}
                          >
                            {item.in_syllabus
                              ? "IN SYLLABUS"
                              : "MISSING"}
                          </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-secondary">
                          <span className="rounded-full border border-hairline bg-surface px-2 py-0.5">
                            {item.category}
                          </span>
                          <span className="rounded-full border border-hairline bg-surface px-2 py-0.5">
                            {item.target_role}
                          </span>
                        </div>

                        {item.in_syllabus && item.syllabus_topic ? (
                          <p className="mt-1.5 truncate text-[11px] font-medium text-purple">
                            Topic: {item.syllabus_topic}
                          </p>
                        ) : null}

                        <p className="mt-1 text-[11px] leading-snug text-muted">
                          {recommendation}
                        </p>
                      </div>

                      {/* Col 2: Animated Market Demand vs. Verified Cohort Proficiency */}
                      <div className="space-y-2 md:col-span-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted tabular-nums">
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
                            {item.avg_student_score > 0
                              ? ` · Claim ${item.avg_student_score.toFixed(1)}`
                              : ""}
                          </span>
                        </div>

                        {/* Bar 1: Royal Purple Industry Demand */}
                        <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                          <motion.div
                            initial={{ width: "0%" }}
                            whileInView={{ width: `${demandPct}%` }}
                            viewport={{ once: true }}
                            transition={{
                              duration: 0.55,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="h-full rounded-full bg-[#6D28D9]"
                          />
                        </div>

                        {/* Bar 2: Emerald Verified Cohort Proficiency + Claim Ghost */}
                        <div className="relative h-2 w-full overflow-hidden rounded-full bg-subtle">
                          {claimedPct > 0 ? (
                            <div
                              style={{ width: `${claimedPct}%` }}
                              title={`Avg claimed score: ${item.avg_student_score.toFixed(1)}/5`}
                              className="absolute inset-y-0 left-0 rounded-full bg-claim/30"
                            />
                          ) : null}
                          <motion.div
                            initial={{ width: "0%" }}
                            whileInView={{ width: `${verifiedPct}%` }}
                            viewport={{ once: true }}
                            transition={{
                              duration: 0.6,
                              delay: 0.08,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            title={`Avg verified score: ${item.avg_verified_score.toFixed(1)}/5`}
                            className="relative z-10 h-full rounded-full bg-[#059669]"
                          />
                        </div>
                      </div>

                      {/* Col 3: Cohort Coverage */}
                      <div className="flex items-center justify-between md:col-span-2 md:block md:text-right">
                        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted md:hidden">
                          Cohort Coverage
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

                      {/* Col 4: Gap Score & Status Stamp */}
                      <div className="flex items-center justify-between gap-2 md:col-span-2 md:flex-col md:items-end">
                        <span className="font-mono text-sm font-bold text-primary tabular-nums">
                          {item.gap_score.toFixed(1)}
                          <span className="ml-1 text-[10px] font-normal text-muted">
                            GAP
                          </span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${badge.className}`}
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

        {/* Emerging Unbenchmarked Skills Rail */}
        <aside
          aria-label="Emerging unbenchmarked student skills"
          className="saas-card overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-3.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-purple" strokeWidth={2} />
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-primary">
                Emerging Skills Rail
              </span>
            </div>
            <span className="rounded-full bg-purple/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-purple tabular-nums">
              {data.unbenchmarked_student_skills.length}
            </span>
          </div>

          <div className="p-4">
            <p className="text-xs leading-relaxed text-secondary">
              Skills extracted from student resumes that are not yet tracked in
              industry curriculum benchmarks.
            </p>

            {data.unbenchmarked_student_skills.length === 0 ? (
              <div className="mt-4 rounded-xl border border-hairline bg-surface px-3 py-5 text-center font-mono text-[11px] text-muted">
                All student-claimed skills are currently benchmarked.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-surface">
                {data.unbenchmarked_student_skills.map((skill) => (
                  <li
                    key={skill}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <span className="truncate text-xs font-semibold text-primary">
                      {skill}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddEmergingSkill(skill)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-purple/30 bg-elevated px-2.5 py-1 font-mono text-[10px] font-semibold text-purple transition-colors hover:bg-purple hover:text-white"
                    >
                      <Plus className="h-3 w-3" strokeWidth={2} />
                      <span>Add to Demand</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

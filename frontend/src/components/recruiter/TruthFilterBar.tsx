"use client";

import * as React from "react";
import {
  AlertTriangle,
  BadgeCheck,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Users,
} from "lucide-react";

export type PipelineStageFilter =
  | "active"
  | "human_review"
  | "shortlisted"
  | "rejected";

export interface TruthFilterState {
  search: string;
  skill: string;
  minScore: number;
  minAuthenticity: number;
  pipelineStage: PipelineStageFilter;
}

export interface PipelineCounts {
  active: number;
  humanReview: number;
  shortlisted: number;
  rejected: number;
}

export const DEFAULT_TRUTH_FILTERS: TruthFilterState = {
  search: "",
  skill: "",
  minScore: 0,
  minAuthenticity: 0,
  pipelineStage: "active",
};

interface TruthFilterBarProps {
  filters: TruthFilterState;
  onChange: (next: TruthFilterState) => void;
  onReset: () => void;
  resultCount: number;
  pipelineCounts: PipelineCounts;
  isLoading: boolean;
  hasActiveFilters: boolean;
}

export function TruthFilterBar({
  filters,
  onChange,
  onReset,
  resultCount,
  pipelineCounts,
  isLoading,
  hasActiveFilters,
}: TruthFilterBarProps) {
  const activePreset =
    filters.minAuthenticity === 90 && filters.minScore === 0
      ? "auth90"
      : filters.minScore === 75 && filters.minAuthenticity === 0
      ? "suit75"
      : !hasActiveFilters
      ? "all"
      : "custom";

  const stagePills: Array<{
    id: PipelineStageFilter;
    label: string;
    count: number;
    icon: typeof Users;
    activeClass: string;
    badgeClass: string;
  }> = [
    {
      id: "active",
      label: "All Active",
      count: pipelineCounts.active,
      icon: Users,
      activeClass: "border-purple bg-purple text-white shadow-xs",
      badgeClass: "bg-white/20 text-white",
    },
    {
      id: "human_review",
      label: "Needs Human Review",
      count: pipelineCounts.humanReview,
      icon: AlertTriangle,
      activeClass: "border-claim bg-claim text-white shadow-xs",
      badgeClass: "border-claim/35 bg-claim/15 text-claim",
    },
    {
      id: "shortlisted",
      label: "Shortlisted",
      count: pipelineCounts.shortlisted,
      icon: BadgeCheck,
      activeClass: "border-verified bg-verified text-white shadow-xs",
      badgeClass: "border-verified/35 bg-verified/15 text-verified",
    },
    {
      id: "rejected",
      label: "Rejected / Removed",
      count: pipelineCounts.rejected,
      icon: Trash2,
      activeClass: "border-flag bg-flag text-white shadow-xs",
      badgeClass: "border-flag/35 bg-flag/15 text-flag",
    },
  ];

  return (
    <section
      aria-label="Truth Filter Command Bar"
      className="saas-card space-y-4 p-4 sm:p-5"
    >
      {/* Pipeline Stage Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline pb-3.5">
        <div
          role="tablist"
          aria-label="Recruiter pipeline stages"
          className="flex flex-wrap items-center gap-1.5"
        >
          {stagePills.map((pill) => {
            const active = filters.pipelineStage === pill.id;
            const Icon = pill.icon;
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() =>
                  onChange({ ...filters, pipelineStage: pill.id })
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? pill.activeClass
                    : "border-hairline bg-surface text-secondary hover:border-purple/40 hover:text-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>{pill.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : pill.id === "active"
                      ? "bg-elevated text-muted"
                      : `border ${pill.badgeClass}`
                  }`}
                >
                  {isLoading ? "…" : pill.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12 md:items-end">
        {/* Search Input */}
        <div className="md:col-span-4">
          <label
            htmlFor="recruiter-search"
            className="mb-1.5 block text-xs font-semibold text-secondary"
          >
            Search Candidate / ID / Role
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              strokeWidth={2}
            />
            <input
              id="recruiter-search"
              type="text"
              value={filters.search}
              onChange={(e) =>
                onChange({ ...filters, search: e.target.value })
              }
              placeholder="e.g. Priya, RES-A1B2, Backend..."
              className="h-10 w-full rounded-xl border border-hairline bg-surface pl-9 pr-3.5 text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none"
            />
          </div>
        </div>

        {/* Skill Filter Input */}
        <div className="md:col-span-3">
          <label
            htmlFor="recruiter-skill"
            className="mb-1.5 block text-xs font-semibold text-secondary"
          >
            Skill Filter
          </label>
          <div className="relative">
            <Tag
              className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              strokeWidth={2}
            />
            <input
              id="recruiter-skill"
              type="text"
              value={filters.skill}
              onChange={(e) => onChange({ ...filters, skill: e.target.value })}
              placeholder="Python, FastAPI, Docker..."
              className="h-10 w-full rounded-xl border border-hairline bg-surface pl-9 pr-3.5 text-xs text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none"
            />
          </div>
        </div>

        {/* Min Suitability Range */}
        <div className="md:col-span-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="recruiter-min-score"
              className="text-xs font-semibold text-secondary"
            >
              Min Suitability
            </label>
            <span className="font-mono text-[11px] font-bold text-purple tabular-nums">
              {filters.minScore}%
            </span>
          </div>
          <div className="flex h-10 items-center rounded-xl border border-hairline bg-surface px-3">
            <input
              id="recruiter-min-score"
              type="range"
              min={0}
              max={100}
              step={5}
              value={filters.minScore}
              onChange={(e) =>
                onChange({ ...filters, minScore: Number(e.target.value) })
              }
              className="h-1.5 w-full cursor-pointer accent-[#6D28D9]"
            />
          </div>
        </div>

        {/* Min Authenticity Range */}
        <div className="md:col-span-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="recruiter-min-auth"
              className="text-xs font-semibold text-secondary"
            >
              Min Authenticity
            </label>
            <span className="font-mono text-[11px] font-bold text-verified tabular-nums">
              {filters.minAuthenticity}%
            </span>
          </div>
          <div className="flex h-10 items-center rounded-xl border border-hairline bg-surface px-3">
            <input
              id="recruiter-min-auth"
              type="range"
              min={0}
              max={100}
              step={5}
              value={filters.minAuthenticity}
              onChange={(e) =>
                onChange({
                  ...filters,
                  minAuthenticity: Number(e.target.value),
                })
              }
              className="h-1.5 w-full cursor-pointer accent-[#059669]"
            />
          </div>
        </div>

        {/* Result Count & Reset */}
        <div className="flex h-10 items-center justify-between gap-2 md:col-span-1 md:justify-end">
          <div className="flex items-center gap-1.5 md:hidden">
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-purple"
              strokeWidth={2}
            />
            <span className="font-mono text-[11px] font-semibold text-secondary tabular-nums">
              {isLoading ? "SYNCING..." : `${resultCount} INDEXED`}
            </span>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-primary hover:border-purple/40 hover:bg-purple/5"
            >
              <RotateCcw className="h-3 w-3 text-purple" strokeWidth={2} />
              <span>Reset</span>
            </button>
          ) : (
            <span className="hidden rounded-full bg-surface px-3 py-1.5 font-mono text-[11px] font-bold text-secondary tabular-nums md:inline">
              {isLoading ? "…" : `${resultCount}`}
            </span>
          )}
        </div>
      </div>

      {/* Quick Filter Pills & Status Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            PRESETS:
          </span>
          <button
            type="button"
            onClick={onReset}
            className={`rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition-colors ${
              activePreset === "all"
                ? "border-purple bg-purple text-white"
                : "border-hairline bg-surface text-secondary hover:border-purple/40"
            }`}
          >
            All Candidates
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filters,
                minAuthenticity: 90,
                minScore: 0,
              })
            }
            className={`rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition-colors ${
              activePreset === "auth90"
                ? "border-purple bg-purple text-white"
                : "border-hairline bg-surface text-secondary hover:border-purple/40"
            }`}
          >
            Authenticity ≥ 90%
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filters,
                minScore: 75,
                minAuthenticity: 0,
              })
            }
            className={`rounded-full border px-3 py-1 font-mono text-[10px] font-semibold transition-colors ${
              activePreset === "suit75"
                ? "border-purple bg-purple text-white"
                : "border-hairline bg-surface text-secondary hover:border-purple/40"
            }`}
          >
            Suitability ≥ 75%
          </button>
        </div>

        <span className="font-mono text-[11px] font-medium text-muted tabular-nums">
          {isLoading
            ? "Querying candidate records..."
            : `${resultCount} candidate${resultCount === 1 ? "" : "s"} matching criteria`}
        </span>
      </div>
    </section>
  );
}

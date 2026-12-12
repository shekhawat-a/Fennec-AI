"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Clock3,
  HelpCircle,
  Loader2,
  Minus,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { updateAuditPolicy } from "@/lib/api";
import type { AuditPolicy, JobDrive, TrapStrictness } from "@/types/skillproof";

interface AuditPolicyDrawerProps {
  open: boolean;
  policy: AuditPolicy | null;
  isLoadingPolicy: boolean;
  selectedDrive?: JobDrive | null;
  onClose: () => void;
  onSaved: (updated: AuditPolicy) => void;
}

interface PolicyPreset {
  id: string;
  label: string;
  policyName: string;
  questions: number;
  durationMinutes: number;
  subtitle: string;
}

const POLICY_PRESETS: readonly PolicyPreset[] = [
  {
    id: "rapid",
    label: "Rapid Screen",
    policyName: "Rapid Screen Audit",
    questions: 6,
    durationMinutes: 12,
    subtitle: "6 Qs · 12 Min",
  },
  {
    id: "standard",
    label: "Standard Forensic",
    policyName: "Standard Forensic Audit",
    questions: 8,
    durationMinutes: 15,
    subtitle: "8 Qs · 15 Min",
  },
  {
    id: "deep",
    label: "Deep Forensic",
    policyName: "Deep Forensic Audit",
    questions: 10,
    durationMinutes: 20,
    subtitle: "10 Qs · 20 Min",
  },
];

function clampQuestions(val: number): number {
  return Math.min(12, Math.max(5, Math.round(val)));
}

function clampDuration(val: number): number {
  return Math.min(25, Math.max(10, Math.round(val)));
}

function AuditPolicyDrawerForm({
  policy,
  isLoadingPolicy,
  selectedDrive,
  onClose,
  onSaved,
}: {
  policy: AuditPolicy | null;
  isLoadingPolicy: boolean;
  selectedDrive?: JobDrive | null;
  onClose: () => void;
  onSaved: (updated: AuditPolicy) => void;
}) {
  const [policyName, setPolicyName] = React.useState(
    () => policy?.policy_name || "Standard Forensic Audit"
  );
  const [baseQuestions, setBaseQuestions] = React.useState(() =>
    policy ? clampQuestions(policy.base_question_count) : 8
  );
  const [durationMinutes, setDurationMinutes] = React.useState(() =>
    policy ? clampDuration(policy.duration_minutes) : 15
  );
  const [autoScale, setAutoScale] = React.useState(() =>
    policy ? Boolean(policy.auto_scale_to_claims) : true
  );
  const [allowPractice, setAllowPractice] = React.useState(() =>
    policy ? Boolean(policy.allow_practice_mode) : true
  );
  const [trapStrictness, setTrapStrictness] = React.useState<TrapStrictness>(
    () => policy?.trap_strictness ?? "standard"
  );
  const [isSaving, setIsSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleApplyPreset = (preset: PolicyPreset) => {
    setPolicyName(preset.policyName);
    setBaseQuestions(preset.questions);
    setDurationMinutes(preset.durationMinutes);
    setErrorMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanedName = policyName.trim();
    if (!cleanedName) {
      setErrorMessage("Policy name cannot be empty.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      const updated = await updateAuditPolicy({
        drive_id: selectedDrive?.id ?? null,
        policy_name: cleanedName,
        base_question_count: clampQuestions(baseQuestions),
        duration_minutes: clampDuration(durationMinutes),
        auto_scale_to_claims: autoScale,
        allow_practice_mode: allowPractice,
        trap_strictness: trapStrictness,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to save recruiter audit policy."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-policy-drawer-title"
    >
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={() => {
          if (!isSaving) onClose();
        }}
        className="fixed inset-0 bg-[#120B1F]/55 backdrop-blur-xs"
      />

      {/* Slide-over Panel */}
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 360, damping: 36 }}
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-hairline bg-white text-[#1A1423] shadow-2xl dark:bg-[#120B1F] dark:text-[#FAF8FF]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-hairline bg-[#F9F7FD] px-6 py-5 dark:bg-[#1B112E]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#6D28D9]/30 bg-[#6D28D9]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9] dark:border-[#A78BFA]/30 dark:bg-[#A78BFA]/15 dark:text-[#DDD6FE]">
                <SlidersHorizontal className="h-3 w-3" strokeWidth={2} />
                <span>FORENSIC GOVERNANCE</span>
              </div>
              <span className="inline-flex items-center rounded-full border border-[#E8E2F4] bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#4C1D95] dark:bg-[#25173E] dark:text-[#DDD6FE]">
                {selectedDrive
                  ? `Drive Policy: ${selectedDrive.title}`
                  : "Global Recruiter Policy"}
              </span>
            </div>
            <h2
              id="audit-policy-drawer-title"
              className="mt-2 font-display text-xl font-extrabold tracking-tight text-primary"
            >
              Recruiter Audit Policy
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Configure authoritative question targets, interview duration,
              claim auto-scaling, and student practice warm-ups.
            </p>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close audit policy drawer"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-white text-secondary transition-colors hover:border-[#6D28D9]/40 hover:text-primary disabled:opacity-50 dark:bg-[#25173E]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Body Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-1 flex-col justify-between overflow-y-auto"
        >
          <div className="space-y-6 p-6">
            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-flag/40 bg-flag/10 px-3.5 py-3 text-xs font-medium text-flag"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {isLoadingPolicy && !policy ? (
              <div className="flex items-center gap-2 rounded-xl border border-hairline bg-[#F9F7FD] px-4 py-3 text-xs text-secondary dark:bg-[#1B112E]">
                <Loader2 className="h-4 w-4 animate-spin text-[#6D28D9]" />
                <span>Loading active audit policy from Neon…</span>
              </div>
            ) : null}

            {/* 3 Quick Presets */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Quick Presets
                </span>
                <span className="font-mono text-[10px] text-muted">
                  1-click calibration
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {POLICY_PRESETS.map((preset) => {
                  const isActive =
                    baseQuestions === preset.questions &&
                    durationMinutes === preset.durationMinutes;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className={`flex flex-col items-start rounded-xl border px-3.5 py-3 text-left transition-all ${
                        isActive
                          ? "border-[#6D28D9] bg-[#6D28D9]/10 shadow-xs dark:border-[#A78BFA] dark:bg-[#A78BFA]/15"
                          : "border-hairline bg-[#F9F7FD] hover:border-[#6D28D9]/45 dark:bg-[#1B112E]"
                      }`}
                    >
                      <span className="font-display text-xs font-bold text-primary">
                        {preset.label}
                      </span>
                      <span className="mt-0.5 font-mono text-[11px] font-semibold text-[#6D28D9] tabular-nums dark:text-[#A78BFA]">
                        {preset.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Policy Name Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="audit-policy-name"
                className="block font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted"
              >
                Policy Name
              </label>
              <input
                id="audit-policy-name"
                type="text"
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                maxLength={120}
                placeholder="Standard Forensic Audit"
                className="h-10 w-full rounded-xl border border-hairline bg-[#F9F7FD] px-3.5 text-sm font-medium text-primary placeholder:text-muted focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none dark:bg-[#1B112E] dark:focus:border-[#A78BFA]"
              />
            </div>

            {/* Base Questions Slider / Stepper (5 to 12) */}
            <div className="space-y-3 rounded-2xl border border-hairline bg-[#F9F7FD] p-4 dark:bg-[#1B112E]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HelpCircle
                    className="h-4 w-4 text-[#6D28D9] dark:text-[#A78BFA]"
                    strokeWidth={2}
                  />
                  <label
                    htmlFor="audit-base-questions"
                    className="font-display text-sm font-bold text-primary"
                  >
                    Base Questions
                  </label>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setBaseQuestions((prev) => clampQuestions(prev - 1))
                    }
                    disabled={baseQuestions <= 5}
                    aria-label="Decrease base questions"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-white text-primary transition-colors hover:border-[#6D28D9]/45 disabled:opacity-40 dark:bg-[#25173E]"
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                  <span className="min-w-[54px] text-center font-mono text-sm font-bold text-[#6D28D9] tabular-nums dark:text-[#A78BFA]">
                    {baseQuestions} Qs
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setBaseQuestions((prev) => clampQuestions(prev + 1))
                    }
                    disabled={baseQuestions >= 12}
                    aria-label="Increase base questions"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-white text-primary transition-colors hover:border-[#6D28D9]/45 disabled:opacity-40 dark:bg-[#25173E]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>

              <input
                id="audit-base-questions"
                type="range"
                min={5}
                max={12}
                step={1}
                value={baseQuestions}
                onChange={(e) =>
                  setBaseQuestions(clampQuestions(Number(e.target.value)))
                }
                className="h-2 w-full cursor-pointer accent-[#6D28D9]"
              />
              <div className="flex justify-between font-mono text-[10px] text-muted tabular-nums">
                <span>5 Qs (Fast)</span>
                <span>8 Qs (Standard)</span>
                <span>12 Qs (Max)</span>
              </div>
            </div>

            {/* Time Budget Slider / Stepper (10 to 25 Min) */}
            <div className="space-y-3 rounded-2xl border border-hairline bg-[#F9F7FD] p-4 dark:bg-[#1B112E]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock3
                    className="h-4 w-4 text-[#FF5C1C]"
                    strokeWidth={2}
                  />
                  <label
                    htmlFor="audit-duration-minutes"
                    className="font-display text-sm font-bold text-primary"
                  >
                    Time Budget
                  </label>
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDurationMinutes((prev) => clampDuration(prev - 1))
                    }
                    disabled={durationMinutes <= 10}
                    aria-label="Decrease time budget"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-white text-primary transition-colors hover:border-[#FF5C1C]/45 disabled:opacity-40 dark:bg-[#25173E]"
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                  <span className="min-w-[62px] text-center font-mono text-sm font-bold text-[#FF5C1C] tabular-nums">
                    {durationMinutes} Min
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDurationMinutes((prev) => clampDuration(prev + 1))
                    }
                    disabled={durationMinutes >= 25}
                    aria-label="Increase time budget"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-white text-primary transition-colors hover:border-[#FF5C1C]/45 disabled:opacity-40 dark:bg-[#25173E]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>

              <input
                id="audit-duration-minutes"
                type="range"
                min={10}
                max={25}
                step={1}
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(clampDuration(Number(e.target.value)))
                }
                className="h-2 w-full cursor-pointer accent-[#FF5C1C]"
              />
              <div className="flex justify-between font-mono text-[10px] text-muted tabular-nums">
                <span>10 Min</span>
                <span>15 Min</span>
                <span>25 Min</span>
              </div>
            </div>

            {/* Trap Strictness Selector */}
            <div className="space-y-2.5 rounded-2xl border border-hairline bg-[#F9F7FD] p-4 dark:bg-[#1B112E]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-primary">
                  False-Premise Trap Strictness
                </span>
                <span className="font-mono text-[10px] uppercase text-muted">
                  {trapStrictness}
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="Trap strictness"
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    { id: "lenient", label: "Lenient", sub: "~30% Traps" },
                    { id: "standard", label: "Standard", sub: "~50% Traps" },
                    { id: "strict", label: "Strict", sub: "~70% Traps" },
                  ] as const
                ).map((opt) => {
                  const active = trapStrictness === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTrapStrictness(opt.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        active
                          ? "border-[#6D28D9] bg-[#6D28D9]/10 text-[#6D28D9] dark:border-[#A78BFA] dark:text-[#DDD6FE]"
                          : "border-hairline bg-white text-secondary hover:border-[#6D28D9]/40 dark:bg-[#25173E]"
                      }`}
                    >
                      <div className="font-display text-xs font-bold">
                        {opt.label}
                      </div>
                      <div className="font-mono text-[10px] text-muted">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Toggle: Auto-Scale to Unverified Claims */}
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-hairline bg-[#F9F7FD] p-4 transition-colors hover:border-[#6D28D9]/40 dark:bg-[#1B112E]">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-display text-sm font-bold text-primary">
                  <Sparkles
                    className="h-3.5 w-3.5 text-[#6D28D9] dark:text-[#A78BFA]"
                    strokeWidth={2}
                  />
                  <span>Auto-Scale to Unverified Claims</span>
                </div>
                <p className="text-xs leading-relaxed text-secondary">
                  Automatically expands official question count (up to 12)
                  when a candidate has many unverified resume claims.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoScale}
                onChange={(e) => setAutoScale(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#6D28D9]"
              />
            </label>

            {/* Toggle: Allow Student Practice Warm-Ups */}
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-hairline bg-[#F9F7FD] p-4 transition-colors hover:border-[#6D28D9]/40 dark:bg-[#1B112E]">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-display text-sm font-bold text-primary">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-verified"
                    strokeWidth={2}
                  />
                  <span>Allow Student Practice Warm-Ups</span>
                </div>
                <p className="text-xs leading-relaxed text-secondary">
                  Allows students to run unscored 3–4 question mic/camera
                  practice sessions without affecting official scores or
                  recruiter dossiers.
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowPractice}
                onChange={(e) => setAllowPractice(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#6D28D9]"
              />
            </label>

            {/* Compact Audit Policy Metadata */}
            {policy?.updated_by || policy?.updated_at ? (
              <div className="rounded-xl border border-hairline bg-[#F9F7FD]/70 px-3.5 py-2.5 font-mono text-[11px] text-muted dark:bg-[#1B112E]/70">
                <span>Last calibrated </span>
                {policy.updated_by ? (
                  <span>
                    by{" "}
                    <strong className="text-primary">
                      {policy.updated_by}
                    </strong>{" "}
                  </span>
                ) : null}
                {policy.updated_at ? (
                  <span>
                    on{" "}
                    {new Date(policy.updated_at).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-hairline bg-[#F9F7FD] px-6 py-4 dark:bg-[#1B112E]">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-full border border-hairline bg-white px-4 text-xs font-semibold text-secondary transition-colors hover:border-[#6D28D9]/40 hover:text-primary disabled:opacity-50 dark:bg-[#25173E]"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#FF5C1C] px-5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#E5490B] disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              <span>
                {isSaving ? "Saving Policy…" : "Save Audit Policy"}
              </span>
            </button>
          </div>
        </form>
      </motion.aside>
    </div>
  );
}

export function AuditPolicyDrawer({
  open,
  policy,
  isLoadingPolicy,
  selectedDrive,
  onClose,
  onSaved,
}: AuditPolicyDrawerProps) {
  return (
    <AnimatePresence>
      {open ? (
        <AuditPolicyDrawerForm
          key={`${selectedDrive?.id ?? "global"}-${policy?.updated_at ?? "default"}`}
          policy={policy}
          isLoadingPolicy={isLoadingPolicy}
          selectedDrive={selectedDrive}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </AnimatePresence>
  );
}

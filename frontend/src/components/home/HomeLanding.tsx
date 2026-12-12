"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  ChevronDown,
  GitBranch,
  GraduationCap,
  Mic,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { RolePortalSpotlight } from "@/components/home/RolePortalSpotlight";
import { IsometricBarChart3D } from "@/components/home/IsometricBarChart3D";
import { DifferentiatorBento3D } from "@/components/home/DifferentiatorBento3D";
import { useAuth } from "@/components/auth/AuthProvider";
import { getPublicStats } from "@/lib/api";
import type { PublicStatsResponse } from "@/types/skillproof";

const VerificationLattice3D = dynamic(
  () =>
    import("@/components/home/VerificationLattice3D").then(
      (mod) => mod.VerificationLattice3D
    ),
  {
    ssr: false,
    loading: () => <div className="h-full w-full" aria-hidden="true" />,
  }
);

const ECOSYSTEM_MARQUEE_ITEMS = [
  { label: "Local AI Proctoring", tone: "emerald" },
  { label: "3-Strike Enforcement", tone: "orange" },
  { label: "Multi-Tenant Hiring Drives", tone: "purple" },
  { label: "3D Force Skill Graph", tone: "purple" },
  { label: "GitHub Commit Diffs", tone: "emerald" },
  { label: "Double-Down Trap Engine", tone: "orange" },
  { label: "1-Click Isolated Demo Sandbox", tone: "purple" },
  { label: "Python & FastAPI", tone: "emerald" },
  { label: "Curriculum Gap AI", tone: "orange" },
] as const;

interface SegmentedProofSegment {
  label: string;
  pct: number;
  barClass: string;
  dotClass: string;
}

const PROVENANCE_SEGMENTS: SegmentedProofSegment[] = [
  {
    label: "Commit-Verified",
    pct: 58,
    barClass: "bg-[#FF5C1C]",
    dotClass: "bg-[#FF5C1C]",
  },
  {
    label: "Project-Linked",
    pct: 27,
    barClass: "bg-[#6D28D9]",
    dotClass: "bg-[#6D28D9]",
  },
  {
    label: "Unverified Claims",
    pct: 15,
    barClass: "bg-[#211138]",
    dotClass: "bg-[#211138]",
  },
];

const INTERROGATION_SEGMENTS: SegmentedProofSegment[] = [
  {
    label: "True-Premise Mastery",
    pct: 54,
    barClass: "bg-[#FF5C1C]",
    dotClass: "bg-[#FF5C1C]",
  },
  {
    label: "Trap Resilience",
    pct: 31,
    barClass: "bg-[#6D28D9]",
    dotClass: "bg-[#6D28D9]",
  },
  {
    label: "Human Review Flag",
    pct: 15,
    barClass: "bg-[#211138]",
    dotClass: "bg-[#211138]",
  },
];

type PillarTabId = "voice" | "graph" | "curriculum";

interface PillarBullet {
  label: string;
  detail: string;
}

interface PillarTab {
  id: PillarTabId;
  tabLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  bullets: PillarBullet[];
  ctaLabel: string;
  ctaHref: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const PILLAR_TABS: PillarTab[] = [
  {
    id: "voice",
    tabLabel: "01 Live Voice & Camera Audits",
    eyebrow: "ON-DEVICE PROCTORING & VOICE INTERROGATION",
    title: "Verify real engineering depth with zero-upload local AI proctoring.",
    description:
      "Live Gemini voice audits backed by local browser AI proctoring.",
    bullets: [
      {
        label: "On-Device AI Vision",
        detail: "Detects phones, multiple faces, gaze & tab switches locally.",
      },
      {
        label: "Zero Video Uploaded",
        detail: "Runs in Chrome, Edge & Safari via WebAssembly—only telemetry sent.",
      },
      {
        label: "3-Strike Enforcement",
        detail: "Live warnings with auto-termination on repeats (2 strikes for phones).",
      },
      {
        label: "Double-Down Traps",
        detail: "Spoken false-premise probing with full WebSocket text fallback.",
      },
    ],
    ctaLabel: "Launch Voice Arena",
    ctaHref: "/signup?role=student",
    icon: Mic,
  },
  {
    id: "graph",
    tabLabel: "02 GitHub & 3D Proof Graph",
    eyebrow: "COMMIT-BACKED CRYPTOGRAPHIC PROVENANCE",
    title: "Turn static resume lines into clickable commit-verified 3D nodes.",
    description:
      "Verify every resume claim directly against real GitHub commit diffs.",
    bullets: [
      {
        label: "Commit & Manifest Audit",
        detail: "Cross-checks code diffs across Python, JS/TS, Docker & SQL.",
      },
      {
        label: "3D Proof Topology",
        detail: "Separates emerald verified proofs from unverified claims visually.",
      },
      {
        label: "Clickable Repo Evidence",
        detail: "Links commit hashes and repos straight into recruiter dossiers.",
      },
      {
        label: "Live Score Sync",
        detail: "Recalculates suitability and authenticity on every verified skill.",
      },
    ],
    ctaLabel: "Explore Recruiter Truth Filter",
    ctaHref: "/signup?role=recruiter",
    icon: GitBranch,
  },
  {
    id: "curriculum",
    tabLabel: "03 Curriculum Gap Intelligence",
    eyebrow: "ACADEMIC-TO-INDUSTRY ALIGNMENT",
    title: "Align university syllabi with live engineering hiring demand.",
    description:
      "Spot department skill gaps against live hiring demand—with zero student PII.",
    bullets: [
      {
        label: "Syllabus PDF Ingestion",
        detail: "Maps course outlines directly against live industry skill weights.",
      },
      {
        label: "Automated Gap Matrix",
        detail: "Classifies Critical Gaps, Outdated Topics, and Aligned modules.",
      },
      {
        label: "Zero Student PII",
        detail: "Reports strictly aggregated cohort readiness telemetry to faculty.",
      },
      {
        label: "1-Click Proposal Export",
        detail: "Generates executive Markdown curriculum roadmaps instantly.",
      },
    ],
    ctaLabel: "Open University Lab",
    ctaHref: "/signup?role=university",
    icon: BarChart3,
  },
];

const PROTOCOL_FAQS = [
  {
    id: "webcam-privacy",
    question: "Does SkillProof record or upload candidate webcam video?",
    answer:
      "No. AI proctoring runs 100% locally in desktop Chrome, Edge, and macOS Safari via WebAssembly—only lightweight timestamped integrity events reach the recruiter dossier.",
  },
  {
    id: "drive-isolation",
    question: "How does SkillProof isolate companies and demo accounts?",
    answer:
      "Recruiters manage private, company-scoped Hiring Drives with unique invite codes (SP-...) and per-drive audit policies. Interactive Demo accounts run in an isolated sandbox separate from live signups.",
  },
  {
    id: "github",
    question:
      "How does GitHub commit verification separate proof from resume claims?",
    answer:
      "SkillProof inspects public GitHub repositories, commit diffs, and manifests like package.json and requirements.txt. Skills backed by real code upgrade into emerald Verified Proofs with clickable proof links.",
  },
  {
    id: "traps",
    question: "What is the Double-Down interrogation trap protocol?",
    answer:
      "The AI interrogator maintains a strict poker face and introduces plausible false premises during live sessions. Candidates who push back honestly earn higher authenticity scores, with every trap surfaced in the post-session reveal.",
  },
  {
    id: "rbac",
    question: "How is role-based data isolation (RBAC) enforced across portals?",
    answer:
      "Every API endpoint and WebSocket session validates an HS256 JWT on FastAPI. Students own their profiles, recruiters read drive-scoped dossiers, and universities see only zero-PII cohort aggregates.",
  },
  {
    id: "university",
    question: "How does the University Curriculum Intelligence matrix work?",
    answer:
      "Universities upload course syllabus PDFs and paste live job descriptions or skill weights. SkillProof compares demand against aggregate cohort readiness to flag Critical Gaps and export Markdown modernization proposals.",
  },
] as const;

const LIVE_VOICE_CAPTIONS = [
  "“Walk me through how your FastAPI WebSocket handler prevents race conditions under concurrent PCM frames.”",
  "“Wait — you mentioned using Python's built-in GIL lock release flag `--no-gil` in 3.10. Are you certain that flag exists?”",
  "“Good catch pushing back on that premise. Your authenticity score increased by +10.”",
] as const;

const SCROLL_REVEAL_PROPS = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
};

function EyebrowKicker({
  label,
  tone = "dark",
}: {
  label: string;
  tone?: "dark" | "light";
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] ${
        tone === "dark" ? "text-[#C4B5FD]" : "text-[#6D28D9]"
      }`}
    >
      <span className="h-2 w-2 shrink-0 bg-[#FF5C1C]" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function AnimatedCounter({
  value,
  decimals = 0,
  suffix = "",
  fallback = "—",
}: {
  value: number | null;
  decimals?: number;
  suffix?: string;
  fallback?: string;
}) {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const [displayValue, setDisplayValue] = React.useState<number>(0);

  React.useEffect(() => {
    if (value === null || !inView) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion) {
      const id = window.requestAnimationFrame(() => setDisplayValue(value));
      return () => window.cancelAnimationFrame(id);
    }

    let rafId = 0;
    const duration = 950;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(value * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, inView]);

  if (value === null) {
    return <span ref={ref}>{fallback}</span>;
  }

  const formatted =
    decimals > 0
      ? displayValue.toFixed(decimals)
      : Math.round(displayValue).toLocaleString();

  return (
    <span ref={ref}>
      {formatted}
      {suffix}
    </span>
  );
}

function SegmentedProofBar({
  segments,
  reducedMotion,
}: {
  segments: SegmentedProofSegment[];
  reducedMotion: boolean;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const inView = useInView(containerRef, { once: true, amount: 0.35 });

  return (
    <div ref={containerRef} className="mt-8 border-t border-[#EAE4F5] pt-6">
      <div className="flex h-3 w-full overflow-hidden rounded-md bg-[#F3EFFA]">
        {segments.map((segment, idx) => (
          <motion.div
            key={segment.label}
            className={`h-full ${segment.barClass} ${
              idx < segments.length - 1 ? "border-r-2 border-white" : ""
            }`}
            initial={{ width: reducedMotion ? `${segment.pct}%` : "0%" }}
            animate={{
              width: inView || reducedMotion ? `${segment.pct}%` : "0%",
            }}
            transition={{
              duration: reducedMotion ? 0 : 0.75,
              delay: reducedMotion ? 0 : idx * 0.1,
              ease: [0.22, 1, 0.36, 1],
            }}
          />
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {segments.map((segment) => (
          <div key={segment.label} className="flex items-center gap-2 text-sm">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-xs ${segment.dotClass}`}
              aria-hidden="true"
            />
            <span className="font-medium text-[#4A4358]">{segment.label}</span>
            <span className="font-mono font-semibold text-[#1A1423] tabular-nums">
              {segment.pct}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PillarMockup({
  activeTab,
  reducedMotion,
}: {
  activeTab: PillarTabId;
  reducedMotion: boolean;
}) {
  const [captionIdx, setCaptionIdx] = React.useState(0);

  React.useEffect(() => {
    if (activeTab !== "voice") return;
    const id = window.setInterval(() => {
      setCaptionIdx((prev) => (prev + 1) % LIVE_VOICE_CAPTIONS.length);
    }, 3400);
    return () => window.clearInterval(id);
  }, [activeTab]);

  if (activeTab === "voice") {
    return (
      <div className="rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 shadow-xl sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
              Voice Arena · Gemini Live
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300">
              <Camera className="h-3 w-3" />
              <span>AI PROCTOR ACTIVE · 1 FACE</span>
            </span>
            <span className="inline-flex items-center rounded-md border border-emerald-400/20 bg-slate-900/80 px-2 py-1 font-mono text-[10px] font-semibold text-emerald-300/90">
              0/3 STRIKES
            </span>
            <span className="inline-flex items-center rounded-md border border-[#A78BFA]/25 bg-[#191326] px-2 py-1 font-mono text-[10px] font-semibold text-[#C4B5FD]">
              ZERO VIDEO UPLOADED
            </span>
          </div>
        </div>

        {/* Pulsing AI Voice Orb + Live Waveform */}
        <div className="mt-5 flex flex-col items-center rounded-xl border border-[#261E38] bg-[#06040A] px-5 py-7 text-white">
          <div className="relative flex h-20 w-20 items-center justify-center">
            <motion.span
              animate={
                reducedMotion
                  ? undefined
                  : { scale: [1, 1.24, 1], opacity: [0.42, 0.14, 0.42] }
              }
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
              className="absolute inset-0 rounded-full bg-[#6D28D9]/45"
            />
            <motion.span
              animate={
                reducedMotion
                  ? undefined
                  : { scale: [1, 1.14, 1], opacity: [0.6, 0.25, 0.6] }
              }
              transition={{
                duration: 1.7,
                repeat: Infinity,
                ease: "easeInOut",
                delay: 0.2,
              }}
              className="absolute inset-2 rounded-full bg-[#FF5C1C]/40"
            />
            <span className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#6D28D9] to-[#FF5C1C] shadow-lg">
              <Mic className="h-5 w-5 text-white" strokeWidth={2} />
            </span>
          </div>

          <div className="mt-5 flex items-center gap-1.5">
            {Array.from({ length: 14 }).map((_, i) => (
              <motion.span
                key={i}
                className="w-1 rounded-full bg-gradient-to-t from-[#A78BFA] to-[#FF5C1C]"
                animate={
                  reducedMotion
                    ? { height: `${10 + ((i * 5) % 12)}px` }
                    : {
                        height: [
                          `${6 + ((i * 5) % 10)}px`,
                          `${18 + ((i * 7) % 18)}px`,
                          `${6 + ((i * 3) % 8)}px`,
                        ],
                      }
                }
                transition={{
                  duration: 0.65 + (i % 4) * 0.14,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            ))}
          </div>

          <div className="mt-5 min-h-[60px] w-full rounded-lg border border-[#261E38] bg-[#0F0B16] px-4 py-3 text-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={captionIdx}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.25 }}
                className="text-sm leading-relaxed text-white/85"
              >
                {LIVE_VOICE_CAPTIONS[captionIdx]}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#D4CBE8]">
            <ShieldAlert className="h-3.5 w-3.5 text-[#FF7139]" />
            <span>Double-Down Trap Engine Armed</span>
          </span>
          <span className="font-mono text-[11px] font-semibold text-emerald-400">
            +10 AUTHENTICITY
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#261E38] bg-[#06040A] px-3.5 py-2.5 font-mono text-xs">
          <span className="text-[#C8C0D8]">
            On-Device Vision (Phone · Multi-Face · Gaze · Tab Focus)
          </span>
          <span className="font-semibold text-emerald-400">
            Chrome · Edge · Safari Ready
          </span>
        </div>
      </div>
    );
  }

  if (activeTab === "graph") {
    return (
      <div className="rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 shadow-xl sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#A78BFA]" />
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
              GITHUB COMMIT PROOFING · 3D TELEMETRY
            </span>
          </div>
          <span className="rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            3/3 MANIFESTS MATCHED
          </span>
        </div>

        <div className="mt-5">
          <IsometricBarChart3D
            ariaLabel="GitHub Commit Proofing 3D Isometric Telemetry Chart"
            reducedMotion={reducedMotion}
            categories={["FastAPI", "PyTorch", "Postgres", "Docker"]}
            defaultFeatured={{ seriesId: "commit-proof", categoryIndex: 0 }}
            series={[
              {
                id: "commit-proof",
                label: "Commit Proof",
                tone: "emerald",
                values: [
                  {
                    value: 94,
                    callout: "8f3a21c · 94%",
                    sublabel: "FastAPI · Commit Proof",
                  },
                  {
                    value: 88,
                    callout: "4c19d0e · 88%",
                    sublabel: "PyTorch · Commit Proof",
                  },
                  {
                    value: 91,
                    callout: "9b72e4a · 91%",
                    sublabel: "Postgres · Commit Proof",
                  },
                  {
                    value: 85,
                    callout: "2d61f8b · 85%",
                    sublabel: "Docker · Commit Proof",
                  },
                ],
              },
              {
                id: "graph-depth",
                label: "Graph Depth",
                tone: "purple",
                values: [
                  {
                    value: 89,
                    callout: "FastAPI · 89%",
                    sublabel: "3D Graph Depth",
                  },
                  {
                    value: 84,
                    callout: "PyTorch · 84%",
                    sublabel: "3D Graph Depth",
                  },
                  {
                    value: 86,
                    callout: "Postgres · 86%",
                    sublabel: "3D Graph Depth",
                  },
                  {
                    value: 79,
                    callout: "Docker · 79%",
                    sublabel: "3D Graph Depth",
                  },
                ],
              },
              {
                id: "static-claim",
                label: "Static Claim",
                tone: "slate",
                values: [
                  {
                    value: 100,
                    callout: "FastAPI · 100%",
                    sublabel: "Resume Baseline Claim",
                  },
                  {
                    value: 100,
                    callout: "PyTorch · 100%",
                    sublabel: "Resume Baseline Claim",
                  },
                  {
                    value: 100,
                    callout: "Postgres · 100%",
                    sublabel: "Resume Baseline Claim",
                  },
                  {
                    value: 100,
                    callout: "Docker · 100%",
                    sublabel: "Resume Baseline Claim",
                  },
                ],
              },
            ]}
          />
        </div>

        <div className="mt-4 flex items-center justify-between rounded-lg border border-[#261E38] bg-[#06040A] px-4 py-3 text-xs">
          <span className="font-medium text-[#C8C0D8]">
            3D Skill Graph Nodes Synced
          </span>
          <span className="font-mono text-[11px] font-semibold text-emerald-400">
            EMERALD VERIFIED →
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 shadow-xl sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-[#FF7139]" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
            CURRICULUM-GAP MATRIX · 3D COHORT VIEW
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF5C1C]" />
          Critical Gap Identified
        </span>
      </div>

      <div className="mt-5">
        <IsometricBarChart3D
          ariaLabel="Curriculum-Gap Matrix 3D Isometric Cohort Chart"
          reducedMotion={reducedMotion}
          categories={["LLM Eval", "Dist. Sys", "Cloud/K8s", "SecOps"]}
          defaultFeatured={{ seriesId: "cohort-readiness", categoryIndex: 0 }}
          series={[
            {
              id: "cohort-readiness",
              label: "Cohort Readiness",
              tone: "orange",
              values: [
                {
                  value: 28,
                  callout: "LLM Eval · -64% Critical Gap",
                  sublabel: "28% Readiness vs 92% Demand",
                },
                {
                  value: 78,
                  callout: "Dist. Sys · -8% Aligned",
                  sublabel: "78% Readiness vs 86% Demand",
                },
                {
                  value: 42,
                  callout: "Cloud/K8s · -42% Needs Lab",
                  sublabel: "42% Readiness vs 84% Demand",
                },
                {
                  value: 51,
                  callout: "SecOps · -37% Gap",
                  sublabel: "51% Readiness vs 88% Demand",
                },
              ],
            },
            {
              id: "market-demand",
              label: "Market Demand",
              tone: "purple",
              values: [
                {
                  value: 92,
                  callout: "LLM Eval Demand · 92%",
                  sublabel: "Industry Benchmark Target",
                },
                {
                  value: 86,
                  callout: "Dist. Sys Demand · 86%",
                  sublabel: "Industry Benchmark Target",
                },
                {
                  value: 84,
                  callout: "Cloud/K8s Demand · 84%",
                  sublabel: "Industry Benchmark Target",
                },
                {
                  value: 88,
                  callout: "SecOps Demand · 88%",
                  sublabel: "Industry Benchmark Target",
                },
              ],
            },
          ]}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#261E38] bg-[#06040A] px-4 py-3 text-xs">
        <span className="font-medium text-[#C8C0D8]">
          Priority Modernization:{" "}
          <strong className="font-semibold text-white">
            LLM Evaluation &amp; Guardrails
          </strong>
        </span>
        <span className="font-mono text-[11px] font-semibold text-emerald-400">
          Zero Student PII
        </span>
      </div>
    </div>
  );
}

export function HomeLanding() {
  const router = useRouter();
  const { user, isLoading: authLoading, defaultRouteForRole } = useAuth();
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [stats, setStats] = React.useState<PublicStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = React.useState(true);
  const [statsError, setStatsError] = React.useState<string | null>(null);
  const [heroPaused, setHeroPaused] = React.useState(false);
  const [activePillar, setActivePillar] = React.useState<PillarTabId>("voice");
  const [openFaqId, setOpenFaqId] = React.useState<string>("webcam-privacy");

  React.useEffect(() => {
    if (!authLoading && user) {
      router.replace(defaultRouteForRole(user.role));
    }
  }, [authLoading, user, router, defaultRouteForRole]);

  const loadStats = React.useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data = await getPublicStats();
      setStats(data);
    } catch (err) {
      setStats(null);
      setStatsError(
        err instanceof Error
          ? err.message
          : "Telemetry endpoint temporarily unreachable."
      );
    } finally {
      setStatsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getPublicStats(controller.signal)
      .then((data) => {
        if (!active) return;
        setStats(data);
        setStatsError(null);
        setStatsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setStats(null);
        setStatsError(
          err instanceof Error
            ? err.message
            : "Telemetry endpoint temporarily unreachable."
        );
        setStatsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const selectedPillar =
    PILLAR_TABS.find((item) => item.id === activePillar) ?? PILLAR_TABS[0];

  if (!authLoading && user) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <div
          aria-hidden="true"
          className="h-9 w-9 animate-spin rounded-full border-2 border-purple/25 border-t-[#6D28D9]"
        />
        <p className="font-display text-lg font-bold text-primary">
          Opening your workspace...
        </p>
        <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Redirecting to {defaultRouteForRole(user.role)}
        </p>
      </div>
    );
  }

  const effectiveMotionPaused = heroPaused || shouldReduceMotion;

  return (
    <div className="w-full">
      {/* SECTION 1 (DARK) — Full-Bleed Obsidian Hero with Flanking 3D Lattice & Marquee */}
      <section
        aria-label="Hero"
        className="bg-obsidian-crown relative flex min-h-[max(660px,calc(100vh-70px))] w-full flex-col justify-between overflow-hidden border-b border-white/[0.08] bg-[#06040A] text-white"
      >
        {/* Layer 0: Full-Bleed Luminous 3D Verification Lattice */}
        <div className="absolute inset-0 z-0">
          <VerificationLattice3D paused={effectiveMotionPaused} />
        </div>

        {/* Layer 1: Subtle Center Obsidian Readability Scrim */}
        <div
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(ellipse 46% 48% at 50% 46%, rgba(6,4,10,0.78) 0%, rgba(6,4,10,0.42) 48%, rgba(6,4,10,0) 82%)",
          }}
          className="pointer-events-none absolute inset-0 z-10"
        />

        {/* Layer 2: Centered Editorial Hero Typography & Sharp CTAs */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 mx-auto flex w-full max-w-[1720px] flex-1 flex-col items-center justify-center px-4 py-20 text-center sm:px-6 lg:px-10 xl:px-12"
        >
          <div className="inline-flex items-center gap-2 rounded-md border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#DDD6FE] backdrop-blur-sm">
            <span className="h-2 w-2 shrink-0 bg-[#FF5C1C]" aria-hidden="true" />
            <span>SKILLS &amp; PROOF INTELLIGENCE</span>
          </div>

          <h1 className="mt-7 max-w-4xl font-editorial text-5xl font-medium leading-[1.06] tracking-tight text-white sm:text-6xl lg:text-[68px]">
            Hire and verify for{" "}
            <span className="bg-gradient-to-r from-[#FF7139] via-[#FF9A62] to-[#C4B5FD] bg-clip-text italic text-transparent">
              real skills
            </span>
            , not just resumes.
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#D4CBE8] sm:text-lg">
            Audit engineering resumes against GitHub commits, 3D skill graphs,
            and on-device proctored AI voice sessions.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href="/signup"
              className="group inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF5C1C] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C1C] sm:text-base"
            >
              <span>Start Free Verification</span>
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                strokeWidth={2}
              />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/[0.14] bg-[#0F0B16]/85 px-6 py-3 text-sm font-semibold text-white/90 backdrop-blur-sm transition-colors hover:border-white/[0.24] hover:bg-[#181224] hover:text-white sm:text-base"
            >
              <span>Log In / Demo</span>
            </Link>
          </div>
        </motion.div>

        {/* Bottom Hero Strip: Seamless Infinite Marquee + Discreet Motion Toggle */}
        <div className="relative z-20 flex w-full items-center border-t border-white/[0.08] bg-[#06040A]/85 backdrop-blur-md">
          <div className="marquee-wrapper relative flex-1 overflow-hidden py-3.5">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-14 bg-gradient-to-r from-[#06040A] to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#06040A] to-transparent" />

            <div
              className="animate-marquee items-center gap-3 px-4"
              style={
                effectiveMotionPaused
                  ? { animationPlayState: "paused" }
                  : undefined
              }
            >
              {[...ECOSYSTEM_MARQUEE_ITEMS, ...ECOSYSTEM_MARQUEE_ITEMS].map(
                (item, idx) => {
                  const dotClass =
                    item.tone === "emerald"
                      ? "bg-emerald-400"
                      : item.tone === "orange"
                      ? "bg-[#FF5C1C]"
                      : "bg-[#A78BFA]";
                  return (
                    <span
                      key={`${item.label}-${idx}`}
                      className="inline-flex shrink-0 items-center gap-2 rounded-md border border-white/[0.10] bg-[#0F0B16] px-3.5 py-1.5 font-mono text-[11px] font-medium text-white/90"
                    >
                      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                      <span>{item.label}</span>
                    </span>
                  );
                }
              )}
            </div>
          </div>

          <div className="relative z-30 shrink-0 border-l border-white/[0.08] bg-[#06040A]/95 px-4 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => setHeroPaused((prev) => !prev)}
              aria-pressed={heroPaused}
              aria-label={
                heroPaused
                  ? "Play background 3D verification lattice"
                  : "Pause background 3D verification lattice"
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0F0B16] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#C8C0D8] transition-colors hover:border-white/[0.22] hover:text-white"
            >
              {heroPaused ? (
                <>
                  <Play className="h-3 w-3 text-[#FF7139]" strokeWidth={2} />
                  <span>Play Motion</span>
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3 text-[#A78BFA]" strokeWidth={2} />
                  <span>Pause Motion</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 2 (LIGHT) — The Proof Layer Explained (.bg-lavender-mosaic) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        id="platform"
        aria-labelledby="platform-heading"
        className="bg-lavender-mosaic w-full scroll-mt-[70px] border-b border-[#E8E2F4] bg-[#FFFFFF] py-20 text-[#1A1423] lg:py-24"
      >
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <EyebrowKicker label="THE PROOF LAYER EXPLAINED" tone="light" />
              <h2
                id="platform-heading"
                className="mt-3 max-w-2xl font-editorial text-4xl font-medium leading-[1.12] tracking-tight text-[#1A1423] sm:text-5xl"
              >
                Two Verifications, One Defensible View of Talent
              </h2>
            </div>
            <Link
              href="/signup"
              className="group inline-flex w-fit shrink-0 items-center gap-2 rounded-lg bg-[#FF5C1C] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B]"
            >
              <span>Start Free Verification</span>
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                strokeWidth={2}
              />
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Twin Card 01 — GitHub Provenance Intelligence */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E8E2F4] bg-white p-8 shadow-sm">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
                    01 — GITHUB PROVENANCE INTELLIGENCE
                  </span>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8E2F4] bg-[#F9F7FD] text-[#6D28D9]">
                    <GitBranch className="h-4 w-4" strokeWidth={2} />
                  </span>
                </div>

                <h3 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#1A1423]">
                  Commit-diff auditing &amp; 3D proof topology
                </h3>

                <p className="mt-3 text-[15.5px] leading-relaxed text-[#4A4358] sm:text-base">
                  Cross-reference resume claims against live GitHub commits and
                  manifests. Verified code diffs upgrade into emerald nodes
                  inside an interactive 3D Skill Graph.
                </p>
              </div>

              <SegmentedProofBar
                segments={PROVENANCE_SEGMENTS}
                reducedMotion={shouldReduceMotion}
              />
            </div>

            {/* Twin Card 02 — Live Voice & Camera Interrogation */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E8E2F4] bg-white p-8 shadow-sm">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FF5C1C]">
                    02 — LIVE VOICE &amp; CAMERA INTERROGATION
                  </span>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8E2F4] bg-[#F9F7FD] text-[#FF5C1C]">
                    <Mic className="h-4 w-4" strokeWidth={2} />
                  </span>
                </div>

                <h3 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#1A1423]">
                  Recruiter-governed adaptive voice &amp; trap detection
                </h3>

                <p className="mt-3 text-[15.5px] leading-relaxed text-[#4A4358] sm:text-base">
                  Defend architecture choices in local MediaPipe-proctored
                  Gemini Live voice audits. Our 3-strike and Double-Down trap
                  engines protect integrity and expose bluffs.
                </p>
              </div>

              <SegmentedProofBar
                segments={INTERROGATION_SEGMENTS}
                reducedMotion={shouldReduceMotion}
              />
            </div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 3 (DARK) — Standalone Live Platform Telemetry (.bg-obsidian-crown) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        id="telemetry"
        aria-labelledby="telemetry-heading"
        className="bg-obsidian-crown w-full scroll-mt-[70px] border-b border-white/[0.08] bg-[#06040A] py-20 text-white lg:py-24"
      >
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end">
            <div>
              <EyebrowKicker label="LIVE PLATFORM TELEMETRY" tone="dark" />
              <h2
                id="telemetry-heading"
                className="mt-2.5 font-editorial text-3xl font-medium leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[44px]"
              >
                Verified engineering intelligence at executive scale
              </h2>
            </div>

            <button
              type="button"
              onClick={() => void loadStats()}
              aria-label="Refresh public telemetry"
              className="inline-flex w-fit items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0F0B16] px-4 py-2 text-xs font-semibold text-white/85 transition-colors hover:border-white/[0.22] hover:bg-[#191326] hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${statsLoading ? "animate-spin" : ""}`}
                strokeWidth={2}
              />
              <span>Refresh Telemetry</span>
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-[#261E38] bg-[#0F0B16] p-5 transition-colors hover:border-white/[0.22]">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9D91B8]">
                Candidates Verified
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-[#FF5C1C] tabular-nums">
                {statsLoading ? (
                  "…"
                ) : (
                  <AnimatedCounter
                    value={stats ? stats.total_candidates : null}
                  />
                )}
              </div>
              <p className="mt-1.5 text-xs text-[#C8C0D8]">
                Live Neon DB dossiers
              </p>
            </div>

            <div className="rounded-xl border border-[#261E38] bg-[#0F0B16] p-5 transition-colors hover:border-white/[0.22]">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9D91B8]">
                Industry Benchmarks
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                {statsLoading ? (
                  "…"
                ) : (
                  <AnimatedCounter
                    value={stats ? stats.total_benchmarks : null}
                  />
                )}
              </div>
              <p className="mt-1.5 text-xs text-[#C8C0D8]">
                Market demand weights
              </p>
            </div>

            <div className="rounded-xl border border-[#261E38] bg-[#0F0B16] p-5 transition-colors hover:border-white/[0.22]">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9D91B8]">
                Commit-Backed Proofs
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-emerald-400 tabular-nums">
                {statsLoading ? (
                  "…"
                ) : (
                  <AnimatedCounter
                    value={stats ? stats.verified_skills_count : null}
                  />
                )}
              </div>
              <p className="mt-1.5 text-xs text-[#C8C0D8]">
                Verified skill nodes
              </p>
            </div>

            <div className="rounded-xl border border-[#261E38] bg-[#0F0B16] p-5 transition-colors hover:border-white/[0.22]">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9D91B8]">
                Proof Precision
              </div>
              <div className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
                <AnimatedCounter value={98.4} decimals={1} suffix="%" />
              </div>
              <p className="mt-1.5 text-xs text-[#C8C0D8]">
                Commit + trap correlation
              </p>
            </div>

            <div className="rounded-xl border border-[#261E38] bg-[#0F0B16] p-5 transition-colors hover:border-white/[0.22]">
              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9D91B8]">
                Live Voice Audits
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-[#FF5C1C] tabular-nums">
                  Adaptive
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#C8C0D8]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    stats && !statsError
                      ? "animate-pulse bg-emerald-400"
                      : "bg-amber-400"
                  }`}
                />
                <span>Recruiter-governed · 6–20 min</span>
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 4 (LIGHT) — How We're Different (3D Interactive Bento Showcase) */}
      <section
        id="why-skillproof"
        aria-labelledby="why-skillproof-heading"
        className="relative w-full scroll-mt-[70px] overflow-hidden border-b border-[#E4DCF5] bg-[linear-gradient(180deg,#FAF8FE_0%,#F4F0FC_50%,#FAF8FE_100%)] py-20 text-[#1A1423] lg:py-24"
      >
        {/* Masked Architectural Dot/Grid Texture */}
        <div
          aria-hidden="true"
          style={{
            backgroundImage:
              "radial-gradient(rgba(109,40,217,0.14) 1px, transparent 1px), linear-gradient(to right, rgba(109,40,217,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(109,40,217,0.05) 1px, transparent 1px)",
            backgroundSize: "24px 24px, 72px 72px, 72px 72px",
          }}
          className="pointer-events-none absolute inset-0 z-0 opacity-75 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_50%,#000_45%,transparent_100%)]"
        />

        {/* Slow Drifting Ambient Light Wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <motion.div
            animate={
              shouldReduceMotion
                ? undefined
                : {
                    x: [-28, 28, -28],
                    y: [-16, 18, -16],
                    scale: [1, 1.08, 1],
                  }
            }
            transition={{
              duration: 16,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="absolute left-[18%] top-[18%] h-[420px] w-[420px] rounded-full bg-[#8B5CF6]/[0.11] blur-[110px]"
          />
          <motion.div
            animate={
              shouldReduceMotion
                ? undefined
                : {
                    x: [26, -24, 26],
                    y: [14, -18, 14],
                    scale: [1.05, 0.96, 1.05],
                  }
            }
            transition={{
              duration: 20,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="absolute bottom-[10%] right-[16%] h-[380px] w-[380px] rounded-full bg-[#FF5C1C]/[0.07] blur-[110px]"
          />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E4DCF5] bg-white px-3.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6D28D9] shadow-2xs">
              <span className="h-2 w-2 shrink-0 bg-[#FF5C1C]" aria-hidden="true" />
              <span>HOW WE&apos;RE DIFFERENT</span>
            </span>
            <h2
              id="why-skillproof-heading"
              className="mt-4 font-editorial text-4xl font-medium leading-[1.12] tracking-tight text-[#1A1423] sm:text-5xl"
            >
              Built for verified proof, not keyword theater.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#4A4358]">
              See how SkillProof replaces blind resume screening and invasive
              exam trackers.
            </p>
          </div>

          <DifferentiatorBento3D />
        </div>
      </section>

      {/* SECTION 5 (DARK) — Role-Isolated Workspaces Spotlight (.bg-obsidian-crown) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        id="roles"
        aria-labelledby="roles-heading"
        className="bg-obsidian-crown w-full scroll-mt-[70px] border-b border-white/[0.08] bg-[#06040A] py-20 text-white lg:py-24"
      >
        <RolePortalSpotlight />
      </motion.section>

      {/* SECTION 6 (LIGHT) — Interactive Platform Showcase (.bg-lavender-mosaic) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="bg-lavender-mosaic w-full scroll-mt-[70px] border-b border-[#E8E2F4] bg-[#FFFFFF] py-20 text-[#1A1423] lg:py-24"
      >
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="max-w-3xl">
            <EyebrowKicker label="INTERACTIVE PLATFORM SHOWCASE" tone="light" />
            <h2
              id="how-it-works-heading"
              className="mt-3 font-editorial text-3xl font-medium leading-[1.12] tracking-tight text-[#1A1423] sm:text-4xl lg:text-[44px]"
            >
              One platform for live voice audits, 3D proof graphs, and
              curriculum alignment
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            {/* Left Interactive Accordion / Pillar Selector (Light Mode) */}
            <div
              role="tablist"
              aria-label="SkillProof platform pillars"
              className="space-y-3 lg:col-span-5"
            >
              {PILLAR_TABS.map((tab) => {
                const active = activePillar === tab.id;
                const Icon = tab.icon;
                return (
                  <div
                    key={tab.id}
                    className={`rounded-xl border transition-colors ${
                      active
                        ? "border-[#6D28D9]/40 border-l-4 border-l-[#6D28D9] bg-[#F9F7FD] shadow-xs"
                        : "border-[#E8E2F4] bg-white hover:border-[#6D28D9]/30"
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePillar(tab.id)}
                      className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? "border-[#6D28D9]/30 bg-[#6D28D9]/10 text-[#6D28D9]"
                              : "border-[#E8E2F4] bg-[#F9F7FD] text-[#6D28D9]"
                          }`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={2} />
                        </span>
                        <span className="font-display text-sm font-bold text-[#1A1423] sm:text-base">
                          {tab.tabLabel}
                        </span>
                      </div>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          active ? "bg-[#6D28D9]" : "bg-[#E8E2F4]"
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {active ? (
                        <motion.div
                          initial={
                            shouldReduceMotion
                              ? false
                              : { height: 0, opacity: 0 }
                          }
                          animate={{ height: "auto", opacity: 1 }}
                          exit={
                            shouldReduceMotion
                              ? undefined
                              : { height: 0, opacity: 0 }
                          }
                          transition={{ duration: 0.22, ease: "easeOut" }}
                          className="overflow-hidden"
                        >
                          <div className="border-t border-[#E8E2F4] px-5 pb-5 pt-4">
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
                              {tab.eyebrow}
                            </div>
                            <p className="mt-2 text-[15.5px] font-medium leading-relaxed text-[#1A1423]">
                              {tab.description}
                            </p>
                            <ul className="mt-3.5 space-y-2.5">
                              {tab.bullets.map((bullet) => (
                                <li
                                  key={bullet.label}
                                  className="flex items-start gap-2.5 text-[15px] leading-snug text-[#4A4358]"
                                >
                                  <CheckCircle2
                                    className="mt-1 h-4 w-4 shrink-0 text-[#059669]"
                                    strokeWidth={2}
                                  />
                                  <span>
                                    <strong className="font-semibold text-[#1A1423]">
                                      {bullet.label}:
                                    </strong>{" "}
                                    {bullet.detail}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div className="mt-5">
                              <Link
                                href={tab.ctaHref}
                                className="group inline-flex items-center gap-2 rounded-lg bg-[#FF5C1C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E5490B] sm:text-sm"
                              >
                                <span>{tab.ctaLabel}</span>
                                <ArrowRight
                                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                                  strokeWidth={2}
                                />
                              </Link>
                            </div>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {/* Right Elevated Dark Obsidian Studio Preview Card */}
            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedPillar.id}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <PillarMockup
                    activeTab={selectedPillar.id}
                    reducedMotion={shouldReduceMotion}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 7 (DARK) — Standalone Frequently Asked Questions (.bg-obsidian-crown) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        id="faq"
        aria-labelledby="faq-heading"
        className="bg-obsidian-crown w-full scroll-mt-[70px] border-b border-white/[0.08] bg-[#06040A] py-20 text-white lg:py-24"
      >
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left 4 Columns: Eyebrow, Editorial Headline & Subcopy */}
            <div className="lg:col-span-4">
              <EyebrowKicker label="PROTOCOL SPECIFICATION" tone="dark" />
              <h2
                id="faq-heading"
                className="mt-3 font-editorial text-4xl font-medium leading-[1.12] tracking-tight text-white sm:text-5xl"
              >
                Frequently asked questions
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-[#D4CBE8] sm:text-base">
                Guarantees behind zero-upload AI proctoring, multi-tenant Hiring
                Drives, commit proofs, and isolated demo sandboxes.
              </p>
              <div className="mt-6 inline-flex items-center rounded-md border border-white/[0.12] bg-[#0F0B16] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#C4B5FD]">
                {PROTOCOL_FAQS.length} CORE GUARANTEES
              </div>
            </div>

            {/* Right 8 Columns: Obsidian Accordion */}
            <div className="lg:col-span-8">
              <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-[#261E38] bg-[#0F0B16] shadow-xs">
                {PROTOCOL_FAQS.map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpenFaqId((prev) =>
                            prev === item.id ? "" : item.id
                          )
                        }
                        className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#A78BFA]"
                      >
                        <span className="font-display text-base font-semibold text-white sm:text-[17px]">
                          {item.question}
                        </span>
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-transform duration-200 ${
                            isOpen
                              ? "rotate-180 border-[#A78BFA]/40 bg-[#6D28D9]/25 text-[#DDD6FE]"
                              : "border-white/[0.12] bg-[#06040A] text-[#C8C0D8]"
                          }`}
                        >
                          <ChevronDown className="h-4 w-4" strokeWidth={2} />
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen ? (
                          <motion.div
                            initial={
                              shouldReduceMotion
                                ? false
                                : { height: 0, opacity: 0 }
                            }
                            animate={{ height: "auto", opacity: 1 }}
                            exit={
                              shouldReduceMotion
                                ? undefined
                                : { height: 0, opacity: 0 }
                            }
                            transition={{ duration: 0.2, ease: "easeOut" }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-white/[0.08] bg-[#06040A]/70 px-6 py-5 text-[15.5px] leading-relaxed text-[#D4CBE8]">
                              {item.answer}
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 8 (LIGHT) — Ready to Verify Real Talent (.bg-lavender-mosaic) */}
      <motion.section
        {...(shouldReduceMotion ? {} : SCROLL_REVEAL_PROPS)}
        aria-labelledby="cta-heading"
        className="bg-lavender-mosaic w-full border-b border-[#E8E2F4] bg-[#FFFFFF] py-20 text-[#1A1423] lg:py-24"
      >
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <EyebrowKicker label="READY TO VERIFY REAL TALENT" tone="light" />
              <h2
                id="cta-heading"
                className="mt-3 font-editorial text-4xl font-medium leading-[1.1] tracking-tight text-[#1A1423] sm:text-5xl"
              >
                One source of truth for verified engineering skills.
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-[#4A4358] sm:text-base">
                Provision a role-isolated workspace in seconds, or launch our
                1-click seeded demo sandbox immediately.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              <Link
                href="/signup"
                className="group inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF5C1C] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] sm:text-base"
              >
                <span>Start Free Verification</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-[#E4DCF5] bg-[#F9F7FD] px-6 py-3 text-sm font-semibold text-[#1A1423] transition-colors hover:border-[#6D28D9]/40 hover:bg-white sm:text-base"
              >
                <span>Log In / Demo</span>
              </Link>
            </div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 9 (DARK) — Enterprise Footer (.bg-obsidian-crown) */}
      <footer className="bg-obsidian-crown w-full bg-[#06040A] pb-12 pt-14 text-white">
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
          <div>
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#6D28D9] to-[#FF5C1C] text-white shadow-xs">
                    <ShieldCheck className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="font-display text-lg font-extrabold text-white">
                    SkillProof AI
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#9D91B8]">
                  Skills intelligence combining GitHub commit verification, 3D
                  skill graphs, and zero-upload AI-proctored voice audits.
                </p>
              </div>

              <div className="space-y-3">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9D91B8]">
                  Platform
                </div>
                <ul className="space-y-2 text-sm font-medium text-[#C8C0D8]">
                  <li>
                    <a href="#platform" className="hover:text-white">
                      Overview &amp; Proof Layer
                    </a>
                  </li>
                  <li>
                    <a href="#how-it-works" className="hover:text-white">
                      Interactive Solutions
                    </a>
                  </li>
                  <li>
                    <a href="#faq" className="hover:text-white">
                      Protocol FAQ
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9D91B8]">
                  Role Portals
                </div>
                <ul className="space-y-2 text-sm font-medium text-[#C8C0D8]">
                  <li>
                    <Link
                      href="/signup?role=student"
                      className="hover:text-white"
                    >
                      Student Proof Portfolio
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/signup?role=recruiter"
                      className="hover:text-white"
                    >
                      Recruiter Truth Filter
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/signup?role=university"
                      className="hover:text-white"
                    >
                      University Curriculum Lab
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9D91B8]">
                  Security &amp; Access
                </div>
                <ul className="space-y-2 text-sm font-medium text-[#C8C0D8]">
                  <li>
                    <Link href="/login" className="hover:text-white">
                      Sign In / Quick Demo
                    </Link>
                  </li>
                  <li>
                    <Link href="/signup" className="hover:text-white">
                      Provision Account
                    </Link>
                  </li>
                  <li className="font-mono text-[11px] text-[#9D91B8]">
                    HS256 JWT · Role-Isolated RBAC
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-col gap-2 border-t border-white/[0.08] pt-6 font-mono text-[11px] text-[#9D91B8] sm:flex-row sm:items-center sm:justify-between">
              <span>
                © 2026 SKILLPROOF AI · ENTERPRISE SKILLS INTELLIGENCE
              </span>
              <span>
                PROTOCOL: RESUME → GITHUB COMMIT PROOF → LIVE AI VOICE AUDIT
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUp,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lock,
  SearchCheck,
  UserCheck,
} from "lucide-react";
import type { UserRole } from "@/types/skillproof";

interface BenchmarkDataset {
  subheading: string;
  hero: {
    label: string;
    stat: string;
    pct: number;
    gradient: string;
    statColor: string;
  };
  mid: {
    label: string;
    stat: string;
    pct: number;
  };
  baseline: {
    label: string;
    stat: string;
    pct: number;
  };
  footnote: string;
}

interface BenchmarkCategory {
  id: string;
  label: string;
  byScope: [BenchmarkDataset, BenchmarkDataset];
}

interface RoleSpotlightSlide {
  role: UserRole;
  tabNumber: string;
  title: string;
  image: string;
  imageAlt: string;
  rbacBadge: string;
  editorialHeadline: string;
  introCopy: string;
  ctaLabel: string;
  benchmarkHeading: string;
  scopes: [string, string];
  categories: [BenchmarkCategory, BenchmarkCategory, BenchmarkCategory];
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const HERO_PURPLE_ORANGE = "linear-gradient(90deg, #8B5CF6 0%, #FF5C1C 100%)";
const HERO_EMERALD_PURPLE = "linear-gradient(90deg, #34D399 0%, #8B5CF6 100%)";

const SPOTLIGHT_SLIDES: RoleSpotlightSlide[] = [
  {
    role: "student",
    tabNumber: "01",
    title: "Students",
    image: "/images/role-student.jpg",
    imageAlt: "Developer coding on a laptop at a clean modern desk",
    rbacBadge: "OWNER-SCOPED RBAC",
    editorialHeadline: "Turn static resumes into commit-backed proof.",
    introCopy:
      "Upload your resume and GitHub once, test your camera in an unscored Practice Warm-Up, and apply to Hiring Drives via Invite Codes to earn 3D proof badges.",
    ctaLabel: "Start as Student",
    benchmarkHeading: "Verified Student portfolios compared to static resumes.",
    scopes: ["Commit + Voice Verified", "Commit Only"],
    categories: [
      {
        id: "shortlist-speed",
        label: "Shortlist Speed",
        byScope: [
          {
            subheading: "Faster verified engineering shortlisting",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "4.8x",
              pct: 96,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Automated Coding Test / GitHub Link Only",
              stat: "1.9x",
              pct: 40,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 20,
            },
            footnote:
              "Measured across simulated early-career dossiers pairing GitHub PR manifests, unscored Practice Warm-Up readiness, and Double-Down voice transcripts for Invite-Code Hiring Drives.",
          },
          {
            subheading: "Faster recruiter trust with commit provenance alone",
            hero: {
              label: "SkillProof GitHub Commit & Manifest Graph",
              stat: "3.4x",
              pct: 82,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Pinned GitHub Profile Link Without Diff Proof",
              stat: "1.6x",
              pct: 38,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 22,
            },
            footnote:
              "Commit-only dossiers verify authorship from repositories before adding live voice interrogation for remaining claims.",
          },
        ],
      },
      {
        id: "proof-depth",
        label: "Proof Depth",
        byScope: [
          {
            subheading: "Claimed stack coverage backed by inspectable evidence",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "94%",
              pct: 94,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Automated Coding Test / GitHub Link Only",
              stat: "54%",
              pct: 54,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "18%",
              pct: 18,
            },
            footnote:
              "Percentage of claimed project technologies traced to concrete code diffs, dependency manifests, or live technical defense.",
          },
          {
            subheading: "Repository-backed technical claims prior to live call",
            hero: {
              label: "SkillProof GitHub Commit & Manifest Graph",
              stat: "78%",
              pct: 78,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Self-Reported Portfolio Badges",
              stat: "36%",
              pct: 36,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "18%",
              pct: 18,
            },
            footnote:
              "Unverified resume skills surface in the 3D Skill Graph as amber claims ready for unscored Practice Warm-Up and verified 3D proof badge defense.",
          },
        ],
      },
      {
        id: "bluff-resilience",
        label: "Bluff Resilience",
        byScope: [
          {
            subheading: "Honest engineering signal vs AI-generated resume fluff",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "5.2x",
              pct: 98,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#C4B5FD",
            },
            mid: {
              label: "Take-Home Coding Challenge Alone",
              stat: "2.1x",
              pct: 42,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 19,
            },
            footnote:
              "False-premise traps distinguish genuine builders who push back honestly from rehearsed keyword bluffers.",
          },
          {
            subheading: "Authorship verification via commit history & diff inspection",
            hero: {
              label: "SkillProof GitHub Commit & Manifest Graph",
              stat: "3.9x",
              pct: 84,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Static Repository Star / Fork Metrics",
              stat: "1.5x",
              pct: 34,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 20,
            },
            footnote:
              "Commit-level provenance filters out forked boilerplate and unauthored tutorial clones before interviews begin.",
          },
        ],
      },
    ],
    icon: UserCheck,
  },
  {
    role: "recruiter",
    tabNumber: "02",
    title: "Recruiters",
    image: "/images/role-recruiter.jpg",
    imageAlt:
      "Engineering hiring team reviewing analytics and code on dual screens",
    rbacBadge: "AUDIT-ONLY RBAC",
    editorialHeadline: "Hire verified builders, not keyword matchers.",
    introCopy:
      "Run company-isolated Hiring Drives with shareable invite codes and per-drive audit policies. Review Integrity Scores, violation timelines, 3-strike alerts, and Double-Down trap reveals.",
    ctaLabel: "Start as Recruiter",
    benchmarkHeading: "SkillProof Hiring Drives compared to traditional hiring workflows.",
    scopes: ["Multi-Tenant Drives", "AI & ML Roles"],
    categories: [
      {
        id: "signal-accuracy",
        label: "Signal Accuracy",
        byScope: [
          {
            subheading: "Higher verified signal per engineering interview hour",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "96%",
              pct: 96,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Automated Coding Test / GitHub Link Only",
              stat: "62%",
              pct: 62,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "29%",
              pct: 29,
            },
            footnote:
              "Evaluated on company-isolated Hiring Drives combining per-drive audit policies, Integrity Scores, violation timelines, and commit proof.",
          },
          {
            subheading: "Verified PyTorch, RAG, and production ML architecture proof",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "94%",
              pct: 94,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Multiple-Choice ML Screening Quiz",
              stat: "49%",
              pct: 49,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "24%",
              pct: 24,
            },
            footnote:
              "Adversarial false-premise probes expose fabricated training pipelines, fake flags, and buzzword-only AI resumes.",
          },
        ],
      },
      {
        id: "time-to-shortlist",
        label: "Time-to-Shortlist",
        byScope: [
          {
            subheading: "Faster verified engineering shortlisting",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "4.6x",
              pct: 95,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Manual GitHub Review + Phone Screen",
              stat: "1.8x",
              pct: 38,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 21,
            },
            footnote:
              "Pre-scored Integrity Scores, automatic 3-strike termination alerts, and audit coverage badges eliminate redundant first-round screens.",
          },
          {
            subheading: "Faster high-signal triage for specialized ML pipelines",
            hero: {
              label: "SkillProof Commit Graph + Live Voice Audit",
              stat: "5.1x",
              pct: 97,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Manual Notebook & Paper Screening",
              stat: "1.7x",
              pct: 34,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "1.0x",
              pct: 19,
            },
            footnote:
              "Auto-scaled interrogation scopes target unverified ML claims directly from each candidate's dossier.",
          },
        ],
      },
      {
        id: "trap-detection",
        label: "Trap Detection",
        byScope: [
          {
            subheading: "Detection rate on fabricated technical claims",
            hero: {
              label: "SkillProof Double-Down Trap Engine",
              stat: "93%",
              pct: 93,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#C4B5FD",
            },
            mid: {
              label: "Standard Behavioral + LeetCode Screen",
              stat: "38%",
              pct: 38,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "12%",
              pct: 12,
            },
            footnote:
              "Symmetric two-attempt Double-Down probes flag candidates who hallucinate non-existent APIs or metrics.",
          },
          {
            subheading: "Exposure of hallucinated LLM & evaluation claims",
            hero: {
              label: "SkillProof Double-Down Trap Engine",
              stat: "95%",
              pct: 95,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Unstructured Recruiter Intro Screen",
              stat: "31%",
              pct: 31,
            },
            baseline: {
              label: "Traditional PDF Resume + ATS Keywords (baseline)",
              stat: "10%",
              pct: 10,
            },
            footnote:
              "Every Double-Down trap reveal, Integrity Score, and timestamped malpractice timeline is preserved inside the company-isolated Hiring Drive dossier.",
          },
        ],
      },
    ],
    icon: SearchCheck,
  },
  {
    role: "university",
    tabNumber: "03",
    title: "Universities",
    image: "/images/role-university.jpg",
    imageAlt: "Students seated in a modern university lecture hall",
    rbacBadge: "ZERO-PII AGGREGATE RBAC",
    editorialHeadline: "Align department syllabi with live hiring demand.",
    introCopy:
      "Ingest course PDFs and live job postings to spot cohort readiness gaps with zero student PII—or preview everything safely in our isolated Demo Sandbox.",
    ctaLabel: "Start as University",
    benchmarkHeading:
      "SkillProof University telemetry compared to annual placement reports.",
    scopes: ["CS & AI Cohorts", "All Engineering"],
    categories: [
      {
        id: "gap-discovery",
        label: "Gap Discovery",
        byScope: [
          {
            subheading: "Faster detection of emerging skill deficits in syllabi",
            hero: {
              label: "SkillProof Syllabus + Live Market Benchmark Matrix",
              stat: "6.0x",
              pct: 96,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Manual Employer Advisory Board Survey",
              stat: "2.1x",
              pct: 35,
            },
            baseline: {
              label: "Annual Graduation Placement Report (baseline)",
              stat: "1.0x",
              pct: 17,
            },
            footnote:
              "Replaces delayed post-graduation surveys with real-time syllabus-vs-job-posting delta intelligence.",
          },
          {
            subheading: "Cross-department curriculum drift detection speed",
            hero: {
              label: "SkillProof Syllabus + Live Market Benchmark Matrix",
              stat: "4.9x",
              pct: 91,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Periodic Accreditation Review",
              stat: "1.8x",
              pct: 34,
            },
            baseline: {
              label: "Annual Graduation Placement Report (baseline)",
              stat: "1.0x",
              pct: 19,
            },
            footnote:
              "Canonicalizes curriculum skills against active industry role benchmarks with full department privacy.",
          },
        ],
      },
      {
        id: "industry-alignment",
        label: "Industry Alignment",
        byScope: [
          {
            subheading: "Syllabus coverage mapped to verified employer demand",
            hero: {
              label: "SkillProof Syllabus + Live Market Benchmark Matrix",
              stat: "89%",
              pct: 89,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Course Catalog Keyword Audit",
              stat: "53%",
              pct: 53,
            },
            baseline: {
              label: "Static Multi-Year Textbook Curriculum (baseline)",
              stat: "31%",
              pct: 31,
            },
            footnote:
              "Highlights critical gaps such as LLM Evaluation & Guardrails alongside outdated topics ready for retirement.",
          },
          {
            subheading: "Department readiness alignment across core systems & cloud",
            hero: {
              label: "SkillProof Syllabus + Live Market Benchmark Matrix",
              stat: "86%",
              pct: 86,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#C4B5FD",
            },
            mid: {
              label: "Course Catalog Keyword Audit",
              stat: "51%",
              pct: 51,
            },
            baseline: {
              label: "Static Multi-Year Textbook Curriculum (baseline)",
              stat: "29%",
              pct: 29,
            },
            footnote:
              "Generates ready-to-review curriculum modernization proposals grounded in aggregate cohort readiness.",
          },
        ],
      },
      {
        id: "readiness-lift",
        label: "Readiness Lift",
        byScope: [
          {
            subheading: "Cohort verified lab readiness after targeted gap remediation",
            hero: {
              label: "SkillProof Gap-Guided Lab Modernization",
              stat: "3.6x",
              pct: 92,
              gradient: HERO_PURPLE_ORANGE,
              statColor: "#FF7139",
            },
            mid: {
              label: "Optional Student Bootcamp Workshops",
              stat: "1.7x",
              pct: 44,
            },
            baseline: {
              label: "Unmodified Lecture-Only Track (baseline)",
              stat: "1.0x",
              pct: 25,
            },
            footnote:
              "Tracked purely through aggregate verified cohort skill scores—zero student identities exposed—and safely previewable in the isolated Demo Sandbox.",
          },
          {
            subheading: "Verified engineering readiness across graduating cohorts",
            hero: {
              label: "SkillProof Gap-Guided Lab Modernization",
              stat: "3.2x",
              pct: 87,
              gradient: HERO_EMERALD_PURPLE,
              statColor: "#34D399",
            },
            mid: {
              label: "Capstone Project Checklist Only",
              stat: "1.6x",
              pct: 43,
            },
            baseline: {
              label: "Unmodified Lecture-Only Track (baseline)",
              stat: "1.0x",
              pct: 27,
            },
            footnote:
              "Equips deans and curriculum chairs with exportable Markdown modernization roadmaps.",
          },
        ],
      },
    ],
    icon: GraduationCap,
  },
];

const SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 48 : -48,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -48 : 48,
    opacity: 0,
  }),
};

export function RolePortalSpotlight() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [[activeIndex, direction], setSlideState] = React.useState<
    [number, number]
  >([0, 1]);
  const [isHovered, setIsHovered] = React.useState(false);
  const [isFocused, setIsFocused] = React.useState(false);
  const [manualPaused, setManualPaused] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [scopeIdx, setScopeIdx] = React.useState<0 | 1>(0);
  const [categoryIdx, setCategoryIdx] = React.useState<0 | 1 | 2>(0);

  const totalSlides = SPOTLIGHT_SLIDES.length;
  const activeSlide = SPOTLIGHT_SLIDES[activeIndex] ?? SPOTLIGHT_SLIDES[0];

  const selectSlide = React.useCallback(
    (nextIdx: number, manualInteraction = true) => {
      const normalized = ((nextIdx % totalSlides) + totalSlides) % totalSlides;
      setSlideState(([prevIdx]) => {
        if (normalized === prevIdx) return [prevIdx, 1];
        const dir = normalized > prevIdx ? 1 : -1;
        return [normalized, dir];
      });
      setIsExpanded(false);
      setScopeIdx(0);
      setCategoryIdx(0);
      if (manualInteraction) {
        setManualPaused(true);
      }
    },
    [totalSlides]
  );

  const stepSlide = React.useCallback(
    (delta: number, manualInteraction = true) => {
      setSlideState(([prevIdx]) => {
        const nextIdx =
          (((prevIdx + delta) % totalSlides) + totalSlides) % totalSlides;
        return [nextIdx, delta >= 0 ? 1 : -1];
      });
      setIsExpanded(false);
      setScopeIdx(0);
      setCategoryIdx(0);
      if (manualInteraction) {
        setManualPaused(true);
      }
    },
    [totalSlides]
  );

  React.useEffect(() => {
    if (
      shouldReduceMotion ||
      isHovered ||
      isFocused ||
      manualPaused ||
      isExpanded
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      stepSlide(1, false);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [
    shouldReduceMotion,
    isHovered,
    isFocused,
    manualPaused,
    isExpanded,
    stepSlide,
  ]);

  const ActiveIcon = activeSlide.icon;
  const activeCategory =
    activeSlide.categories[categoryIdx] ?? activeSlide.categories[0];
  const activeDataset =
    activeCategory.byScope[scopeIdx] ?? activeCategory.byScope[0];

  return (
    <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-10 xl:px-12">
      {/* Section Header & Role Switcher Bar */}
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div>
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#C4B5FD]">
            <span className="h-2 w-2 shrink-0 bg-[#FF5C1C]" aria-hidden="true" />
            <span>ROLE-ISOLATED WORKSPACES</span>
          </span>
          <h2
            id="roles-heading"
            className="mt-3 font-editorial text-4xl font-medium leading-[1.12] tracking-tight text-white sm:text-5xl"
          >
            Look Beyond the Resume
          </h2>
          <p className="mt-2.5 max-w-xl text-[15.5px] leading-relaxed text-[#C8C0D8] sm:text-base">
            Strict HS256 JWT portal isolation for Students, Recruiters, and
            Universities—turning claims into verifiable proof.
          </p>
        </div>

        {/* Interactive Role Tab Switcher + Prev/Next Arrows */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Role portal spotlight"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.12] bg-[#0F0B16] p-1 shadow-xs"
          >
            {SPOTLIGHT_SLIDES.map((slide, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={slide.role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectSlide(idx, true)}
                  className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? "text-white"
                      : "text-[#C8C0D8] hover:text-white"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId={
                        shouldReduceMotion ? undefined : "role-spotlight-tab"
                      }
                      transition={{
                        type: "spring",
                        stiffness: 440,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-lg bg-[#6D28D9] shadow-xs"
                    />
                  ) : null}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span className="font-mono text-[10px] opacity-80">
                      {slide.tabNumber}
                    </span>
                    <span>{slide.title}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepSlide(-1, true)}
              aria-label="Previous role spotlight"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.14] bg-[#0F0B16] text-white shadow-xs transition-colors hover:border-white/[0.24] hover:bg-[#191326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A78BFA]"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => stepSlide(1, true)}
              aria-label="Next role spotlight"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.14] bg-[#0F0B16] text-white shadow-xs transition-colors hover:border-white/[0.24] hover:bg-[#191326] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A78BFA]"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>

      {/* Default View: Clean Cinematic Photo Stage + Minimal Bottom-Left Executive Intro */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocusCapture={() => setIsFocused(true)}
        onBlurCapture={() => setIsFocused(false)}
        className="relative mt-8 overflow-hidden rounded-2xl border border-white/[0.10] bg-[#06040A] shadow-xl"
      >
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={activeSlide.role}
            custom={direction}
            variants={shouldReduceMotion ? undefined : SLIDE_VARIANTS}
            initial={shouldReduceMotion ? false : "enter"}
            animate="center"
            exit={shouldReduceMotion ? undefined : "exit"}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex min-h-[520px] w-full flex-col justify-between overflow-hidden lg:min-h-[580px]"
          >
            {/* Full-Bleed Photography Backdrop + Directional Bottom-Left Scrim */}
            <div className="absolute inset-0">
              <Image
                src={activeSlide.image}
                alt={activeSlide.imageAlt}
                fill
                priority={activeIndex === 0}
                sizes="(max-width: 1720px) 100vw, 1720px"
                className="object-cover object-center"
              />
              <div
                aria-hidden="true"
                style={{
                  background:
                    "linear-gradient(15deg, rgba(6,4,10,0.94) 0%, rgba(6,4,10,0.72) 38%, rgba(6,4,10,0.22) 68%, rgba(6,4,10,0.08) 100%)",
                }}
                className="pointer-events-none absolute inset-0"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#06040A]/65 to-transparent"
              />
            </div>

            {/* Minimal Top-Corner Badges */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 pt-5 sm:px-8 sm:pt-7">
              <span className="inline-flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0F0B16]/75 px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-white backdrop-blur-md">
                <ActiveIcon
                  className="h-3.5 w-3.5 text-[#FF7139]"
                  strokeWidth={2}
                />
                <span>
                  {activeSlide.tabNumber} · {activeSlide.title} PORTAL
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.14] bg-[#0F0B16]/75 px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE] backdrop-blur-md">
                <Lock className="h-3 w-3 text-[#FF7139]" strokeWidth={2} />
                <span>{activeSlide.rbacBadge}</span>
              </span>
            </div>

            {/* Bottom-Left Executive Intro + Action Row + Slide Progress Dots */}
            <div className="relative z-10 flex flex-col justify-between gap-6 px-5 pb-6 pt-28 sm:px-8 sm:pb-8 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <h3 className="font-editorial text-3xl font-medium leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[42px]">
                  {activeSlide.editorialHeadline}
                </h3>
                <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-[#E2DCF0] sm:text-[17px]">
                  {activeSlide.introCopy}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setIsExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/12 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A78BFA]"
                  >
                    <BarChart3 className="h-4 w-4 text-[#C4B5FD]" strokeWidth={2} />
                    <span>View Proof Benchmarks</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                      strokeWidth={2}
                    />
                  </button>

                  <Link
                    href={`/signup?role=${activeSlide.role}`}
                    className="group inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#FF5C1C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B]"
                  >
                    <span>{activeSlide.ctaLabel}</span>
                    <ArrowRight
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      strokeWidth={2}
                    />
                  </Link>

                  <Link
                    href="/login"
                    className="inline-flex items-center whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-semibold text-[#DDD6FE] transition-colors hover:text-white"
                  >
                    Demo Login →
                  </Link>
                </div>
              </div>

              {/* Slide Progress Indicator Dots */}
              <div
                className="flex shrink-0 items-center gap-2 lg:pb-1"
                role="group"
                aria-label="Slide progress indicators"
              >
                {SPOTLIGHT_SLIDES.map((slide, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={slide.role}
                      type="button"
                      onClick={() => selectSlide(idx, true)}
                      aria-label={`Jump to ${slide.title} slide`}
                      aria-current={isCurrent ? "true" : undefined}
                      className={`h-2 rounded-full transition-all ${
                        isCurrent
                          ? "w-7 bg-[#FF5C1C]"
                          : "w-2 bg-white/35 hover:bg-white/65"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Expanded View: Apple MacBook Pro Benchmark-Style "What Matters" Tray */}
      <AnimatePresence initial={false}>
        {isExpanded ? (
          <motion.section
            key={`benchmark-tray-${activeSlide.role}`}
            aria-label={`${activeSlide.title} proof benchmarks`}
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, height: 0, y: -8 }
            }
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, height: 0, y: -8 }
            }
            transition={{
              duration: shouldReduceMotion ? 0 : 0.28,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mt-4 overflow-hidden rounded-2xl border border-white/[0.10] bg-[#09070F]"
          >
            <div className="p-6 sm:p-8 lg:p-10">
              {/* Heading + Apple-Style Rounded-Full Scope Pill Switcher */}
              <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div className="max-w-2xl">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C4B5FD]">
                    WHAT MATTERS · PROOF BENCHMARKS
                  </span>
                  <h4 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    {activeSlide.benchmarkHeading}
                  </h4>
                </div>

                <div
                  role="tablist"
                  aria-label="Benchmark comparison scope"
                  className="inline-flex w-fit items-center rounded-full border border-white/[0.08] bg-[#161222] p-1"
                >
                  {activeSlide.scopes.map((scopeLabel, idx) => {
                    const sIdx = idx as 0 | 1;
                    const active = scopeIdx === sIdx;
                    return (
                      <button
                        key={scopeLabel}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setScopeIdx(sIdx)}
                        className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                          active
                            ? "bg-white text-[#1A1423] shadow-xs"
                            : "text-[#9D91B8] hover:text-white"
                        }`}
                      >
                        {scopeLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Horizontal Underline Category Tabs */}
              <div
                role="tablist"
                aria-label="Benchmark metric categories"
                className="mt-7 flex flex-wrap items-center gap-6 border-b border-white/[0.10]"
              >
                {activeSlide.categories.map((cat, idx) => {
                  const cIdx = idx as 0 | 1 | 2;
                  const active = categoryIdx === cIdx;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategoryIdx(cIdx)}
                      className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition-colors ${
                        active
                          ? "border-white text-white"
                          : "border-transparent text-[#8A829C] hover:text-white"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Ultra-Minimal Benchmark Bar Rows */}
              <div className="mt-7">
                <p className="text-[15.5px] font-medium text-[#D4CBE8]">
                  {activeDataset.subheading}
                </p>

                <div className="mt-6 space-y-6">
                  {/* Row 1: Hero — SkillProof Full Verification */}
                  <div className="flex items-center justify-between gap-6">
                    <div className="min-w-0 flex-1">
                      <div className="h-[6px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div
                          key={`${activeSlide.role}-${scopeIdx}-${categoryIdx}-hero`}
                          initial={{
                            width: shouldReduceMotion
                              ? `${activeDataset.hero.pct}%`
                              : "0%",
                          }}
                          animate={{ width: `${activeDataset.hero.pct}%` }}
                          transition={{
                            duration: shouldReduceMotion ? 0 : 0.7,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          style={{ background: activeDataset.hero.gradient }}
                          className="h-full rounded-full"
                        />
                      </div>
                      <div className="mt-2.5 text-[15px] font-semibold text-white">
                        {activeDataset.hero.label}
                      </div>
                    </div>
                    <div
                      style={{ color: activeDataset.hero.statColor }}
                      className="shrink-0 font-display text-2xl font-bold tabular-nums sm:text-3xl"
                    >
                      {activeDataset.hero.stat}
                    </div>
                  </div>

                  {/* Row 2: Mid — Partial Verification */}
                  <div className="flex items-center justify-between gap-6">
                    <div className="min-w-0 flex-1">
                      <div className="h-[6px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div
                          key={`${activeSlide.role}-${scopeIdx}-${categoryIdx}-mid`}
                          initial={{
                            width: shouldReduceMotion
                              ? `${activeDataset.mid.pct}%`
                              : "0%",
                          }}
                          animate={{ width: `${activeDataset.mid.pct}%` }}
                          transition={{
                            duration: shouldReduceMotion ? 0 : 0.65,
                            delay: shouldReduceMotion ? 0 : 0.08,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="h-full rounded-full bg-[#8E86A3]"
                        />
                      </div>
                      <div className="mt-2.5 text-sm font-medium text-[#C8C0D8] sm:text-[15px]">
                        {activeDataset.mid.label}
                      </div>
                    </div>
                    <div className="shrink-0 font-display text-xl font-semibold text-white/80 tabular-nums sm:text-2xl">
                      {activeDataset.mid.stat}
                    </div>
                  </div>

                  {/* Row 3: Baseline */}
                  <div className="flex items-center justify-between gap-6">
                    <div className="min-w-0 flex-1">
                      <div className="h-[6px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div
                          key={`${activeSlide.role}-${scopeIdx}-${categoryIdx}-base`}
                          initial={{
                            width: shouldReduceMotion
                              ? `${activeDataset.baseline.pct}%`
                              : "0%",
                          }}
                          animate={{ width: `${activeDataset.baseline.pct}%` }}
                          transition={{
                            duration: shouldReduceMotion ? 0 : 0.6,
                            delay: shouldReduceMotion ? 0 : 0.14,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="h-full rounded-full bg-[#3E374F]"
                        />
                      </div>
                      <div className="mt-2.5 text-sm font-medium text-[#8A829C] sm:text-[15px]">
                        {activeDataset.baseline.label}
                      </div>
                    </div>
                    <div className="shrink-0 font-display text-lg font-medium text-[#8A829C] tabular-nums sm:text-xl">
                      {activeDataset.baseline.stat}
                    </div>
                  </div>
                </div>

                {/* Footnote + Hide Benchmarks Button */}
                <div className="mt-7 flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-5 sm:flex-row sm:items-center">
                  <p className="font-mono text-xs leading-relaxed text-[#9D91B8]">
                    {activeDataset.footnote}
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsExpanded(false)}
                    className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] sm:self-auto"
                  >
                    <span>Hide Benchmarks</span>
                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

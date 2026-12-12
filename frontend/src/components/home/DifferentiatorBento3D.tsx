"use client";

import * as React from "react";
import {
  animate,
  motion,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
  type MotionValue,
} from "framer-motion";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { FennecLogo } from "@/components/brand/FennecLogo";

interface OrbitalFeature {
  num: string;
  eyebrow: string;
  title: string;
  accentColor: string;
  glowRgba: string;
  legacyText: string;
  skillproofText: string;
  visualType: "proctor" | "strikes" | "graph" | "voice" | "drives";
}

const ORBITAL_FEATURES: OrbitalFeature[] = [
  {
    num: "01",
    eyebrow: "On-Device Vision",
    title: "On-Device AI Proctoring",
    accentColor: "#10B981",
    glowRgba: "rgba(16, 185, 129, 0.14)",
    legacyText: "Cloud video recording",
    skillproofText: "Local MediaPipe vision in-browser",
    visualType: "proctor",
  },
  {
    num: "02",
    eyebrow: "Enforcement Engine",
    title: "3-Strike Auto-Termination",
    accentColor: "#FF5C1C",
    glowRgba: "rgba(255, 92, 28, 0.14)",
    legacyText: "Passive post-exam logs",
    skillproofText: "Live warnings & auto-termination",
    visualType: "strikes",
  },
  {
    num: "03",
    eyebrow: "Commit Intelligence",
    title: "3D Commit Proof Graph",
    accentColor: "#8B5CF6",
    glowRgba: "rgba(139, 92, 246, 0.16)",
    legacyText: "Self-reported PDF claims",
    skillproofText: "Live GitHub commit-diff graph",
    visualType: "graph",
  },
  {
    num: "04",
    eyebrow: "Voice Probing",
    title: "Double-Down Voice Traps",
    accentColor: "#F59E0B",
    glowRgba: "rgba(245, 158, 11, 0.14)",
    legacyText: "Static AI-solvable prompts",
    skillproofText: "Live Gemini false-premise probing",
    visualType: "voice",
  },
  {
    num: "05",
    eyebrow: "Multi-Tenant Isolation",
    title: "Multi-Tenant Hiring Drives",
    accentColor: "#34D399",
    glowRgba: "rgba(52, 211, 153, 0.14)",
    legacyText: "Shared leaky spreadsheets",
    skillproofText: "Scoped invite codes & policies",
    visualType: "drives",
  },
];

const ANGLE_STEP = 360 / ORBITAL_FEATURES.length;

function MicroVisualStage({
  type,
  reducedMotion,
}: {
  type: OrbitalFeature["visualType"];
  reducedMotion: boolean;
}) {
  if (type === "proctor") {
    return (
      <div className="my-4 flex flex-1 flex-col justify-center border-y border-white/[0.07] py-4">
        <div className="flex items-center gap-4">
          {/* Concentric Emerald Radar Rings */}
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/[0.05]">
            <span className="absolute inset-2.5 rounded-full border border-emerald-400/20" />
            <span className="absolute inset-5 rounded-full border border-emerald-400/15" />
            {!reducedMotion ? (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 3.6, repeat: Infinity, ease: "linear" }}
                style={{
                  background:
                    "conic-gradient(from 0deg, rgba(16,185,129,0.52) 0deg, rgba(16,185,129,0) 72deg)",
                }}
                className="absolute inset-0 rounded-full"
              />
            ) : null}
            <span className="relative h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#10B981]" />
          </div>

          {/* Clean Borderless Telemetry Readout */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="font-mono text-xs font-medium text-emerald-300">
              0 MB Video Uploaded · Local WASM
            </div>
            <div className="font-mono text-[11px] text-white/50">
              Chrome · Edge · Safari
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (type === "strikes") {
    const stages = [
      { label: "01 Warn", dotClass: "bg-amber-400 shadow-[0_0_10px_#F59E0B]" },
      { label: "02 Final", dotClass: "bg-[#FF5C1C] shadow-[0_0_10px_#FF5C1C]" },
      { label: "03 Locked", dotClass: "bg-rose-500 shadow-[0_0_12px_#F43F5E]" },
    ];
    return (
      <div className="my-4 flex flex-1 flex-col justify-center border-y border-white/[0.07] py-4">
        {/* Linear-Style Horizontal 3-Stage Strike Meter */}
        <div className="relative flex items-center justify-between px-2">
          <div
            aria-hidden="true"
            className="absolute inset-x-5 top-2.5 h-px bg-gradient-to-r from-amber-400/50 via-[#FF5C1C]/60 to-rose-500/70"
          />
          {stages.map((stage, idx) => (
            <div
              key={stage.label}
              className="relative z-10 flex flex-col items-center gap-2"
            >
              <motion.span
                animate={
                  reducedMotion
                    ? undefined
                    : {
                        scale: [1, 1.25, 1],
                        opacity: [0.7, 1, 0.7],
                      }
                }
                transition={{
                  duration: 2.6,
                  delay: idx * 0.45,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                className={`h-5 w-5 rounded-full border-2 border-[#0B0714] ${stage.dotClass}`}
              />
              <span className="font-mono text-[11px] font-medium text-white/75">
                {stage.label}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-4 text-center font-mono text-[11px] text-white/50">
          2/2 Device Cutoff · Instant Recruiter Alert
        </div>
      </div>
    );
  }

  if (type === "graph") {
    return (
      <div className="my-4 flex flex-1 flex-col justify-center border-y border-white/[0.07] py-3">
        <div className="relative flex h-[92px] items-center justify-center">
          <svg viewBox="0 0 240 86" className="h-full w-full" aria-hidden="true">
            <motion.line
              x1="42"
              y1="46"
              x2="118"
              y2="20"
              stroke="#8B5CF6"
              strokeWidth="1.75"
              strokeDasharray="4 3"
              animate={reducedMotion ? undefined : { opacity: [0.45, 1, 0.45] }}
              transition={{ duration: 2.2, repeat: Infinity }}
            />
            <motion.line
              x1="118"
              y1="20"
              x2="196"
              y2="46"
              stroke="#10B981"
              strokeWidth="1.75"
              animate={reducedMotion ? undefined : { opacity: [0.5, 1, 0.5] }}
              transition={{ duration: 2.2, delay: 0.4, repeat: Infinity }}
            />
            <motion.line
              x1="42"
              y1="46"
              x2="120"
              y2="66"
              stroke="#6D28D9"
              strokeWidth="1.4"
              animate={reducedMotion ? undefined : { opacity: [0.35, 0.9, 0.35] }}
              transition={{ duration: 2.5, delay: 0.2, repeat: Infinity }}
            />
            <line
              x1="120"
              y1="66"
              x2="196"
              y2="46"
              stroke="#10B981"
              strokeWidth="1.4"
              strokeOpacity="0.55"
            />
            <circle cx="42" cy="46" r="7" fill="#6D28D9" stroke="#C4B5FD" strokeWidth="1.5" />
            <circle cx="118" cy="20" r="8" fill="#10B981" stroke="#A7F3D0" strokeWidth="1.5" />
            <circle cx="120" cy="66" r="6" fill="#8B5CF6" stroke="#DDD6FE" strokeWidth="1.4" />
            <circle cx="196" cy="46" r="9" fill="#059669" stroke="#6EE7B7" strokeWidth="1.8" />
            <text x="42" y="70" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="8.5" fontFamily="monospace">
              AST
            </text>
            <text x="118" y="9" textAnchor="middle" fill="#6EE7B7" fontSize="8.5" fontFamily="monospace">
              FastAPI
            </text>
            <text x="196" y="72" textAnchor="middle" fill="#34D399" fontSize="8.5" fontFamily="monospace">
              SHA 8f3a
            </text>
          </svg>
        </div>
        <div className="mt-1 text-center font-mono text-[11px] text-emerald-300/85">
          git diff → verified
        </div>
      </div>
    );
  }

  if (type === "voice") {
    return (
      <div className="my-4 flex flex-1 flex-col items-center justify-center border-y border-white/[0.07] py-4">
        <div className="flex h-12 items-center gap-1.5">
          {Array.from({ length: 14 }).map((_, i) => (
            <motion.span
              key={i}
              className="w-1.5 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#FF5C1C]"
              animate={
                reducedMotion
                  ? { height: `${14 + ((i * 5) % 20)}px` }
                  : {
                      height: [
                        `${8 + ((i * 3) % 10)}px`,
                        `${24 + ((i * 7) % 20)}px`,
                        `${8 + ((i * 5) % 10)}px`,
                      ],
                    }
              }
              transition={{
                duration: 0.7 + (i % 4) * 0.14,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          ))}
        </div>
        <div className="mt-4 font-mono text-[11px] font-medium text-[#FF8A5B]">
          False-Premise Trap Armed
        </div>
      </div>
    );
  }

  return (
    <div className="my-4 flex flex-1 flex-col justify-center border-y border-white/[0.07] py-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-3.5 py-2">
          <span className="font-mono text-xs font-semibold text-white">
            APEX-AI26
          </span>
          <span className="font-mono text-[10.5px] text-emerald-300">
            Vault Isolated
          </span>
        </div>
        <div className="ml-4 flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-2">
          <span className="font-mono text-xs font-semibold text-white/80">
            FNC-94K2
          </span>
          <span className="font-mono text-[10.5px] text-white/50">
            Invite Scoped
          </span>
        </div>
      </div>
      <div className="mt-3 text-center font-mono text-[11px] text-white/50">
        Scoped Policies · Demo Sandbox
      </div>
    </div>
  );
}

function CardFaces({
  feature,
  reducedMotion,
  hovered = false,
}: {
  feature: OrbitalFeature;
  reducedMotion: boolean;
  hovered?: boolean;
}) {
  return (
    <div
      style={{ transformStyle: "preserve-3d" }}
      className="relative h-[395px] w-[330px] sm:w-[365px]"
    >
      {/* FRONT FACE (rotateY: 0deg) — Monolithic Dark Obsidian Glass */}
      <div
        style={{
          backfaceVisibility: "hidden",
          WebkitBackfaceVisibility: "hidden",
          transform: "rotateY(0deg)",
        }}
        className={`absolute inset-0 flex flex-col justify-between overflow-hidden rounded-2xl border bg-[linear-gradient(165deg,#161026_0%,#0B0714_60%,#080510_100%)] p-6 text-white shadow-[0_32px_70px_-16px_rgba(15,10,30,0.42),0_12px_28px_-10px_rgba(15,10,30,0.22)] transition-[border-color,transform] duration-200 ${
          hovered ? "border-white/[0.16]" : "border-white/[0.08]"
        }`}
      >
        {/* Subtle Top-Right Internal Ambient Accent Glow */}
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(240px circle at 92% 8%, ${feature.glowRgba}, transparent 72%)`,
          }}
          className="pointer-events-none absolute inset-0"
        />

        {/* Top Borderless Eyebrow + Title */}
        <div className="relative z-10">
          <div className="flex items-center gap-2 font-sans text-[13px] font-medium tracking-[-0.01em]">
            <span
              style={{ color: feature.accentColor }}
              className="font-semibold"
            >
              {feature.num}
            </span>
            <span className="text-white/30">·</span>
            <span className="text-white/45">{feature.eyebrow}</span>
          </div>

          <h3 className="mt-2 font-display text-[22px] font-semibold leading-snug tracking-tight text-white">
            {feature.title}
          </h3>
        </div>

        {/* Seamless Integrated Micro-Visual Stage */}
        <div className="relative z-10 flex flex-1 flex-col">
          <MicroVisualStage
            type={feature.visualType}
            reducedMotion={reducedMotion}
          />
        </div>

        {/* Clean Borderless Bottom Contrast Footer */}
        <div className="relative z-10 space-y-2 pt-1">
          <div className="flex items-center gap-2 text-[13.5px] leading-snug text-white/40">
            <X
              className="h-3.5 w-3.5 shrink-0 text-rose-400/70"
              strokeWidth={2.2}
            />
            <span>{feature.legacyText}</span>
          </div>

          <div className="flex items-center gap-2 text-[15px] font-medium leading-snug text-white">
            <Check
              className="h-4 w-4 shrink-0 text-emerald-400"
              strokeWidth={2.4}
            />
            <span>{feature.skillproofText}</span>
          </div>
        </div>
      </div>

      {/* BACK FACE (rotateY: 180deg) — Matte Obsidian Harmonized Back */}
      <div
        style={{
          backfaceVisibility: "hidden",
          WebkitBackfaceVisibility: "hidden",
          transform: "rotateY(180deg)",
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
        className="absolute inset-0 flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0A0613] p-6 text-white shadow-[0_32px_70px_-16px_rgba(15,10,30,0.38)]"
      >
        <div className="flex w-full items-center justify-between">
          <span className="font-sans text-xs font-medium tracking-[-0.01em] text-white/35">
            {feature.eyebrow}
          </span>
          <span
            aria-hidden="true"
            style={{ backgroundColor: feature.accentColor }}
            className="h-1.5 w-1.5 rounded-full opacity-70"
          />
        </div>

        <span className="select-none font-display text-[104px] font-black leading-none tracking-tighter text-white/[0.05]">
          {feature.num}
        </span>

        <FennecLogo
          variant="light"
          size={18}
          showWordmark
          showAiTag
          className="text-white/45"
        />
      </div>
    </div>
  );
}

function OrbitalSlot({
  feature,
  index,
  radius,
  rotationY,
  inView,
  reducedMotion,
  onSelect,
  hovered,
  onHoverStart,
  onHoverEnd,
}: {
  feature: OrbitalFeature;
  index: number;
  radius: number;
  rotationY: MotionValue<number>;
  inView: boolean;
  reducedMotion: boolean;
  onSelect: () => void;
  hovered: boolean;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}) {
  const baseAngle = index * ANGLE_STEP;

  // Softly dim side-gliding cards gently without creating a light-colored wash
  const sideDepthScrimOpacity = useTransform(rotationY, (r) => {
    const rad = ((baseAngle + r) * Math.PI) / 180;
    const cos = Math.cos(rad);
    if (cos >= 0.72) return 0;
    if (cos <= 0) return 0.34;
    return ((0.72 - cos) / 0.72) * 0.34;
  });
  const rearCardPointerEvents = useTransform(rotationY, (r) => {
    const rad = ((baseAngle + r) * Math.PI) / 180;
    return Math.cos(rad) < 0 ? "none" : "auto";
  });

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: `rotateY(${baseAngle}deg) translateZ(${radius}px)`,
        transformStyle: "preserve-3d",
      }}
      className="-ml-[165px] -mt-[197.5px] sm:-ml-[182.5px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 90, scale: 0.82 }}
        animate={
          inView
            ? { opacity: 1, y: 0, scale: 1 }
            : { opacity: 0, y: 90, scale: 0.82 }
        }
        transition={{
          type: "spring",
          stiffness: 140,
          damping: 18,
          delay: index * 0.07,
        }}
        style={{
          transformStyle: "preserve-3d",
          pointerEvents: rearCardPointerEvents,
        }}
        onClick={onSelect}
        onMouseEnter={onHoverStart}
        onMouseLeave={onHoverEnd}
        role="button"
        tabIndex={0}
        aria-label={`Bring ${feature.num} ${feature.title} to front`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className="relative cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6D28D9]"
      >
        <CardFaces
          feature={feature}
          reducedMotion={reducedMotion}
          hovered={hovered}
        />

        {/* Subtle side-angle atmospheric depth veil on front face */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: sideDepthScrimOpacity,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(0deg) translateZ(1px)",
          }}
          className="pointer-events-none absolute inset-0 rounded-2xl bg-[#06040A]"
        />
      </motion.div>
    </div>
  );
}

export function DifferentiatorBento3D() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const inView = useInView(stageRef, { once: true, amount: 0.25 });

  const rotationY = useMotionValue(0);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const activeIndexRef = React.useRef(0);

  const [hoveredCardIndex, setHoveredCardIndex] = React.useState<number | null>(
    null
  );
  const [isDragging, setIsDragging] = React.useState(false);
  const [isSpringing, setIsSpringing] = React.useState(false);
  const [settleGrace, setSettleGrace] = React.useState(false);

  const [radius, setRadius] = React.useState(420);
  const springControlsRef = React.useRef<AnimationPlaybackControls | null>(
    null
  );
  const settleGraceTimerRef = React.useRef<number | null>(null);
  const dragStateRef = React.useRef<{
    active: boolean;
    startX: number;
    startRot: number;
    moved: boolean;
  }>({ active: false, startX: 0, startRot: 0, moved: false });

  React.useEffect(() => {
    const updateRadius = () => {
      const w = window.innerWidth;
      if (w >= 1024) {
        setRadius(420);
      } else if (w >= 640) {
        setRadius(320);
      } else {
        setRadius(235);
      }
    };
    updateRadius();
    window.addEventListener("resize", updateRadius);
    return () => window.removeEventListener("resize", updateRadius);
  }, []);

  React.useEffect(() => {
    return () => {
      springControlsRef.current?.stop();
      if (settleGraceTimerRef.current !== null) {
        window.clearTimeout(settleGraceTimerRef.current);
      }
    };
  }, []);

  const spinToIndex = React.useCallback(
    (targetIdx: number) => {
      const normalizedIdx =
        ((targetIdx % ORBITAL_FEATURES.length) + ORBITAL_FEATURES.length) %
        ORBITAL_FEATURES.length;

      if (shouldReduceMotion) {
        activeIndexRef.current = normalizedIdx;
        setActiveIndex(normalizedIdx);
        return;
      }

      springControlsRef.current?.stop();
      if (settleGraceTimerRef.current !== null) {
        window.clearTimeout(settleGraceTimerRef.current);
        settleGraceTimerRef.current = null;
      }
      setSettleGrace(false);
      const current = rotationY.get();
      const desiredMod = -normalizedIdx * ANGLE_STEP;
      const delta = ((((desiredMod - current) % 360) + 540) % 360) - 180;
      const targetAngle = current + delta;

      setIsSpringing(true);
      activeIndexRef.current = normalizedIdx;
      setActiveIndex(normalizedIdx);

      springControlsRef.current = animate(rotationY, targetAngle, {
        type: "spring",
        stiffness: 90,
        damping: 18,
        onComplete: () => {
          setIsSpringing(false);
          setSettleGrace(true);
          settleGraceTimerRef.current = window.setTimeout(() => {
            settleGraceTimerRef.current = null;
            setSettleGrace(false);
          }, 1200);
        },
      });
    },
    [rotationY, shouldReduceMotion]
  );

  useAnimationFrame((_time, deltaMs) => {
    if (shouldReduceMotion) return;

    const current = rotationY.get();
    const nearest =
      ((Math.round(-current / ANGLE_STEP) % ORBITAL_FEATURES.length) +
        ORBITAL_FEATURES.length) %
      ORBITAL_FEATURES.length;
    if (nearest !== activeIndexRef.current) {
      activeIndexRef.current = nearest;
      setActiveIndex(nearest);
    }

    if (
      !inView ||
      hoveredCardIndex !== null ||
      isDragging ||
      isSpringing ||
      settleGrace
    ) {
      return;
    }

    const clampedSeconds = Math.min(deltaMs, 50) / 1000;
    rotationY.set(current - 14 * clampedSeconds);
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (shouldReduceMotion) return;
    springControlsRef.current?.stop();
    setIsSpringing(false);
    setIsDragging(true);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startRot: rotationY.get(),
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || shouldReduceMotion) return;
    const dx = e.clientX - dragStateRef.current.startX;
    if (Math.abs(dx) >= 6) {
      dragStateRef.current.moved = true;
    }
    rotationY.set(dragStateRef.current.startRot + dx * 0.35);
  };

  const endPointerDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  if (shouldReduceMotion) {
    const selectedFeature =
      ORBITAL_FEATURES[activeIndex] ?? ORBITAL_FEATURES[0];
    return (
      <div ref={stageRef} className="mt-10 flex flex-col items-center">
        <div className="relative flex items-center justify-center py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 left-1/2 flex -translate-x-1/2 items-center justify-center [perspective:900px]"
          >
            <div
              style={{ transform: "rotateX(76deg)" }}
              className="relative flex h-[340px] w-[340px] items-center justify-center"
            >
              <div className="absolute h-48 w-48 rounded-full bg-[#6D28D9]/[0.08] blur-2xl" />
              <div className="absolute inset-0 rounded-full border border-[#6D28D9]/[0.10]" />
              <div className="absolute inset-8 rounded-full border border-[#6D28D9]/[0.12]" />
              <div className="absolute inset-16 rounded-full border border-[#8B5CF6]/[0.14]" />
            </div>
          </div>
          <div className="relative z-10">
            <CardFaces feature={selectedFeature} reducedMotion={true} />
          </div>
        </div>

        <div className="mt-8 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#E6DFF4] bg-white/85 px-3 py-2 shadow-[0_8px_24px_rgba(26,20,35,0.08)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => spinToIndex(activeIndex - 1)}
            aria-label="Previous differentiator"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6DFF4] bg-[#F7F4FD] text-[#1A1423] transition-colors hover:border-[#0B0714]/30 hover:bg-white"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
          </button>

          <div className="flex items-center gap-1 px-1">
            {ORBITAL_FEATURES.map((f, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={f.num}
                  type="button"
                  onClick={() => spinToIndex(idx)}
                  aria-label={`Select ${f.num} ${f.title}`}
                  className={`rounded-full px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#0B0714] text-white"
                      : "text-[#4A4358] hover:bg-[#F7F4FD] hover:text-[#1A1423]"
                  }`}
                >
                  {f.num}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => spinToIndex(activeIndex + 1)}
            aria-label="Next differentiator"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6DFF4] bg-[#F7F4FD] text-[#1A1423] transition-colors hover:border-[#0B0714]/30 hover:bg-white"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 flex flex-col items-center">
      {/* 3D Orbital Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        onPointerCancel={endPointerDrag}
        style={{ perspective: "1400px" }}
        className={`relative h-[470px] w-full select-none touch-pan-y md:h-[510px] ${
          isDragging ? "cursor-grabbing" : ""
        }`}
      >
        {/* Subtle 3D Orbital Stage Floor Halo Beneath the Cards */}
        <motion.div
          aria-hidden="true"
          animate={{ opacity: [0.55, 0.85, 0.55] }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute inset-x-0 -bottom-16 z-0 flex items-center justify-center [perspective:900px]"
        >
          <div
            style={{ transform: "rotateX(76deg)" }}
            className="relative flex h-[420px] w-[420px] items-center justify-center sm:h-[620px] sm:w-[620px] lg:h-[780px] lg:w-[780px]"
          >
            <div className="absolute h-[56%] w-[56%] rounded-full bg-[#6D28D9]/[0.08] blur-2xl" />
            <div className="absolute inset-0 rounded-full border border-[#6D28D9]/[0.09]" />
            <div className="absolute inset-[13%] rounded-full border border-[#6D28D9]/[0.12]" />
            <div className="absolute inset-[27%] rounded-full border border-[#8B5CF6]/[0.14]" />
          </div>
        </motion.div>

        <motion.div
          style={{
            rotateY: rotationY,
            transformStyle: "preserve-3d",
          }}
          className="relative z-10 h-full w-full"
        >
          {ORBITAL_FEATURES.map((feature, index) => (
            <OrbitalSlot
              key={feature.num}
              feature={feature}
              index={index}
              radius={radius}
              rotationY={rotationY}
              inView={inView}
              reducedMotion={shouldReduceMotion}
              hovered={hoveredCardIndex === index}
              onHoverStart={() => {
                if (settleGraceTimerRef.current !== null) {
                  window.clearTimeout(settleGraceTimerRef.current);
                  settleGraceTimerRef.current = null;
                }
                setSettleGrace(false);
                setHoveredCardIndex(index);
              }}
              onHoverEnd={() => {
                setHoveredCardIndex((current) =>
                  current === index ? null : current
                );
              }}
              onSelect={() => {
                if (dragStateRef.current.moved) return;
                spinToIndex(index);
              }}
            />
          ))}
        </motion.div>
      </div>

      {/* Minimalist Floating Control Bar */}
      <div className="mt-8 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#E6DFF4] bg-white/85 px-3 py-2 shadow-[0_8px_24px_rgba(26,20,35,0.08)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => spinToIndex(activeIndex - 1)}
          aria-label="Rotate to previous differentiator"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6DFF4] bg-[#F7F4FD] text-[#1A1423] transition-colors hover:border-[#0B0714]/30 hover:bg-white"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2} />
        </button>

        <div
          role="tablist"
          aria-label="Select differentiator card"
          className="flex items-center gap-1 px-1"
        >
          {ORBITAL_FEATURES.map((f, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={f.num}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => spinToIndex(idx)}
                aria-label={`Rotate ${f.num} ${f.title} to front`}
                className={`rounded-full px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#0B0714] text-white shadow-2xs"
                    : "text-[#4A4358] hover:bg-[#F7F4FD] hover:text-[#1A1423]"
                }`}
              >
                {f.num}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => spinToIndex(activeIndex + 1)}
          aria-label="Rotate to next differentiator"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6DFF4] bg-[#F7F4FD] text-[#1A1423] transition-colors hover:border-[#0B0714]/30 hover:bg-white"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

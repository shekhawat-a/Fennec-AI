"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Mic, Sparkles } from "lucide-react";

export type AiVoiceOrbState = "speaking" | "listening" | "processing" | "idle";

interface AiVoiceOrbProps {
  state: AiVoiceOrbState;
  inputLevel?: number;
  outputLevel?: number;
}

export function AiVoiceOrb({
  state,
  inputLevel = 0,
  outputLevel = 0,
}: AiVoiceOrbProps) {
  const prefersReducedMotion = useReducedMotion();

  const speakingIntensity = Math.min(1, Math.max(0.15, outputLevel * 1.45));
  const listeningIntensity = Math.min(1, Math.max(0.12, inputLevel * 1.45));

  const coreScale = prefersReducedMotion
    ? 1
    : state === "speaking"
    ? 1 + speakingIntensity * 0.14
    : state === "listening"
    ? 1 + listeningIntensity * 0.1
    : 1;

  const haloScale = prefersReducedMotion
    ? 1.05
    : state === "speaking"
    ? 1.18 + speakingIntensity * 0.25
    : state === "listening"
    ? 1.12 + listeningIntensity * 0.22
    : 1.06;

  return (
    <div
      className="relative flex h-44 w-44 items-center justify-center sm:h-48 sm:w-48"
      aria-label={`SkillProof AI interviewer orb (${state})`}
    >
      {/* Outer Ambient Halo */}
      <motion.div
        animate={{
          scale: haloScale,
          opacity:
            state === "speaking"
              ? 0.55
              : state === "listening"
              ? 0.45
              : state === "processing"
              ? 0.4
              : 0.25,
        }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className={`absolute inset-0 rounded-full blur-2xl ${
          state === "listening"
            ? "bg-emerald-500/35"
            : state === "processing"
            ? "bg-[#6D28D9]/40"
            : "bg-gradient-to-tr from-[#6D28D9]/45 via-[#FF5C1C]/35 to-[#A78BFA]/45"
        }`}
      />

      {/* Concentric Ripple Ring 1 */}
      {!prefersReducedMotion && (state === "speaking" || state === "listening") ? (
        <motion.span
          animate={{
            scale: [1, 1.42],
            opacity: [0.55, 0],
          }}
          transition={{
            duration: state === "speaking" ? 1.4 : 1.8,
            repeat: Infinity,
            ease: "easeOut",
          }}
          className={`absolute inset-4 rounded-full border-2 ${
            state === "listening"
              ? "border-emerald-400/60"
              : "border-[#FF5C1C]/60"
          }`}
        />
      ) : null}

      {/* Concentric Ripple Ring 2 */}
      {!prefersReducedMotion && state === "speaking" ? (
        <motion.span
          animate={{
            scale: [1, 1.55],
            opacity: [0.4, 0],
          }}
          transition={{
            duration: 1.7,
            delay: 0.45,
            repeat: Infinity,
            ease: "easeOut",
          }}
          className="absolute inset-4 rounded-full border border-[#A78BFA]/60"
        />
      ) : null}

      {/* Subtle Conic Orbital Ring */}
      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                rotate: state === "processing" ? 360 : 360,
              }
        }
        transition={{
          duration: state === "processing" ? 2.4 : 10,
          repeat: Infinity,
          ease: "linear",
        }}
        className="absolute inset-3 rounded-full p-[2px] opacity-85"
        style={{
          background:
            state === "listening"
              ? "conic-gradient(from 0deg, rgba(16,185,129,0.85), rgba(109,40,217,0.2), rgba(16,185,129,0.85))"
              : "conic-gradient(from 0deg, rgba(109,40,217,0.9), rgba(255,92,28,0.85), rgba(167,139,250,0.35), rgba(109,40,217,0.9))",
          WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />

      {/* Core Sphere */}
      <motion.div
        animate={
          prefersReducedMotion
            ? { scale: 1 }
            : state === "idle"
            ? { scale: [1, 1.035, 1] }
            : { scale: coreScale }
        }
        transition={
          state === "idle" && !prefersReducedMotion
            ? { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.12, ease: "easeOut" }
        }
        className="relative flex h-28 w-28 items-center justify-center rounded-full border border-white/25 bg-gradient-to-br from-[#6D28D9] via-[#4C1D95] to-[#FF5C1C] shadow-[0_14px_38px_-6px_rgba(109,40,217,0.6)] sm:h-32 sm:w-32"
      >
        <div
          aria-hidden="true"
          className="absolute inset-1 rounded-full bg-gradient-to-t from-black/20 via-transparent to-white/25"
        />

        {state === "speaking" && !prefersReducedMotion ? (
          <div className="relative z-10 flex items-center gap-1.5">
            {[0.55, 0.95, 0.75, 1, 0.6].map((factor, idx) => (
              <motion.span
                key={idx}
                className="w-1.5 rounded-full bg-white"
                animate={{
                  height: [
                    `${Math.round(10 * factor)}px`,
                    `${Math.round(28 * factor * (0.75 + speakingIntensity * 0.5))}px`,
                    `${Math.round(10 * factor)}px`,
                  ],
                }}
                transition={{
                  duration: 0.52 + idx * 0.08,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            ))}
          </div>
        ) : state === "listening" ? (
          <Mic className="relative z-10 h-9 w-9 text-emerald-200" strokeWidth={2} />
        ) : (
          <Sparkles className="relative z-10 h-8 w-8 text-white/95" strokeWidth={1.85} />
        )}
      </motion.div>
    </div>
  );
}

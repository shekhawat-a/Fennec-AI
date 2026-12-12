"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Camera, ShieldCheck } from "lucide-react";
import {
  SessionBriefPanel,
  type InterrogationLaunchConfig,
} from "@/components/interview/SessionBriefPanel";
import { InterrogationArena } from "@/components/interview/InterrogationArena";
import { releaseAllInterviewHardware } from "@/lib/mediaStreamRegistry";
import type { InterviewSessionMode } from "@/types/skillproof";

export function InterviewWorkspace() {
  const searchParams = useSearchParams();
  const initialCandidateId = searchParams.get("candidateId")?.trim() || null;
  const initialSkill = searchParams.get("skill")?.trim() || null;
  const initialDriveId = searchParams.get("drive_id")?.trim() || null;

  const [activeConfig, setActiveConfig] =
    React.useState<InterrogationLaunchConfig | null>(null);
  const [preferredSessionMode, setPreferredSessionMode] =
    React.useState<InterviewSessionMode>("official");
  const [preferredCandidateId, setPreferredCandidateId] = React.useState<
    string | null
  >(initialCandidateId);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePageExit = () => {
      releaseAllInterviewHardware();
    };
    window.addEventListener("pagehide", handlePageExit);
    window.addEventListener("beforeunload", handlePageExit);
    return () => {
      window.removeEventListener("pagehide", handlePageExit);
      window.removeEventListener("beforeunload", handlePageExit);
      releaseAllInterviewHardware();
    };
  }, []);

  return (
    <div className="w-full space-y-6">
      {/* Obsidian Studio Workspace Header */}
      <header className="obsidian-studio-banner relative overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#6D28D9]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-[#FF5C1C]/15 blur-3xl"
        />

        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#DDD6FE] tabular-nums">
                STAGE 04 · LIVE VIDEO &amp; VOICE ARENA
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Live AI Video &amp; Voice Verification
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#C7BFE0]">
              Defend your claimed engineering skills in a camera-proctored Gemini
              Live voice studio with real-time Double-Down verification and
              automated 3D Skill Graph promotion.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              <Camera className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Compulsory Camera</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#DDD6FE]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Poker-Face Protocol</span>
            </span>
          </div>
        </div>
      </header>

      {activeConfig ? (
        <InterrogationArena
          config={activeConfig}
          onExitToLobby={(nextMode) => {
            releaseAllInterviewHardware();
            if (nextMode) {
              setPreferredSessionMode(nextMode);
            }
            setActiveConfig(null);
          }}
        />
      ) : (
        <SessionBriefPanel
          initialCandidateId={preferredCandidateId ?? initialCandidateId}
          initialSkill={initialSkill}
          driveId={initialDriveId}
          initialSessionMode={preferredSessionMode}
          onStartSession={(config) => {
            setPreferredSessionMode(config.sessionMode);
            setPreferredCandidateId(config.candidateId);
            setActiveConfig(config);
          }}
        />
      )}
    </div>
  );
}

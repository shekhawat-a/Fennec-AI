"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  FileUp,
  FlaskConical,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
} from "lucide-react";
import {
  getAuditPolicy,
  getCandidateDetail,
  getCandidates,
  listDrives,
} from "@/lib/api";
import type {
  AuditPolicy,
  CandidateDetailResponse,
  CandidateSuitability,
  InterviewSessionMode,
  InterviewType,
  JobDrive,
} from "@/types/skillproof";
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
} from "@/components/ui/StateViews";
import { useCameraProctor } from "@/components/interview/useCameraProctor";
import {
  detectProctorBrowser,
  type ProctorBrowserSupport,
} from "@/lib/browserSupport";
import {
  getProctorPreloadState,
  preloadProctorModels,
  subscribeProctorPreloadState,
  type ProctorPreloadState,
} from "@/lib/proctorPreloader";
import {
  registerMediaStream,
  releaseAllInterviewHardware,
  stopMediaStream,
} from "@/lib/mediaStreamRegistry";

export type ForceTrapChoice = "auto" | "force_trap" | "force_true";

export interface SessionScopeOption {
  id: string;
  label: string;
  totalQuestions: number;
  durationMinutes: number;
}

export const PRACTICE_SCOPE_OPTIONS: SessionScopeOption[] = [
  {
    id: "practice_3",
    label: "3 Questions · 6 Min",
    totalQuestions: 3,
    durationMinutes: 6,
  },
  {
    id: "practice_4",
    label: "4 Questions · 8 Min",
    totalQuestions: 4,
    durationMinutes: 8,
  },
];

export interface InterrogationLaunchConfig {
  candidateId: string;
  candidateName: string;
  targetRole: string;
  interviewType: InterviewType;
  enableLiveAudio: boolean;
  preferredSkill?: string;
  forceTrap?: boolean;
  totalQuestions: number;
  durationMinutes: number;
  sessionMode: InterviewSessionMode;
  policyName?: string;
  driveId?: string;
}

interface SessionBriefPanelProps {
  initialCandidateId: string | null;
  initialSkill: string | null;
  driveId?: string | null;
  initialSessionMode?: InterviewSessionMode;
  onStartSession: (config: InterrogationLaunchConfig) => void;
}

const SERVER_PRELOAD_SNAPSHOT: ProctorPreloadState = {
  status: "idle",
  errorMessage: null,
};

let cachedClientBrowserSupport: ProctorBrowserSupport | null = null;

function subscribeNoop(): () => void {
  return () => {};
}

function getClientBrowserSupportSnapshot(): ProctorBrowserSupport | null {
  if (typeof navigator === "undefined") return null;
  if (!cachedClientBrowserSupport) {
    cachedClientBrowserSupport = detectProctorBrowser();
  }
  return cachedClientBrowserSupport;
}

function getServerBrowserSupportSnapshot(): ProctorBrowserSupport | null {
  return null;
}

function getServerPreloadSnapshot(): ProctorPreloadState {
  return SERVER_PRELOAD_SNAPSHOT;
}

function playTwoNoteChime(audioCtx: AudioContext): void {
  const now = audioCtx.currentTime;
  const notes = [
    { freq: 523.25, start: now, duration: 0.16 }, // C5
    { freq: 659.25, start: now + 0.15, duration: 0.24 }, // E5
  ];

  for (const note of notes) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(note.freq, note.start);

    gain.gain.setValueAtTime(0.0001, note.start);
    gain.gain.exponentialRampToValueAtTime(0.08, note.start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(note.start);
    osc.stop(note.start + note.duration + 0.02);
  }
}

export function SessionBriefPanel({
  initialCandidateId,
  initialSkill,
  driveId = null,
  initialSessionMode = "official",
  onStartSession,
}: SessionBriefPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [greenRoomStep, setGreenRoomStep] = React.useState<1 | 2>(1);

  const [candidates, setCandidates] = React.useState<CandidateSuitability[]>([]);
  const [candidatesLoaded, setCandidatesLoaded] = React.useState(false);
  const [candidatesError, setCandidatesError] = React.useState<string | null>(
    null
  );
  const [candidatesNonce, setCandidatesNonce] = React.useState(0);

  const [manualCandidateId, setManualCandidateId] = React.useState<
    string | null
  >(null);
  const [sessionMode, setSessionMode] =
    React.useState<InterviewSessionMode>(initialSessionMode);
  const [interviewType, setInterviewType] =
    React.useState<InterviewType>("technical");
  const [skillByCandidate, setSkillByCandidate] = React.useState<
    Record<string, string>
  >({});
  const [enableLiveAudio, setEnableLiveAudio] = React.useState(true);
  const [practiceScopeId, setPracticeScopeId] =
    React.useState<string>("practice_3");
  const [demoControlsOpen, setDemoControlsOpen] = React.useState(false);
  const [forceTrapChoice, setForceTrapChoice] =
    React.useState<ForceTrapChoice>("auto");

  const [detailState, setDetailState] = React.useState<{
    candidateId: string;
    detail: CandidateDetailResponse;
  } | null>(null);
  const [detailError, setDetailError] = React.useState<{
    candidateId: string;
    message: string;
  } | null>(null);
  const [detailNonce, setDetailNonce] = React.useState(0);

  const [policyState, setPolicyState] = React.useState<{
    candidateId: string;
    policy: AuditPolicy;
  } | null>(null);
  const [policyError, setPolicyError] = React.useState<{
    candidateId: string;
    message: string;
  } | null>(null);
  const [policyNonce, setPolicyNonce] = React.useState(0);
  const [driveContext, setDriveContext] = React.useState<JobDrive | null>(null);
  const browserSupport = React.useSyncExternalStore(
    subscribeNoop,
    getClientBrowserSupportSnapshot,
    getServerBrowserSupportSnapshot
  );
  const preloadState = React.useSyncExternalStore(
    subscribeProctorPreloadState,
    getProctorPreloadState,
    getServerPreloadSnapshot
  );
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Immediately preload MediaPipe models in background on supported desktop browsers
  React.useEffect(() => {
    if (browserSupport?.isSupported) {
      void preloadProctorModels();
    }
  }, [browserSupport?.isSupported]);

  const handleCopyInterviewLink = React.useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch {
      // ignore clipboard errors if blocked
    }
  }, []);

  React.useEffect(() => {
    if (!driveId) {
      return;
    }
    let active = true;
    const controller = new AbortController();
    listDrives(controller.signal)
      .then((drives) => {
        if (!active) return;
        setDriveContext(drives.find((d) => d.id === driveId) ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
      controller.abort();
    };
  }, [driveId]);

  const activeDriveContext =
    driveId && driveContext?.id === driveId ? driveContext : null;

  // Hardware & Green Room Verification State
  const {
    stream: cameraStream,
    isCameraReady,
    cameraError,
    isCameraBlocked,
    startCamera,
    stopCamera,
  } = useCameraProctor({ isMonitoringIntegrity: false });

  const previewVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const [isMicTesting, setIsMicTesting] = React.useState(false);
  const [isMicVerified, setIsMicVerified] = React.useState(false);
  const [micLevel, setMicLevel] = React.useState(0);
  const [micTestError, setMicTestError] = React.useState<string | null>(null);
  const [isSpeakerTested, setIsSpeakerTested] = React.useState(false);
  const [consentChecked, setConsentChecked] = React.useState(false);

  const mountedRef = React.useRef(true);
  const micTestSeqRef = React.useRef(0);
  const micStreamRef = React.useRef<MediaStream | null>(null);
  const micCtxRef = React.useRef<AudioContext | null>(null);
  const micRafRef = React.useRef<number | null>(null);
  const micTimeoutRef = React.useRef<number | null>(null);
  const speakerCtxRef = React.useRef<AudioContext | null>(null);

  const clearPreviewVideo = React.useCallback(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    try {
      video.pause();
    } catch {
      // ignore
    }
    if (video.srcObject !== null) {
      video.srcObject = null;
    }
  }, []);

  const stopMicTest = React.useCallback(() => {
    micTestSeqRef.current += 1;
    if (micRafRef.current !== null) {
      window.cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micTimeoutRef.current !== null) {
      window.clearTimeout(micTimeoutRef.current);
      micTimeoutRef.current = null;
    }
    if (micStreamRef.current) {
      stopMediaStream(micStreamRef.current);
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    setIsMicTesting(false);
    setMicLevel(0);
  }, []);

  const attachPreviewVideoRef = React.useCallback(
    (node: HTMLVideoElement | null) => {
      previewVideoRef.current = node;
      if (node && cameraStream) {
        if (node.srcObject !== cameraStream) {
          node.srcObject = cameraStream;
        }
        void node.play().catch(() => {});
      }
    },
    [cameraStream]
  );

  // Attach camera preview stream cleanly whenever stream or step changes
  React.useEffect(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    if (cameraStream && greenRoomStep === 2) {
      if (video.srcObject !== cameraStream) {
        video.srcObject = cameraStream;
      }
      void video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [cameraStream, greenRoomStep]);

  // Lazy hardware activation: only acquire camera when Step 2 is active
  React.useEffect(() => {
    if (greenRoomStep === 2) {
      void startCamera();
    }
  }, [greenRoomStep, startCamera]);

  const handleBackToSetup = React.useCallback(() => {
    stopMicTest();
    stopCamera();
    clearPreviewVideo();
    setGreenRoomStep(1);
  }, [clearPreviewVideo, stopCamera, stopMicTest]);

  // Ensure all hardware tracks and audio contexts release cleanly on unmount
  React.useEffect(() => {
    mountedRef.current = true;
    const speakerCtx = speakerCtxRef;
    return () => {
      mountedRef.current = false;
      stopMicTest();
      stopCamera();
      clearPreviewVideo();
      if (speakerCtx.current) {
        void speakerCtx.current.close().catch(() => {});
        speakerCtx.current = null;
      }
    };
  }, [clearPreviewVideo, stopCamera, stopMicTest]);

  const handleTestMic = React.useCallback(async () => {
    if (isMicTesting) {
      stopMicTest();
      return;
    }

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setMicTestError(
        "Microphone API is unavailable in this browser context."
      );
      setIsMicVerified(false);
      return;
    }

    setMicTestError(null);
    setIsMicTesting(true);
    const seq = ++micTestSeqRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (!mountedRef.current || micTestSeqRef.current !== seq) {
        stopMediaStream(stream);
        return;
      }
      registerMediaStream(stream);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      if (!mountedRef.current || micTestSeqRef.current !== seq) {
        void ctx.close().catch(() => {});
        stopMediaStream(stream);
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      micStreamRef.current = stream;
      micCtxRef.current = ctx;
      setIsMicVerified(true);

      const scratch = new Uint8Array(new ArrayBuffer(256));
      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(scratch);
        let sumSq = 0;
        for (let i = 0; i < scratch.length; i++) {
          const norm = (scratch[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / scratch.length);
        setMicLevel(Math.min(1, rms * 3.5));
        micRafRef.current = window.requestAnimationFrame(tick);
      };
      micRafRef.current = window.requestAnimationFrame(tick);

      // Release test mic tracks after 2.6s so InterrogationArena gets clean uncontested mic access
      micTimeoutRef.current = window.setTimeout(() => {
        stopMicTest();
      }, 2600);
    } catch (err) {
      stopMicTest();
      const msg =
        err instanceof Error ? err.message : "Microphone permission denied.";
      setIsMicVerified(false);
      setMicTestError(
        `Microphone access required (${msg}). Allow microphone permissions in your browser and retry.`
      );
    }
  }, [isMicTesting, stopMicTest]);

  const handleTestSpeaker = React.useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!speakerCtxRef.current) {
        speakerCtxRef.current = new AudioCtx();
      }
      const ctx = speakerCtxRef.current;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      playTwoNoteChime(ctx);
      setIsSpeakerTested(true);
    } catch {
      setIsSpeakerTested(true);
    }
  }, []);

  // Load candidate cohort
  React.useEffect(() => {
    let active = true;
    const controller = new AbortController();

    getCandidates({ limit: 100 }, controller.signal)
      .then((list) => {
        if (!active) return;
        setCandidates(list);
        setCandidatesError(null);
        setCandidatesLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCandidates([]);
        setCandidatesError(
          err instanceof Error
            ? err.message
            : "Unable to query candidate records."
        );
        setCandidatesLoaded(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [candidatesNonce]);

  const effectiveCandidateId = React.useMemo(() => {
    if (manualCandidateId) return manualCandidateId;
    if (initialCandidateId) return initialCandidateId;
    if (candidates.length > 0) return candidates[0].candidate_id;
    return null;
  }, [manualCandidateId, initialCandidateId, candidates]);

  // Load selected candidate's full skill list
  React.useEffect(() => {
    if (!effectiveCandidateId) return;
    let active = true;
    const controller = new AbortController();

    getCandidateDetail(effectiveCandidateId, controller.signal)
      .then((detail) => {
        if (!active) return;
        setDetailState({ candidateId: effectiveCandidateId, detail });
        setDetailError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setDetailError({
          candidateId: effectiveCandidateId,
          message:
            err instanceof Error
              ? err.message
              : "Unable to load candidate skill dossier.",
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [effectiveCandidateId, detailNonce]);

  // Load selected candidate's resolved AuditPolicy
  React.useEffect(() => {
    if (!effectiveCandidateId) return;
    let active = true;
    const controller = new AbortController();

    getAuditPolicy(effectiveCandidateId, driveId, controller.signal)
      .then((policy) => {
        if (!active) return;
        setPolicyState({ candidateId: effectiveCandidateId, policy });
        setPolicyError(null);
        if (!policy.allow_practice_mode) {
          setSessionMode("official");
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPolicyError({
          candidateId: effectiveCandidateId,
          message:
            err instanceof Error
              ? err.message
              : "Unable to load active Recruiter Audit Policy.",
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [effectiveCandidateId, driveId, policyNonce]);

  const activeDetail =
    detailState && detailState.candidateId === effectiveCandidateId
      ? detailState.detail
      : null;
  const activeDetailError =
    detailError && detailError.candidateId === effectiveCandidateId
      ? detailError.message
      : null;
  const isLoadingDetail =
    Boolean(effectiveCandidateId) && !activeDetail && !activeDetailError;

  const activePolicy =
    policyState && policyState.candidateId === effectiveCandidateId
      ? policyState.policy
      : null;
  const activePolicyError =
    policyError && policyError.candidateId === effectiveCandidateId
      ? policyError.message
      : null;
  const isLoadingPolicy =
    Boolean(effectiveCandidateId) && !activePolicy && !activePolicyError;

  const selectedSummary = candidates.find(
    (c) => c.candidate_id === effectiveCandidateId
  );

  // Determine active target skill (respecting ?skill= query param when matching initialCandidateId)
  const rawPreferredSkill = effectiveCandidateId
    ? skillByCandidate[effectiveCandidateId] ??
      (effectiveCandidateId === initialCandidateId && initialSkill
        ? initialSkill
        : "")
    : "";

  const matchedSkillOption = React.useMemo(() => {
    if (!rawPreferredSkill) return "";
    if (!activeDetail) return rawPreferredSkill;
    const exact = activeDetail.skills.find(
      (s) => s.skill_name.toLowerCase() === rawPreferredSkill.toLowerCase()
    );
    return exact ? exact.skill_name : rawPreferredSkill;
  }, [rawPreferredSkill, activeDetail]);

  if (browserSupport && !browserSupport.isSupported) {
    return (
      <section
        role="alert"
        aria-label="Browser Not Supported for AI Proctoring"
        className="mx-auto w-full max-w-[780px] overflow-hidden rounded-2xl border border-[#EF4444]/35 bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EF4444]/20 bg-gradient-to-r from-[#FEF2F2] via-[#FFF7ED] to-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#EF4444]/12 text-[#DC2626]">
              <ShieldAlert className="h-5 w-5" strokeWidth={2} />
            </span>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EF4444]/30 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#B91C1C]">
                SUPPORTED BROWSERS: CHROME · EDGE · SAFARI (MAC)
              </span>
              <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-primary">
                Browser Not Supported for AI Proctoring
              </h2>
            </div>
          </div>
          <span className="rounded-full border border-[#E8E2F4] bg-white px-3 py-1 font-mono text-[10px] font-semibold text-secondary">
            Detected: {browserSupport.browserName}
          </span>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          <p className="text-sm leading-relaxed text-secondary">
            You are currently using{" "}
            <strong className="font-semibold text-primary">
              {browserSupport.browserName}
            </strong>
            . SkillProof&apos;s local AI Proctoring &amp; OA Lockdown requires
            desktop{" "}
            <strong className="font-semibold text-primary">
              Google Chrome
            </strong>
            ,{" "}
            <strong className="font-semibold text-primary">
              Microsoft Edge
            </strong>
            , or{" "}
            <strong className="font-semibold text-primary">
              macOS Safari
            </strong>
            .
          </p>

          {browserSupport.reason ? (
            <div className="rounded-xl border border-amber-400/35 bg-amber-50/70 px-4 py-3 text-xs font-medium text-amber-950">
              {browserSupport.reason}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleCopyInterviewLink()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FF5C1C] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#E5490B]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Copy Interview Link</span>
                </>
              )}
            </button>

            <a
              href="https://www.google.com/chrome/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-[#6D28D9]/40"
            >
              <Globe className="h-3.5 w-3.5 text-[#6D28D9]" strokeWidth={1.85} />
              <span>Download Chrome</span>
              <ExternalLink className="h-3 w-3 text-muted" strokeWidth={1.85} />
            </a>

            <a
              href="https://www.microsoft.com/edge"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-[#6D28D9]/40"
            >
              <Globe className="h-3.5 w-3.5 text-[#6D28D9]" strokeWidth={1.85} />
              <span>Download Edge</span>
              <ExternalLink className="h-3 w-3 text-muted" strokeWidth={1.85} />
            </a>
          </div>

          <div className="border-t border-[#E8E2F4] pt-4">
            <Link
              href="/student"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-secondary hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Back to Proof Portfolio</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (!candidatesLoaded && !initialCandidateId) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton variant="card" rows={4} />
        <LoadingSkeleton variant="ledger" rows={2} />
      </div>
    );
  }

  if (candidatesError && !effectiveCandidateId) {
    return (
      <ErrorBanner
        title="Interrogation Roster Unavailable"
        message={candidatesError}
        onRetry={() => {
          setCandidatesLoaded(false);
          setCandidatesError(null);
          setCandidatesNonce((n) => n + 1);
        }}
      />
    );
  }

  if (candidatesLoaded && candidates.length === 0 && !effectiveCandidateId) {
    return (
      <EmptyState
        icon={Users}
        eyebrow="NO CANDIDATES INDEXED"
        title="Ingest a resume before starting interrogation."
        description="The Double-Down Voice Arena generates resume-aware adversarial questions and traps directly from a candidate's Neon dossier."
        action={
          <Link
            href="/student"
            className="saas-btn-orange px-4 py-2 text-xs"
          >
            <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Go to Stage 01: Student Upload</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        }
      />
    );
  }

  const practiceDisabled = activePolicy?.allow_practice_mode === false;
  const resolvedSessionMode: InterviewSessionMode =
    practiceDisabled && sessionMode === "practice" ? "official" : sessionMode;

  const cameraPassing = isCameraReady && !isCameraBlocked;
  const policyReady = Boolean(activePolicy) && !activePolicyError;
  const isProctorWarmingUp =
    Boolean(browserSupport?.isSupported) &&
    (preloadState.status === "idle" || preloadState.status === "loading");
  const isProctorFallback = preloadState.status === "error";
  const proctorEngineReady =
    preloadState.status === "ready" || isProctorFallback;

  const canContinueToHardware =
    Boolean(effectiveCandidateId) &&
    (resolvedSessionMode === "official" ? policyReady : !isLoadingPolicy);
  const canJoinLiveInterview =
    Boolean(effectiveCandidateId) &&
    policyReady &&
    cameraPassing &&
    isMicVerified &&
    consentChecked &&
    proctorEngineReady;

  const missingRequirements: string[] = [];
  if (!policyReady) missingRequirements.push("Audit Policy");
  if (!cameraPassing) missingRequirements.push("Camera");
  if (!isMicVerified) missingRequirements.push("Mic Check");
  if (isProctorWarmingUp) missingRequirements.push("AI Proctor");
  if (!consentChecked) missingRequirements.push("Consent");

  const selectedPracticeScope =
    PRACTICE_SCOPE_OPTIONS.find((opt) => opt.id === practiceScopeId) ??
    PRACTICE_SCOPE_OPTIONS[0];
  const officialQuestions =
    activePolicy?.resolved_questions ?? activePolicy?.base_question_count ?? 8;
  const officialDuration =
    activePolicy?.resolved_duration_minutes ?? activePolicy?.duration_minutes ?? 15;
  const summaryQuestions =
    resolvedSessionMode === "practice"
      ? selectedPracticeScope.totalQuestions
      : officialQuestions;
  const summaryDuration =
    resolvedSessionMode === "practice"
      ? selectedPracticeScope.durationMinutes
      : officialDuration;
  const resolvedCandidateName =
    activeDetail?.name ?? selectedSummary?.name ?? effectiveCandidateId ?? "";

  const handleLaunch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!effectiveCandidateId || !canJoinLiveInterview || !activePolicy) return;

    // Unlock Web Audio inside user gesture before entering live call stage
    if (typeof window !== "undefined") {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!speakerCtxRef.current) {
          speakerCtxRef.current = new AudioCtx();
        }
        if (speakerCtxRef.current.state === "suspended") {
          void speakerCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // ignore audio unlock error
      }
    }

    // Release preview hardware cleanly with zero track leaks before live call acquires stream
    stopMicTest();
    stopCamera();
    clearPreviewVideo();
    releaseAllInterviewHardware();

    const forceTrap =
      forceTrapChoice === "force_trap"
        ? true
        : forceTrapChoice === "force_true"
        ? false
        : undefined;

    onStartSession({
      candidateId: effectiveCandidateId,
      candidateName:
        activeDetail?.name ?? selectedSummary?.name ?? effectiveCandidateId,
      targetRole:
        activeDetail?.target_role ??
        selectedSummary?.target_role ??
        "Engineering Candidate",
      interviewType,
      enableLiveAudio,
      preferredSkill: matchedSkillOption.trim() || undefined,
      forceTrap,
      totalQuestions: summaryQuestions,
      durationMinutes: summaryDuration,
      sessionMode: resolvedSessionMode,
      policyName: activePolicy.policy_name,
      driveId:
        resolvedSessionMode === "official" && driveId ? driveId : undefined,
    });
  };

  const unverifiedSkills =
    activeDetail?.skills.filter((s) => !s.is_verified) ?? [];
  const verifiedSkills =
    activeDetail?.skills.filter((s) => s.is_verified) ?? [];

  return (
    <div className="space-y-6">
      {/* Centered 2-Step Progress Stepper */}
      <nav
        aria-label="Green room setup steps"
        className="mx-auto flex w-full max-w-[880px] items-center gap-3 rounded-2xl border border-[#DED6F0] bg-white px-4 py-3 shadow-[0_1px_3px_rgba(26,20,35,0.06),0_8px_24px_rgba(26,20,35,0.04)] sm:px-6"
      >
        <button
          type="button"
          onClick={() => {
            if (greenRoomStep === 2) {
              handleBackToSetup();
            }
          }}
          disabled={greenRoomStep === 1}
          aria-current={greenRoomStep === 1 ? "step" : undefined}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-left font-mono text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
            greenRoomStep === 1
              ? "bg-[#6D28D9]/10 text-[#6D28D9]"
              : "cursor-pointer text-[#059669] hover:bg-[#F9F7FD]"
          }`}
        >
          {greenRoomStep === 2 ? (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#059669]/15 text-[#059669]">
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            </span>
          ) : (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#6D28D9] text-[10px] font-bold text-white">
              1
            </span>
          )}
          <span>01 · Interview Setup</span>
        </button>

        <div
          aria-hidden="true"
          className={`h-px flex-1 transition-colors ${
            greenRoomStep === 2 ? "bg-[#059669]/45" : "bg-[#E8E2F4]"
          }`}
        />

        <div
          aria-current={greenRoomStep === 2 ? "step" : undefined}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
            greenRoomStep === 2
              ? "bg-[#6D28D9]/10 text-[#6D28D9]"
              : "text-muted"
          }`}
        >
          <span
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
              greenRoomStep === 2
                ? "bg-[#6D28D9] text-white"
                : "border border-[#E8E2F4] bg-[#F9F7FD] text-muted"
            }`}
          >
            2
          </span>
          <span>02 · Camera &amp; Mic Confirmation</span>
        </div>
      </nav>

      <AnimatePresence mode="wait">
        {greenRoomStep === 1 ? (
          <motion.section
            key="green-room-step-1"
            aria-label="Step 1: Interview Setup and Session Brief"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.18,
              ease: "easeOut",
            }}
            className="mx-auto w-full max-w-[820px] space-y-5 overflow-hidden rounded-2xl border border-[#DED6F0] bg-white p-6 shadow-[0_1px_3px_rgba(26,20,35,0.06),0_8px_24px_rgba(26,20,35,0.04)] sm:p-8"
          >
            <div className="-mx-6 -mt-6 mb-1 border-b border-[#261E38] bg-[#0B0714] px-6 py-5 text-white sm:-mx-8 sm:-mt-8 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#C4B5FD]">
                  STEP 01 · INTERVIEW SETUP &amp; SESSION BRIEF
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {browserSupport?.isSupported ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                        <span>Browser Verified · {browserSupport.browserName}</span>
                      </span>
                      <span
                        title={preloadState.errorMessage || undefined}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          preloadState.status === "ready"
                            ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                            : preloadState.status === "error"
                            ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                            : "border-[#A78BFA]/30 bg-[#6D28D9]/25 text-[#DDD6FE]"
                        }`}
                      >
                        {preloadState.status === "ready" ? (
                          <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                        ) : preloadState.status === "error" ? (
                          <ShieldAlert className="h-3 w-3" strokeWidth={2} />
                        ) : (
                          <Loader2
                            className="h-3 w-3 animate-spin"
                            strokeWidth={2}
                          />
                        )}
                        <span>
                          {preloadState.status === "ready"
                            ? "AI Proctor Engine: Ready"
                            : preloadState.status === "error"
                            ? "Focus Monitor Fallback"
                            : "Preloading AI Proctor..."}
                        </span>
                      </span>
                    </>
                  ) : null}
                  {driveId ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#DDD6FE]">
                      <Briefcase className="h-3 w-3" strokeWidth={2} />
                      <span>
                        {activeDriveContext
                          ? `Hiring Drive: ${activeDriveContext.title} · ${activeDriveContext.company_name}`
                          : `Hiring Drive Audit (${driveId})`}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
                Configure Live Verification
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#C7BFE0]">
                Select your candidate profile, interview track, and session scope.
                AI maintains a strict poker face until final evaluation.
              </p>
            </div>

            {/* Candidate Selector */}
            <div>
              <label
                htmlFor="interview-candidate-select"
                className="mb-1.5 block text-xs font-semibold text-secondary"
              >
                Candidate Profile
              </label>
              <div className="relative">
                <select
                  id="interview-candidate-select"
                  value={effectiveCandidateId ?? ""}
                  onChange={(e) => setManualCandidateId(e.target.value)}
                  className="h-10 w-full appearance-none rounded-xl border border-[#E8E2F4] bg-white pl-3.5 pr-9 font-mono text-xs text-primary focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none"
                >
                  {effectiveCandidateId &&
                  !candidates.some((c) => c.candidate_id === effectiveCandidateId) ? (
                    <option value={effectiveCandidateId}>
                      {effectiveCandidateId}
                    </option>
                  ) : null}
                  {candidates.map((c) => (
                    <option key={c.candidate_id} value={c.candidate_id}>
                      {c.name} · {c.candidate_id} · {c.target_role}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
              </div>
            </div>

            {/* Compact Candidate Brief Metrics Strip */}
            {activeDetailError ? (
              <ErrorBanner
                title="Candidate Brief Unavailable"
                message={activeDetailError}
                onRetry={() => {
                  setDetailError(null);
                  setDetailNonce((n) => n + 1);
                }}
              />
            ) : isLoadingDetail || !activeDetail ? (
              <LoadingSkeleton variant="ledger" rows={1} />
            ) : (
              <div className="grid grid-cols-3 divide-x divide-[#E8E2F4] rounded-xl border border-[#E8E2F4] bg-[#F9F7FD]">
                <div className="px-3.5 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    Authenticity
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                      activeDetail.authenticity_score >= 90
                        ? "text-[#059669]"
                        : activeDetail.authenticity_score >= 75
                        ? "text-claim"
                        : "text-flag"
                    }`}
                  >
                    {activeDetail.authenticity_score.toFixed(1)}%
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    Verified Skills
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#059669] tabular-nums">
                    {activeDetail.verified_skill_count}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    Unverified
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#FF5C1C] tabular-nums">
                    {activeDetail.claimed_skill_count}
                  </div>
                </div>
              </div>
            )}

            {/* Interview Type + Channel Protocol Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-secondary">
                  Interview Type
                </span>
                <div
                  role="radiogroup"
                  aria-label="Interview type"
                  className="grid grid-cols-2 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-1"
                >
                  {(["technical", "behavioral"] as const).map((typeOption) => {
                    const active = interviewType === typeOption;
                    return (
                      <button
                        key={typeOption}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setInterviewType(typeOption)}
                        className={`relative rounded-lg py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
                          active ? "text-white" : "text-secondary hover:text-primary"
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="interview-type-tab"
                            transition={{
                              type: "spring",
                              stiffness: 460,
                              damping: 36,
                            }}
                            className="absolute inset-0 rounded-lg bg-[#6D28D9] shadow-xs"
                          />
                        ) : null}
                        <span className="relative z-10">{typeOption}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-secondary">
                  Channel Protocol
                </span>
                <div
                  role="radiogroup"
                  aria-label="Channel protocol"
                  className="grid grid-cols-2 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-1"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={enableLiveAudio}
                    onClick={() => setEnableLiveAudio(true)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-mono text-[11px] font-semibold transition-colors ${
                      enableLiveAudio
                        ? "bg-white text-primary shadow-xs"
                        : "text-secondary hover:text-primary"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                    <span>Gemini Live</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!enableLiveAudio}
                    onClick={() => setEnableLiveAudio(false)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-mono text-[11px] font-semibold transition-colors ${
                      !enableLiveAudio
                        ? "bg-white text-primary shadow-xs"
                        : "text-secondary hover:text-primary"
                    }`}
                  >
                    <MessageSquare
                      className="h-3.5 w-3.5 text-[#6D28D9]"
                      strokeWidth={2}
                    />
                    <span>Voice + Text</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Target Skill Selector */}
            <div>
              <label
                htmlFor="interview-skill-select"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold text-secondary"
              >
                <span>Target Skill</span>
                {activeDetail ? (
                  <span className="font-mono text-[10px] text-muted tabular-nums">
                    {unverifiedSkills.length} UNVERIFIED · {verifiedSkills.length}{" "}
                    VERIFIED
                  </span>
                ) : null}
              </label>
              <div className="relative">
                <select
                  id="interview-skill-select"
                  value={matchedSkillOption}
                  onChange={(e) => {
                    if (!effectiveCandidateId) return;
                    const value = e.target.value;
                    setSkillByCandidate((prev) => ({
                      ...prev,
                      [effectiveCandidateId]: value,
                    }));
                  }}
                  className="h-10 w-full appearance-none rounded-xl border border-[#E8E2F4] bg-white pl-3.5 pr-9 font-mono text-xs text-primary focus:border-[#6D28D9] focus:ring-2 focus:ring-[#6D28D9]/15 focus:outline-none"
                >
                  <option value="">
                    Auto-prioritize unverified resume claims
                  </option>
                  {rawPreferredSkill &&
                  !activeDetail?.skills.some(
                    (s) =>
                      s.skill_name.toLowerCase() === rawPreferredSkill.toLowerCase()
                  ) ? (
                    <option value={rawPreferredSkill}>
                      {rawPreferredSkill} (Requested Target)
                    </option>
                  ) : null}
                  {unverifiedSkills.length > 0 ? (
                    <optgroup label="Unverified Claims (Priority)">
                      {unverifiedSkills.map((s) => (
                        <option key={s.skill_name} value={s.skill_name}>
                          {s.skill_name} · [UNVERIFIED CLAIM] · {s.score.toFixed(1)}
                          /5.0
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {verifiedSkills.length > 0 ? (
                    <optgroup label="Already Verified Skills">
                      {verifiedSkills.map((s) => (
                        <option key={s.skill_name} value={s.skill_name}>
                          {s.skill_name} · [VERIFIED] · {s.score.toFixed(1)}/5.0
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
              </div>
            </div>

            {/* 2-Tab Session Mode Switcher & Recruiter-Locked Policy Box */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-secondary">
                <span>Verification Mode</span>
                <span className="font-mono text-[10px] font-normal text-muted">
                  Timer pauses during AI speech
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Session verification mode"
                className="grid grid-cols-1 gap-1.5 rounded-2xl border border-[#E8E2F4] bg-[#F9F7FD] p-1.5 sm:grid-cols-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={resolvedSessionMode === "official"}
                  onClick={() => setSessionMode("official")}
                  className={`relative flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                    resolvedSessionMode === "official"
                      ? "bg-[#6D28D9] text-white shadow-xs"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>Official Verification</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={resolvedSessionMode === "practice"}
                  aria-disabled={practiceDisabled}
                  disabled={practiceDisabled}
                  onClick={() => {
                    if (!practiceDisabled) {
                      setSessionMode("practice");
                    }
                  }}
                  className={`relative flex flex-wrap items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                    practiceDisabled
                      ? "cursor-not-allowed text-muted opacity-60"
                      : resolvedSessionMode === "practice"
                      ? "bg-[#FF5C1C] text-white shadow-xs"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  {practiceDisabled ? (
                    <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  )}
                  <span>Practice Warm-Up</span>
                  {practiceDisabled ? (
                    <span className="rounded-full border border-[#E8E2F4] bg-white px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted">
                      Disabled by Recruiter
                    </span>
                  ) : null}
                </button>
              </div>

              {activePolicyError ? (
                <ErrorBanner
                  title="Audit Policy Unavailable"
                  message={activePolicyError}
                  onRetry={() => {
                    setPolicyError(null);
                    setPolicyNonce((n) => n + 1);
                  }}
                />
              ) : isLoadingPolicy || !activePolicy ? (
                <LoadingSkeleton variant="card" rows={2} />
              ) : resolvedSessionMode === "official" ? (
                /* Tab 1: Read-Only Royal-Purple Recruiter-Locked Policy Box */
                <div className="space-y-3 rounded-2xl border border-[#6D28D9]/30 bg-[#F9F7FD] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#6D28D9]">
                      <Lock className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>RECRUITER-LOCKED POLICY</span>
                    </div>
                    <span className="rounded-full border border-[#6D28D9]/30 bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#6D28D9]">
                      {activePolicy.policy_name}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-display text-lg font-extrabold text-primary tabular-nums">
                      {officialQuestions} Questions · {officialDuration} Min
                    </div>

                    {activePolicy.was_auto_scaled ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#059669]/35 bg-[#059669]/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#059669] tabular-nums">
                        <Sparkles className="h-3 w-3 shrink-0" strokeWidth={2} />
                        <span>
                          Auto-Scaled to Unverified Claims
                          {typeof activePolicy.unverified_skill_count === "number"
                            ? ` (${activePolicy.unverified_skill_count})`
                            : ""}
                        </span>
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs leading-relaxed text-secondary">
                    Question count and time budget are governed by the active
                    Recruiter Audit Policy. Results update your verified dossier.
                  </p>
                </div>
              ) : (
                /* Tab 2: Unscored Practice Warm-Up Presets */
                <div className="space-y-3 rounded-2xl border border-claim/40 bg-claim/8 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-claim/45 bg-claim/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-claim">
                      <FlaskConical className="h-3 w-3" strokeWidth={2} />
                      <span>PRACTICE MODE · UNSCORED</span>
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-secondary">
                    Warm up your voice, camera, and pacing. Practice results will
                    NOT modify your official Authenticity Score, Skill Graph, or
                    Recruiter dossier.
                  </p>

                  <div
                    role="radiogroup"
                    aria-label="Practice warm-up scope"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {PRACTICE_SCOPE_OPTIONS.map((opt) => {
                      const active = practiceScopeId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setPracticeScopeId(opt.id)}
                          className={`rounded-xl border px-3 py-2.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                            active
                              ? "border-[#FF5C1C] bg-white text-[#FF5C1C] shadow-xs"
                              : "border-[#E8E2F4] bg-white/80 text-secondary hover:text-primary"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Discreet Collapsible Demo Controls */}
            <div className="rounded-xl border border-[#E8E2F4] bg-[#F9F7FD]">
              <button
                type="button"
                onClick={() => setDemoControlsOpen((open) => !open)}
                aria-expanded={demoControlsOpen}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted hover:text-primary"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
                  <span>Demo Controls (force_trap)</span>
                </span>
                <span>
                  {forceTrapChoice === "auto"
                    ? "AUTO"
                    : forceTrapChoice === "force_trap"
                    ? "FORCE TRAP"
                    : "FORCE TRUE PREMISE"}
                </span>
              </button>

              <AnimatePresence>
                {demoControlsOpen ? (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
                    className="overflow-hidden border-t border-[#E8E2F4]"
                  >
                    <div className="space-y-2 p-3.5">
                      <p className="text-[11px] leading-relaxed text-muted">
                        Override randomized premise selection for reproducible live
                        demos (<code className="font-mono">force_trap</code>).
                      </p>
                      <div
                        role="radiogroup"
                        aria-label="Trap premise override"
                        className="grid grid-cols-3 gap-1.5"
                      >
                        {(
                          [
                            { id: "auto", label: "Auto" },
                            { id: "force_trap", label: "Force Trap" },
                            { id: "force_true", label: "Force True" },
                          ] as const
                        ).map((opt) => {
                          const active = forceTrapChoice === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setForceTrapChoice(opt.id)}
                              className={`rounded-lg border px-2 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] transition-colors ${
                                active
                                  ? "border-[#6D28D9] bg-white text-[#6D28D9]"
                                  : "border-[#E8E2F4] bg-white/70 text-muted hover:text-primary"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {/* Step 1 Footer CTA */}
            <button
              type="button"
              disabled={!canContinueToHardware}
              onClick={() => setGreenRoomStep(2)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5C1C] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C1C] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>Continue to Camera &amp; Mic Check</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </motion.section>
        ) : (
          <motion.form
            key="green-room-step-2"
            onSubmit={handleLaunch}
            aria-label="Step 2: Camera and Mic Confirmation"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.18,
              ease: "easeOut",
            }}
            className="mx-auto w-full max-w-[880px] space-y-5 overflow-hidden rounded-2xl border border-[#DED6F0] bg-white p-6 shadow-[0_1px_3px_rgba(26,20,35,0.06),0_8px_24px_rgba(26,20,35,0.04)] sm:p-8"
          >
            {/* Obsidian Top Selected-Session Summary Bar */}
            <div className="-mx-6 -mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#261E38] bg-[#0B0714] px-6 py-4 text-white sm:-mx-8 sm:-mt-8 sm:px-8">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-display text-sm font-bold text-white">
                  {resolvedCandidateName}
                </span>

                {resolvedSessionMode === "practice" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    <FlaskConical className="h-3 w-3" strokeWidth={2} />
                    <span>PRACTICE · UNSCORED</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#A78BFA]/35 bg-[#6D28D9]/25 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#DDD6FE]">
                    <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                    <span>OFFICIAL AUDIT</span>
                  </span>
                )}

                <span className="rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E9E2F8]">
                  {interviewType}
                </span>

                <span className="rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                  {summaryQuestions} Qs · {summaryDuration} Min
                </span>

                {matchedSkillOption.trim() ? (
                  <span className="rounded-full border border-[#A78BFA]/30 bg-[#6D28D9]/20 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#DDD6FE]">
                    {matchedSkillOption.trim()}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={handleBackToSetup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.07] px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12]"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Edit Setup</span>
              </button>
            </div>

            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2F4] pb-4">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6D28D9]">
                  STEP 02 · HARDWARE VERIFICATION
                </span>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-primary">
                  Camera &amp; Audio Readiness
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  cameraPassing
                    ? "border-[#059669]/35 bg-[#059669]/10 text-[#059669]"
                    : "border-flag/35 bg-flag/10 text-flag"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    cameraPassing ? "bg-[#059669] animate-pulse" : "bg-flag"
                  }`}
                />
                {isCameraBlocked
                  ? "CAMERA COVERED"
                  : cameraPassing
                  ? "CAMERA VERIFIED"
                  : "CAMERA REQUIRED"}
              </span>
            </div>

            {/* Live Mirrored Webcam Preview */}
            <div className="relative aspect-video max-h-[380px] w-full overflow-hidden rounded-xl border border-[#261E38] bg-[#0B0714]">
              {cameraStream ? (
                <video
                  ref={attachPreviewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full scale-x-[-1] object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-white">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
                    <CameraOff
                      className="h-6 w-6 text-[#FF7139]"
                      strokeWidth={1.75}
                    />
                  </span>
                  <p className="mt-3 font-display text-base font-semibold">
                    Compulsory Webcam Preview
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#D4CBE8]">
                    SkillProof requires a live unobstructed camera feed throughout
                    the interview to verify candidate presence.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FF5C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E5490B]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Enable Camera</span>
                  </button>
                </div>
              )}

              {/* Overlay Status Pill */}
              <div className="pointer-events-none absolute left-3.5 top-3.5 flex items-center gap-2 rounded-full border border-white/20 bg-[#211138]/80 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                <span
                  className={`h-2 w-2 rounded-full ${
                    cameraPassing ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                <span>
                  {isCameraBlocked
                    ? "Lens Covered / Too Dark"
                    : cameraPassing
                    ? "Live Feed · Unobstructed"
                    : "Awaiting Camera Access"}
                </span>
              </div>

              {isCameraBlocked ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#211138]/90 p-5 text-center text-white backdrop-blur-xs">
                  <ShieldAlert className="h-8 w-8 text-[#FF7139]" />
                  <p className="mt-2 font-display text-base font-bold">
                    Camera Feed Appears Covered
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[#D4CBE8]">
                    Uncover your camera lens or improve lighting so your face is
                    clearly visible.
                  </p>
                </div>
              ) : null}
            </div>

            {/* Actionable Browser Camera Instructions if Denied */}
            {cameraError ? (
              <div
                role="alert"
                className="rounded-xl border border-flag/35 bg-flag/8 p-3.5 text-xs text-primary"
              >
                <div className="font-semibold text-flag">
                  Camera Permission Required
                </div>
                <p className="mt-1 leading-relaxed text-secondary">
                  {cameraError}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-muted">
                  Tip: Click the camera/lock icon in your browser address bar →
                  set Camera to &ldquo;Allow&rdquo; → click Enable / Retry.
                </p>
              </div>
            ) : null}

            {/* 3-Column Hardware Check Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* 1. Camera Check */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Camera className="h-3.5 w-3.5 text-[#6D28D9]" />
                    <span>Camera</span>
                  </span>
                  {cameraPassing ? (
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-flag" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-muted">
                  {cameraPassing ? "HD stream active" : "Permission required"}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="mt-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E8E2F4] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:border-[#6D28D9]/40"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{cameraPassing ? "Recheck" : "Enable / Retry"}</span>
                </button>
              </div>

              {/* 2. Mic Check */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Mic className="h-3.5 w-3.5 text-[#FF5C1C]" />
                    <span>Microphone</span>
                  </span>
                  {isMicVerified ? (
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-claim" />
                  )}
                </div>

                {/* Live Mic Input Level Bar */}
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E8E2F4]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#059669] to-[#FF5C1C] transition-[width] duration-75"
                    style={{
                      width: `${
                        isMicTesting
                          ? Math.max(10, Math.round(micLevel * 100))
                          : isMicVerified
                          ? 100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleTestMic()}
                  className={`mt-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    isMicVerified
                      ? "border-[#059669]/35 bg-[#059669]/10 text-[#059669]"
                      : "border-[#6D28D9]/30 bg-white text-[#6D28D9] hover:bg-[#6D28D9]/5"
                  }`}
                >
                  <Mic className="h-3 w-3" />
                  <span>
                    {isMicTesting
                      ? "Listening..."
                      : isMicVerified
                      ? "Mic Verified"
                      : "Test Mic"}
                  </span>
                </button>
              </div>

              {/* 3. Speaker Check */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Volume2 className="h-3.5 w-3.5 text-[#6D28D9]" />
                    <span>Speakers</span>
                  </span>
                  {isSpeakerTested ? (
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-[#E8E2F4]" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-muted">
                  {isSpeakerTested ? "Chime confirmed" : "Optional sound check"}
                </p>
                <button
                  type="button"
                  onClick={() => void handleTestSpeaker()}
                  className="mt-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E8E2F4] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:border-[#6D28D9]/40"
                >
                  <Volume2 className="h-3 w-3" />
                  <span>{isSpeakerTested ? "Replay Chime" : "Test Audio"}</span>
                </button>
              </div>
            </div>

            {micTestError ? (
              <div
                role="alert"
                className="rounded-xl border border-flag/35 bg-flag/8 px-3.5 py-2.5 text-xs text-flag"
              >
                {micTestError}
              </div>
            ) : null}

            {/* Mandatory Consent Checkbox */}
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                consentChecked
                  ? "border-[#6D28D9]/45 bg-[#F9F7FD]"
                  : "border-[#E8E2F4] bg-white hover:border-[#6D28D9]/35"
              }`}
            >
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#E8E2F4] accent-[#FF5C1C]"
              />
              <span className="text-xs leading-relaxed text-primary">
                I confirm my camera and microphone are active and consent to live
                video &amp; voice verification.
              </span>
            </label>

            {/* Readiness Gate Pill */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8E2F4] bg-[#F9F7FD] px-3.5 py-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    cameraPassing ? "text-[#059669]" : "text-flag"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Camera</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    isMicVerified ? "text-[#059669]" : "text-claim"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Mic Check</span>
                </span>
                <span
                  title={preloadState.errorMessage || undefined}
                  className={`inline-flex items-center gap-1 font-medium ${
                    preloadState.status === "ready"
                      ? "text-[#059669]"
                      : isProctorFallback
                      ? "text-amber-700"
                      : "text-[#6D28D9]"
                  }`}
                >
                  {isProctorWarmingUp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isProctorFallback ? (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isProctorFallback
                      ? "AI Proctor · Focus Monitor Fallback"
                      : "AI Proctor"}
                  </span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    consentChecked ? "text-[#059669]" : "text-muted"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Consent</span>
                </span>
              </div>
              {!canJoinLiveInterview ? (
                <span className="font-mono text-[10px] font-semibold uppercase text-[#FF5C1C]">
                  Pending: {missingRequirements.join(" · ")}
                </span>
              ) : isProctorFallback ? (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-amber-700">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Focus Monitor Fallback · Ready</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase text-[#059669]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Ready to Join</span>
                </span>
              )}
            </div>

            {/* Dynamic Primary Verification / Practice CTA */}
            <button
              type="submit"
              disabled={!canJoinLiveInterview}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5C1C] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E5490B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C1C] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                {isProctorWarmingUp
                  ? "Warming Up AI Proctor..."
                  : resolvedSessionMode === "practice"
                  ? "Start Practice Warm-Up"
                  : "Join Official Verification"}
              </span>
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

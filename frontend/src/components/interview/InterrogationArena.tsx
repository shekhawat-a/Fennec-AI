"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Clock,
  Eye,
  FlaskConical,
  Keyboard,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { FennecLogo } from "@/components/brand/FennecLogo";
import { getInterviewWsUrl } from "@/lib/api";
import type {
  InterviewSessionMode,
  ProctorEventPayload,
  ProctorWarningPayload,
  SessionTerminatedPayload,
  VoiceSessionInitPayload,
  VoiceSessionMode,
  VoiceSessionStage,
  VoiceTurnResultPayload,
  VoiceWsServerEvent,
} from "@/types/skillproof";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";
import { useVoiceAudio } from "@/components/interview/useVoiceAudio";
import { useCameraProctor } from "@/components/interview/useCameraProctor";
import { useMalpracticeProctor } from "@/hooks/useMalpracticeProctor";
import {
  AiVoiceOrb,
  type AiVoiceOrbState,
} from "@/components/interview/AiVoiceOrb";
import type { InterrogationLaunchConfig } from "@/components/interview/SessionBriefPanel";
import { TrapRevealCard } from "@/components/interview/TrapRevealCard";
import { releaseAllInterviewHardware } from "@/lib/mediaStreamRegistry";

type ArenaStatus =
  | "connecting"
  | "active"
  | "evaluating"
  | "complete"
  | "terminated"
  | "error";

interface TranscriptEntry {
  id: string;
  speaker: "interrogator" | "candidate" | "system";
  label: string;
  text: string;
  attempt: number;
  streaming?: boolean;
}

interface InterrogationArenaProps {
  config: InterrogationLaunchConfig;
  onExitToLobby: (nextMode?: InterviewSessionMode) => void;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const INTRO_QUICK_REPLIES = [
  "Hi! Nice to meet you, I'm ready to begin.",
  "Hello, let's start the interview.",
] as const;

const NATURAL_VOICE_PRIORITY = [
  "microsoft ava online (natural)",
  "microsoft aria online (natural)",
  "microsoft andrew online (natural)",
  "microsoft jenny online (natural)",
  "google us english",
  "samantha",
  "microsoft zira",
] as const;

function selectConsistentNaturalVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  for (const target of NATURAL_VOICE_PRIORITY) {
    const exact = voices.find((v) => v.name.toLowerCase() === target);
    if (exact) return exact;
    const partial = voices.find((v) => v.name.toLowerCase().includes(target));
    if (partial) return partial;
  }

  const naturalEnglish = voices.find(
    (v) =>
      v.lang.toLowerCase().startsWith("en") &&
      v.name.toLowerCase().includes("natural")
  );
  if (naturalEnglish) return naturalEnglish;

  const nonRoboticEnUs = voices.find((v) => {
    const lowerName = v.name.toLowerCase();
    return (
      v.lang.toLowerCase().startsWith("en-us") &&
      !lowerName.includes("david") &&
      !lowerName.includes("mark")
    );
  });
  if (nonRoboticEnUs) return nonRoboticEnUs;

  const enUs = voices.find((v) => v.lang.toLowerCase().startsWith("en-us"));
  if (enUs) return enUs;

  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) ?? null;
}

function InlineMiniWaveform({ level }: { level: number }) {
  const factors = [0.45, 0.85, 1.0, 0.75, 0.5];
  const clamped = Math.min(1, Math.max(0.15, level * 2.2));
  return (
    <span className="inline-flex h-4 items-center gap-0.5" aria-hidden="true">
      {factors.map((f, idx) => (
        <span
          key={idx}
          className="w-0.5 rounded-full bg-white transition-[height] duration-75"
          style={{
            height: `${Math.max(4, Math.round(clamped * f * 15))}px`,
          }}
        />
      ))}
    </span>
  );
}

export function InterrogationArena({
  config,
  onExitToLobby,
}: InterrogationArenaProps) {
  const prefersReducedMotion = useReducedMotion();
  const [status, setStatus] = React.useState<ArenaStatus>("connecting");
  const [stage, setStage] = React.useState<VoiceSessionStage>("intro");
  const [sessionInit, setSessionInit] =
    React.useState<VoiceSessionInitPayload | null>(null);
  const [activePrompt, setActivePrompt] = React.useState<string>("");
  const [revealedWordCount, setRevealedWordCount] = React.useState<number>(0);
  const [questionIndex, setQuestionIndex] = React.useState<number>(1);
  const [totalQuestions, setTotalQuestions] = React.useState<number>(
    config.totalQuestions
  );
  const [activeSkill, setActiveSkill] = React.useState<string>(
    config.preferredSkill ?? "Skill Probe"
  );
  const [activeProject, setActiveProject] = React.useState<string | null>(null);
  const [attemptNumber, setAttemptNumber] = React.useState<number>(1);
  const [remainingSeconds, setRemainingSeconds] = React.useState<number>(
    config.durationMinutes * 60
  );
  const [transcript, setTranscript] = React.useState<TranscriptEntry[]>([]);
  const [finalResult, setFinalResult] =
    React.useState<VoiceTurnResultPayload | null>(null);
  const [fatalError, setFatalError] = React.useState<string | null>(null);
  const [isPolicyRejected, setIsPolicyRejected] = React.useState(false);
  const [resolvedSessionMode, setResolvedSessionMode] =
    React.useState<InterviewSessionMode>(config.sessionMode);
  const [resolvedPolicyName, setResolvedPolicyName] = React.useState<
    string | undefined
  >(config.policyName);
  const [turnError, setTurnError] = React.useState<string | null>(null);
  const [degradedNotice, setDegradedNotice] = React.useState<string | null>(null);
  const [isGeneratingVoice, setIsGeneratingVoice] = React.useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = React.useState(false);
  const [isOvertime, setIsOvertime] = React.useState(false);
  const [showTextComposer, setShowTextComposer] = React.useState(false);
  const [showTranscriptDrawer, setShowTranscriptDrawer] = React.useState(false);
  const [confirmEndCall, setConfirmEndCall] = React.useState(false);
  const [textAnswer, setTextAnswer] = React.useState("");
  const [reconnectNonce, setReconnectNonce] = React.useState(0);
  const [cameraInitAttempted, setCameraInitAttempted] = React.useState(false);
  const [cameraVerifiedForReport, setCameraVerifiedForReport] =
    React.useState(false);
  const [isWsOpen, setIsWsOpen] = React.useState(false);
  const [activeWarning, setActiveWarning] =
    React.useState<ProctorWarningPayload | null>(null);
  const [strikeProgress, setStrikeProgress] = React.useState<{
    strike: number;
    maxStrikes: number;
  } | null>(null);
  const [terminationData, setTerminationData] =
    React.useState<SessionTerminatedPayload | null>(null);
  const [isLocalTtsSpeaking, setIsLocalTtsSpeaking] = React.useState(false);
  const [localOutputLevel, setLocalOutputLevel] = React.useState(0);

  const wsRef = React.useRef<WebSocket | null>(null);
  const mountedRef = React.useRef<boolean>(true);
  const statusRef = React.useRef<ArenaStatus>("connecting");
  const stageRef = React.useRef<VoiceSessionStage>("intro");
  const sessionModeRef = React.useRef<VoiceSessionMode>("text_fallback");
  const isRecordingAnswerRef = React.useRef<boolean>(false);
  const isOvertimeRef = React.useRef<boolean>(false);
  const timerPausedRef = React.useRef<boolean>(true);
  const timeUpSentRef = React.useRef<boolean>(false);
  const attemptRef = React.useRef<number>(1);
  const questionIndexRef = React.useRef<number>(1);
  const finishSentRef = React.useRef<boolean>(false);
  const transcriptEndRef = React.useRef<HTMLDivElement | null>(null);
  const dictationBaseTextRef = React.useRef<string>("");
  const candidateVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const isOutputMutedRef = React.useRef<boolean>(false);
  const activePromptRef = React.useRef<string>("");
  const ttsPlaybackTokenRef = React.useRef<number>(0);
  const activeTurnIdRef = React.useRef<number>(0);
  const lastPlayedTurnKeyRef = React.useRef<string>("");
  const cancelActivePlaybackRef = React.useRef<(() => void) | null>(null);
  const lockedSpeechVoiceRef = React.useRef<SpeechSynthesisVoice | null>(null);
  const htmlAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const htmlAudioObjectUrlRef = React.useRef<string | null>(null);
  const speakingPulseIntervalRef = React.useRef<number | null>(null);
  const speechSafetyTimerRef = React.useRef<number | null>(null);
  const pendingAudioTimeoutRef = React.useRef<number | null>(null);
  const lastTtsClipRef = React.useRef<{
    audioB64: string;
    mimeType: string;
    promptText: string;
    spokenText: string;
  } | null>(null);
  const replayPendingForTextRef = React.useRef<string | null>(null);

  const {
    stream: cameraStream,
    isCameraReady,
    cameraError,
    isCameraBlocked,
    tabSwitchCount,
    startCamera,
    stopCamera,
    resetIntegrity,
  } = useCameraProctor({
    isMonitoringIntegrity:
      stage === "questioning" &&
      status !== "complete" &&
      status !== "terminated" &&
      status !== "error",
  });

  const isProctorEnabled =
    isWsOpen &&
    (status === "active" || status === "evaluating") &&
    !terminationData;

  const handleProctorEvent = React.useCallback((event: ProctorEventPayload) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return;
    }
    if (statusRef.current === "terminated" || statusRef.current === "complete") {
      return;
    }
    console.debug("[Proctor] Sending proctor_event over WebSocket:", event);
    ws.send(JSON.stringify({ type: "proctor_event", ...event }));
  }, []);

  const {
    status: proctorStatus,
    framesProcessed: proctorFramesProcessed,
    faceCount: proctorFaceCount,
    phoneDetected: proctorPhoneDetected,
    lastError: proctorLastError,
  } = useMalpracticeProctor({
    videoRef: candidateVideoRef,
    stream: cameraStream,
    enabled: isProctorEnabled,
    onEvent: handleProctorEvent,
  });

  // Auto-dismiss live proctor warning banner after max(grace_seconds, 8) seconds
  React.useEffect(() => {
    if (!activeWarning) return;
    const timeoutMs = Math.max(activeWarning.grace_seconds || 0, 8) * 1000;
    const timer = window.setTimeout(() => {
      setActiveWarning((prev) => (prev === activeWarning ? null : prev));
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [activeWarning]);

  const startCameraRef = React.useRef(startCamera);
  const stopCameraRef = React.useRef(stopCamera);
  const cameraHealthyRef = React.useRef(false);

  React.useEffect(() => {
    startCameraRef.current = startCamera;
    stopCameraRef.current = stopCamera;
  }, [startCamera, stopCamera]);

  React.useEffect(() => {
    cameraHealthyRef.current = isCameraReady && !isCameraBlocked;
  }, [isCameraReady, isCameraBlocked]);

  const releaseCandidateVideo = React.useCallback(() => {
    const videoEl = candidateVideoRef.current;
    if (!videoEl) return;
    try {
      videoEl.pause();
    } catch {
      // ignore pause errors
    }
    if (videoEl.srcObject !== null) {
      videoEl.srcObject = null;
    }
  }, []);

  // Acquire compulsory camera stream on mount and clean up on unmount
  React.useEffect(() => {
    let active = true;
    void startCameraRef.current().finally(() => {
      if (active) {
        setCameraInitAttempted(true);
      }
    });
    return () => {
      active = false;
      releaseCandidateVideo();
      stopCameraRef.current();
    };
  }, [releaseCandidateVideo]);

  // Attach live webcam stream to candidate video tile without resetting readyState on turn transitions
  React.useEffect(() => {
    const videoEl = candidateVideoRef.current;
    if (!videoEl) return;
    if (cameraStream) {
      if (videoEl.srcObject !== cameraStream) {
        videoEl.srcObject = cameraStream;
      }
      if (videoEl.paused) {
        void videoEl.play().catch(() => {});
      }
    } else {
      releaseCandidateVideo();
    }
  }, [cameraStream, releaseCandidateVideo, status]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    statusRef.current = status;
  }, [status]);

  React.useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  React.useEffect(() => {
    attemptRef.current = attemptNumber;
  }, [attemptNumber]);

  React.useEffect(() => {
    questionIndexRef.current = questionIndex;
  }, [questionIndex]);

  const {
    isCapturing,
    isMuted,
    isOutputMuted,
    isAiSpeaking,
    isDictating,
    supportsDictation,
    isRecordingAnswer,
    recordingSeconds,
    recordingError,
    micError,
    inputLevel,
    outputLevel,
    startCapture,
    stopCapture,
    toggleMute,
    toggleOutputMute,
    setOutputMuted,
    stopSpeaking,
    startDictation,
    stopDictation,
    startAnswerRecording,
    stopAnswerRecording,
    cancelAnswerRecording,
    unlockAudio,
    enqueuePcm24kBase64,
    interruptPlayback,
  } = useVoiceAudio({
    onPcmChunk: (buffer) => {
      if (
        sessionModeRef.current !== "gemini_live" ||
        isRecordingAnswerRef.current
      ) {
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(buffer);
      }
    },
  });

  React.useEffect(() => {
    isRecordingAnswerRef.current = isRecordingAnswer;
  }, [isRecordingAnswer]);

  React.useEffect(() => {
    isOutputMutedRef.current = isOutputMuted;
  }, [isOutputMuted]);

  React.useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const lockNaturalVoice = () => {
      if (lockedSpeechVoiceRef.current) return;
      const picked = selectConsistentNaturalVoice(
        window.speechSynthesis.getVoices()
      );
      if (picked) {
        lockedSpeechVoiceRef.current = picked;
      }
    };
    lockNaturalVoice();
    window.speechSynthesis.addEventListener("voiceschanged", lockNaturalVoice);
    return () => {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        lockNaturalVoice
      );
    };
  }, []);

  const resolveConsistentNaturalVoice = React.useCallback(async (): Promise<
    SpeechSynthesisVoice | null
  > => {
    if (lockedSpeechVoiceRef.current) {
      return lockedSpeechVoiceRef.current;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return null;
    }
    let voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) {
      voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          window.speechSynthesis.removeEventListener(
            "voiceschanged",
            onVoicesChanged
          );
          resolve(window.speechSynthesis.getVoices());
        };
        const onVoicesChanged = () => {
          if (window.speechSynthesis.getVoices().length > 0) {
            finish();
          }
        };
        const timer = window.setTimeout(finish, 250);
        window.speechSynthesis.addEventListener(
          "voiceschanged",
          onVoicesChanged
        );
      });
    }
    if (lockedSpeechVoiceRef.current) {
      return lockedSpeechVoiceRef.current;
    }
    const picked = selectConsistentNaturalVoice(voices);
    if (picked) {
      lockedSpeechVoiceRef.current = picked;
    }
    return picked;
  }, []);

  const startCaptureRef = React.useRef(startCapture);
  const stopCaptureRef = React.useRef(stopCapture);
  const enqueuePcmRef = React.useRef(enqueuePcm24kBase64);
  const interruptPlaybackRef = React.useRef(interruptPlayback);
  const stopSpeakingRef = React.useRef(stopSpeaking);
  const stopDictationRef = React.useRef(stopDictation);
  const cancelRecordingRef = React.useRef(cancelAnswerRecording);

  React.useEffect(() => {
    startCaptureRef.current = startCapture;
    stopCaptureRef.current = stopCapture;
    enqueuePcmRef.current = enqueuePcm24kBase64;
    interruptPlaybackRef.current = interruptPlayback;
    stopSpeakingRef.current = stopSpeaking;
    stopDictationRef.current = stopDictation;
    cancelRecordingRef.current = cancelAnswerRecording;
  }, [
    startCapture,
    stopCapture,
    enqueuePcm24kBase64,
    interruptPlayback,
    stopSpeaking,
    stopDictation,
    cancelAnswerRecording,
  ]);

  const clearTtsTimers = React.useCallback(() => {
    if (typeof window === "undefined") return;
    if (speakingPulseIntervalRef.current !== null) {
      window.clearInterval(speakingPulseIntervalRef.current);
      speakingPulseIntervalRef.current = null;
    }
    if (speechSafetyTimerRef.current !== null) {
      window.clearTimeout(speechSafetyTimerRef.current);
      speechSafetyTimerRef.current = null;
    }
    if (pendingAudioTimeoutRef.current !== null) {
      window.clearTimeout(pendingAudioTimeoutRef.current);
      pendingAudioTimeoutRef.current = null;
    }
  }, []);

  const startSpeakingPulse = React.useCallback((token: number) => {
    if (typeof window === "undefined") return;
    if (speakingPulseIntervalRef.current !== null) {
      window.clearInterval(speakingPulseIntervalRef.current);
    }
    speakingPulseIntervalRef.current = window.setInterval(() => {
      if (ttsPlaybackTokenRef.current !== token) {
        if (speakingPulseIntervalRef.current !== null) {
          window.clearInterval(speakingPulseIntervalRef.current);
          speakingPulseIntervalRef.current = null;
        }
        return;
      }
      setLocalOutputLevel(
        0.24 + 0.18 * Math.abs(Math.sin(performance.now() * 0.0085))
      );
    }, 120);
  }, []);

  const stopLocalAudioPlayback = React.useCallback(() => {
    const cancelActive = cancelActivePlaybackRef.current;
    cancelActivePlaybackRef.current = null;
    if (cancelActive) {
      cancelActive();
    }
    ttsPlaybackTokenRef.current += 1;
    clearTtsTimers();

    const audioEl = htmlAudioRef.current;
    htmlAudioRef.current = null;
    if (audioEl) {
      audioEl.onended = null;
      audioEl.onerror = null;
      audioEl.onloadedmetadata = null;
      audioEl.onplay = null;
      audioEl.onplaying = null;
      audioEl.ontimeupdate = null;
      try {
        audioEl.pause();
        audioEl.src = "";
      } catch {
        // ignore HTMLAudio cleanup errors
      }
    }

    if (htmlAudioObjectUrlRef.current) {
      URL.revokeObjectURL(htmlAudioObjectUrlRef.current);
      htmlAudioObjectUrlRef.current = null;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        if (
          window.speechSynthesis.speaking ||
          window.speechSynthesis.pending
        ) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore synthesis cancel errors
      }
    }

    setIsLocalTtsSpeaking(false);
    setLocalOutputLevel(0);
  }, [clearTtsTimers]);

  const playBrowserSpeechFallback = React.useCallback(
    (text: string, hasTtsAudio = false) => {
      const normalized = text.trim();
      if (!normalized || isOutputMutedRef.current) {
        setIsGeneratingVoice(false);
        return;
      }
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        setIsGeneratingVoice(false);
        setRevealedWordCount(normalized.split(/\s+/).length);
        console.info("[InterviewAudio]", {
          turn: activeTurnIdRef.current,
          path: "speech_synth",
          hasTtsAudio,
          sampleRate: null,
          durationSec: null,
          bytes: null,
          audio: { duration: null, playbackRate: null },
          utterance: { rate: null },
          elapsedMs: 0,
          playError: "speechSynthesis unavailable",
        });
        return;
      }

      stopLocalAudioPlayback();
      const token = ttsPlaybackTokenRef.current;
      const promptWordCount = normalized.split(/\s+/).length;
      const fallbackStartedAt = performance.now();
      let cancelled = false;
      cancelActivePlaybackRef.current = () => {
        cancelled = true;
      };
      setIsGeneratingVoice(true);

      void resolveConsistentNaturalVoice().then((preferredVoice) => {
        if (
          cancelled ||
          ttsPlaybackTokenRef.current !== token ||
          isOutputMutedRef.current
        ) {
          return;
        }

        const utterance = new SpeechSynthesisUtterance(normalized);
        utterance.lang = preferredVoice?.lang || "en-US";
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        const startedAt = performance.now();
        setIsGeneratingVoice(false);
        setIsLocalTtsSpeaking(true);
        setRevealedWordCount(0);
        startSpeakingPulse(token);

        const finishSpeech = (playError: string | null = null) => {
          if (cancelled || ttsPlaybackTokenRef.current !== token) return;
          if (cancelActivePlaybackRef.current) {
            cancelActivePlaybackRef.current = null;
          }
          clearTtsTimers();
          setIsLocalTtsSpeaking(false);
          setLocalOutputLevel(0);
          setRevealedWordCount(promptWordCount);
          console.info("[InterviewAudio]", {
            turn: activeTurnIdRef.current,
            path: "speech_synth",
            hasTtsAudio,
            sampleRate: null,
            durationSec: null,
            bytes: null,
            audio: { duration: null, playbackRate: null },
            utterance: { rate: utterance.rate },
            elapsedMs: Math.round(performance.now() - startedAt),
            playError,
          });
        };

        utterance.onend = () => finishSpeech();
        utterance.onerror = (event) => finishSpeech(event.error);
        utterance.onboundary = (event) => {
          if (cancelled || ttsPlaybackTokenRef.current !== token) return;
          if (event.name !== "word") return;
          const wordsBeforeBoundary = normalized
            .slice(0, event.charIndex)
            .trim()
            .split(/\s+/)
            .filter(Boolean).length;
          setRevealedWordCount(
            Math.min(
              Math.max(0, promptWordCount - 1),
              wordsBeforeBoundary + 1
            )
          );
        };

        const estimatedMs = Math.max(15000, normalized.length * 140);
        speechSafetyTimerRef.current = window.setTimeout(() => {
          if (
            !window.speechSynthesis.speaking &&
            !window.speechSynthesis.pending
          ) {
            finishSpeech();
          }
        }, estimatedMs);

        try {
          window.speechSynthesis.speak(utterance);
        } catch (error) {
          finishSpeech(error instanceof Error ? error.message : String(error));
        }
      }).catch((error: unknown) => {
        if (cancelled || ttsPlaybackTokenRef.current !== token) return;
        setIsGeneratingVoice(false);
        setRevealedWordCount(promptWordCount);
        console.info("[InterviewAudio]", {
          turn: activeTurnIdRef.current,
          path: "speech_synth",
          hasTtsAudio,
          sampleRate: null,
          durationSec: null,
          bytes: null,
          audio: { duration: null, playbackRate: null },
          utterance: { rate: null },
          elapsedMs: Math.round(performance.now() - fallbackStartedAt),
          playError: error instanceof Error ? error.message : String(error),
        });
      });
    },
    [
      clearTtsTimers,
      resolveConsistentNaturalVoice,
      startSpeakingPulse,
      stopLocalAudioPlayback,
    ]
  );

  const playEdgeTtsAudio = React.useCallback(
    (
      audioB64: string,
      mimeType: string,
      promptText: string,
      spokenText?: string
    ) => {
      const cleanMime =
        (mimeType || "audio/mpeg").split(";")[0].trim() || "audio/mpeg";
      const resolvedSpoken =
        spokenText && spokenText.trim() ? spokenText.trim() : promptText.trim();
      lastTtsClipRef.current = {
        audioB64,
        mimeType: cleanMime,
        promptText,
        spokenText: resolvedSpoken,
      };

      if (isOutputMutedRef.current || typeof window === "undefined") {
        setIsGeneratingVoice(false);
        return;
      }

      stopLocalAudioPlayback();
      const token = ttsPlaybackTokenRef.current;
      let cancelled = false;

      let srcUrl: string;
      let createdObjectUrl: string | null = null;
      let audioBytes = 0;
      try {
        const binary = window.atob(audioB64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        audioBytes = bytes.byteLength;
        const blob = new Blob([bytes], { type: cleanMime });
        createdObjectUrl = URL.createObjectURL(blob);
        srcUrl = createdObjectUrl;
      } catch (error) {
        setIsGeneratingVoice(false);
        console.info("[InterviewAudio]", {
          turn: activeTurnIdRef.current,
          path: "edge_mp3",
          hasTtsAudio: true,
          sampleRate: null,
          durationSec: null,
          bytes: null,
          audio: { duration: null, playbackRate: null },
          utterance: { rate: null },
          elapsedMs: 0,
          playError: error instanceof Error ? error.message : String(error),
        });
        playBrowserSpeechFallback(resolvedSpoken, true);
        return;
      }

      const audioEl = new Audio(srcUrl);
      audioEl.defaultPlaybackRate = 1.0;
      audioEl.playbackRate = 1.0;
      htmlAudioRef.current = audioEl;
      htmlAudioObjectUrlRef.current = createdObjectUrl;
      const promptWordCount = promptText.trim()
        ? promptText.trim().split(/\s+/).length
        : 0;
      const startedAt = performance.now();
      setIsGeneratingVoice(true);

      cancelActivePlaybackRef.current = () => {
        cancelled = true;
      };

      const finishPlayback = (
        playError: string | null = null,
        revealAllWords = true
      ) => {
        if (cancelled || ttsPlaybackTokenRef.current !== token) return;
        cancelActivePlaybackRef.current = null;
        clearTtsTimers();
        if (revealAllWords) {
          setRevealedWordCount(promptWordCount);
        }
        if (htmlAudioRef.current === audioEl) {
          htmlAudioRef.current = null;
        }
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.onloadedmetadata = null;
        audioEl.onplay = null;
        audioEl.onplaying = null;
        audioEl.ontimeupdate = null;
        if (
          htmlAudioObjectUrlRef.current === createdObjectUrl &&
          createdObjectUrl
        ) {
          URL.revokeObjectURL(createdObjectUrl);
          htmlAudioObjectUrlRef.current = null;
        }
        setIsGeneratingVoice(false);
        setIsLocalTtsSpeaking(false);
        setLocalOutputLevel(0);
        const duration = audioEl.duration;
        console.info("[InterviewAudio]", {
          turn: activeTurnIdRef.current,
          path: "edge_mp3",
          hasTtsAudio: true,
          sampleRate: null,
          durationSec:
            Number.isFinite(duration) && duration > 0 ? duration : null,
          bytes: audioBytes,
          audio: {
            duration,
            playbackRate: audioEl.playbackRate,
          },
          utterance: { rate: null },
          elapsedMs: Math.round(performance.now() - startedAt),
          playError,
        });
      };

      const enforceRateAndStartOrb = () => {
        if (
          cancelled ||
          ttsPlaybackTokenRef.current !== token ||
          htmlAudioRef.current !== audioEl
        ) {
          return;
        }
        if (audioEl.defaultPlaybackRate !== 1.0) {
          audioEl.defaultPlaybackRate = 1.0;
        }
        if (audioEl.playbackRate !== 1.0) {
          audioEl.playbackRate = 1.0;
        }
      };

      const markPlaying = () => {
        enforceRateAndStartOrb();
        if (
          cancelled ||
          ttsPlaybackTokenRef.current !== token ||
          htmlAudioRef.current !== audioEl
        ) {
          return;
        }
        setIsGeneratingVoice(false);
        setIsLocalTtsSpeaking(true);
        startSpeakingPulse(token);
      };

      const fallbackAfterPlaybackFailure = (playError: string) => {
        if (cancelled || ttsPlaybackTokenRef.current !== token) return;
        finishPlayback(playError, false);
        playBrowserSpeechFallback(resolvedSpoken, true);
      };

      const revealFromPlaybackProgress = () => {
        const duration = audioEl.duration;
        const currentTime = audioEl.currentTime;
        if (
          promptWordCount === 0 ||
          !Number.isFinite(duration) ||
          duration <= 0 ||
          !Number.isFinite(currentTime) ||
          currentTime <= 0
        ) {
          return;
        }
        const progress = Math.min(1, currentTime / duration);
        setRevealedWordCount(
          Math.min(
            Math.max(0, promptWordCount - 1),
            Math.max(1, Math.floor(progress * promptWordCount))
          )
        );
      };

      audioEl.onloadedmetadata = enforceRateAndStartOrb;
      audioEl.onplay = markPlaying;
      audioEl.onplaying = markPlaying;
      audioEl.ontimeupdate = revealFromPlaybackProgress;
      audioEl.onended = () => finishPlayback();
      audioEl.onerror = () => {
        fallbackAfterPlaybackFailure(
          audioEl.error?.message || "HTMLAudioElement playback error"
        );
      };

      void audioEl
        .play()
        .then(() => {
          markPlaying();
        })
        .catch((error: unknown) => {
          if (
            cancelled ||
            ttsPlaybackTokenRef.current !== token
          ) {
            return;
          }
          fallbackAfterPlaybackFailure(
            error instanceof Error ? error.message : String(error)
          );
        });
    },
    [
      clearTtsTimers,
      playBrowserSpeechFallback,
      startSpeakingPulse,
      stopLocalAudioPlayback,
    ]
  );

  const beginQuestionPromptTurn = React.useCallback(
    (promptText: string) => {
      stopLocalAudioPlayback();
      stopSpeakingRef.current();
      interruptPlaybackRef.current();
      activeTurnIdRef.current += 1;
      lastPlayedTurnKeyRef.current = "";
      replayPendingForTextRef.current = null;
      activePromptRef.current = promptText;
      setActivePrompt(promptText);
      setRevealedWordCount(
        isOutputMutedRef.current
          ? promptText.trim().split(/\s+/).filter(Boolean).length
          : 0
      );
    },
    [stopLocalAudioPlayback]
  );

  const beginQuestionPromptTurnRef = React.useRef(beginQuestionPromptTurn);
  const playEdgeTtsAudioRef = React.useRef(playEdgeTtsAudio);
  const playBrowserSpeechFallbackRef = React.useRef(playBrowserSpeechFallback);
  const stopLocalAudioPlaybackRef = React.useRef(stopLocalAudioPlayback);

  React.useEffect(() => {
    beginQuestionPromptTurnRef.current = beginQuestionPromptTurn;
    playEdgeTtsAudioRef.current = playEdgeTtsAudio;
    playBrowserSpeechFallbackRef.current = playBrowserSpeechFallback;
    stopLocalAudioPlaybackRef.current = stopLocalAudioPlayback;
  }, [
    beginQuestionPromptTurn,
    playEdgeTtsAudio,
    playBrowserSpeechFallback,
    stopLocalAudioPlayback,
  ]);

  React.useEffect(() => {
    unlockAudio();
  }, [unlockAudio]);

  // Guarantee hardware tracks, video srcObject, WebSockets, and audio close on unmount or tab close
  React.useEffect(() => {
    const teardownAllHardware = () => {
      releaseCandidateVideo();
      cancelRecordingRef.current();
      stopLocalAudioPlaybackRef.current();
      stopSpeakingRef.current();
      stopDictationRef.current();
      stopCaptureRef.current();
      interruptPlaybackRef.current();
      stopCameraRef.current();
      releaseAllInterviewHardware();
      const activeWs = wsRef.current;
      if (activeWs) {
        wsRef.current = null;
        try {
          if (
            activeWs.readyState === WebSocket.OPEN ||
            activeWs.readyState === WebSocket.CONNECTING
          ) {
            activeWs.close(1000);
          }
        } catch {
          // ignore ws close errors
        }
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", teardownAllHardware);
      window.addEventListener("beforeunload", teardownAllHardware);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", teardownAllHardware);
        window.removeEventListener("beforeunload", teardownAllHardware);
      }
      teardownAllHardware();
    };
  }, [releaseCandidateVideo]);

  // Auto-scroll transcript drawer when open and new entries arrive
  React.useEffect(() => {
    if (!showTranscriptDrawer) return;
    transcriptEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [transcript, showTranscriptDrawer, prefersReducedMotion]);

  const effectiveIsAiSpeaking = isAiSpeaking || isLocalTtsSpeaking;
  const effectiveOutputLevel = Math.max(outputLevel, localOutputLevel);
  const visiblePrompt = activePrompt
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, revealedWordCount)
    .join(" ");

  const cameraHealthy = isCameraReady && !isCameraBlocked;
  const cameraEnforcedBlock = cameraInitAttempted && !cameraHealthy;

  const isTimerPaused =
    stage !== "questioning" ||
    status !== "active" ||
    isTranscribingVoice ||
    effectiveIsAiSpeaking ||
    isGeneratingVoice ||
    !cameraHealthy;

  React.useEffect(() => {
    timerPausedRef.current = isTimerPaused;
  }, [isTimerPaused]);

  React.useEffect(() => {
    isOvertimeRef.current = isOvertime;
    if (isOvertime && stage === "questioning" && !timeUpSentRef.current) {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        timeUpSentRef.current = true;
        ws.send(JSON.stringify({ type: "time_up" }));
      }
    }
  }, [isOvertime, stage]);

  // 1s interval while questioning; pauses during intro, AI speech, STT, evaluation, or camera block
  React.useEffect(() => {
    if (stage !== "questioning") {
      return;
    }
    const timer = window.setInterval(() => {
      if (timerPausedRef.current) return;
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setIsOvertime(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // WebSocket lifecycle + 12s ping keepalive + synchronized audio/question delivery
  React.useEffect(() => {
    let cancelled = false;
    let intentionalClose = false;
    let lastSyncedAudioText: string | null = null;
    finishSentRef.current = false;
    timeUpSentRef.current = false;

    const wsUrl = getInterviewWsUrl(
      config.candidateId,
      {
        interview_type: config.interviewType,
        enable_live_audio: config.enableLiveAudio,
        force_trap: config.forceTrap,
        preferred_skill: config.preferredSkill,
        total_questions: config.totalQuestions,
        duration_minutes: config.durationMinutes,
        session_mode: config.sessionMode,
      },
      config.sessionMode
    );

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const isCurrentSocket = () =>
      mountedRef.current && !cancelled && wsRef.current === ws;

    const playTtsForTurn = (
      promptText: string,
      attached:
        | {
            audio_b64?: string;
            mime_type?: string;
            text?: string;
          }
        | null
        | undefined,
      hasTtsField: boolean
    ) => {
      const turnKey = `${activeTurnIdRef.current}:${promptText}`;
      if (lastPlayedTurnKeyRef.current === turnKey) {
        return;
      }

      if (attached?.audio_b64) {
        lastPlayedTurnKeyRef.current = turnKey;
        lastSyncedAudioText = attached.text ?? null;
        playEdgeTtsAudioRef.current(
          attached.audio_b64,
          attached.mime_type || "audio/mpeg",
          promptText,
          attached.text
        );
        return;
      }
      if (hasTtsField) {
        lastPlayedTurnKeyRef.current = turnKey;
        lastSyncedAudioText = null;
        setIsGeneratingVoice(false);
        if (!isOutputMutedRef.current) {
          playBrowserSpeechFallbackRef.current(promptText);
        }
        return;
      }

      if (isOutputMutedRef.current) {
        lastPlayedTurnKeyRef.current = turnKey;
        setIsGeneratingVoice(false);
      } else {
        setIsGeneratingVoice(true);
        if (pendingAudioTimeoutRef.current !== null) {
          window.clearTimeout(pendingAudioTimeoutRef.current);
        }
        const expectedTurnId = activeTurnIdRef.current;
        pendingAudioTimeoutRef.current = window.setTimeout(() => {
          pendingAudioTimeoutRef.current = null;
          if (
            isCurrentSocket() &&
            activeTurnIdRef.current === expectedTurnId &&
            activePromptRef.current === promptText &&
            lastPlayedTurnKeyRef.current !== turnKey
          ) {
            lastPlayedTurnKeyRef.current = turnKey;
            setIsGeneratingVoice(false);
            playBrowserSpeechFallbackRef.current(promptText);
          }
        }, 4500);
      }
    };

    const pingInterval = window.setInterval(() => {
      if (isCurrentSocket() && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ping" }));
      }
    }, 12000);

    ws.onopen = () => {
      if (!isCurrentSocket()) return;
      setIsWsOpen(true);
    };

    ws.onmessage = (event) => {
      if (!isCurrentSocket() || typeof event.data !== "string") return;
      let rawMsg: {
        type: string;
        state?: string;
        tts_audio?: {
          audio_b64?: string;
          mime_type?: string;
          text?: string;
        } | null;
      };
      try {
        rawMsg = JSON.parse(event.data) as typeof rawMsg;
      } catch {
        return;
      }

      if (rawMsg.type === "pong" || rawMsg.type === "heartbeat") {
        return;
      }

      if (rawMsg.type === "status") {
        if (rawMsg.state === "preparing_audio") {
          setIsGeneratingVoice(true);
        }
        return;
      }

      const msg = rawMsg as unknown as VoiceWsServerEvent;

      if (msg.type === "session_init") {
        const init = msg.payload;
        const initStage: VoiceSessionStage = init.stage ?? "intro";
        const hasTtsField = "tts_audio" in rawMsg;
        sessionModeRef.current = init.mode;
        timeUpSentRef.current = false;
        isOvertimeRef.current = false;
        setIsOvertime(false);
        setSessionInit(init);
        setStage(initStage);
        setDegradedNotice(null);
        setTurnError(null);
        setIsPolicyRejected(false);
        if (init.session_mode) {
          setResolvedSessionMode(init.session_mode);
        }
        if (init.policy_name) {
          setResolvedPolicyName(init.policy_name);
        }
        setQuestionIndex(init.question_index ?? 1);
        setTotalQuestions(init.total_questions ?? config.totalQuestions);
        setRemainingSeconds(
          init.session_duration_seconds ?? config.durationMinutes * 60
        );
        setStatus("active");

        let initialPromptText: string;
        if (initStage === "intro") {
          const greeting =
            init.greeting_text ||
            `Hello ${init.candidate_name}, welcome to Fennec AI. Whenever you are ready, say hello to begin.`;
          initialPromptText = greeting;
          beginQuestionPromptTurnRef.current(greeting);
          setActiveSkill(init.target_skill || "Introductory Briefing");
          setActiveProject(null);
          setAttemptNumber(1);
          setTranscript([
            {
              id: `intro-${Date.now()}`,
              speaker: "interrogator",
              label: "FENNEC AI · INTRODUCTION",
              text: greeting,
              attempt: 1,
            },
          ]);
        } else {
          initialPromptText = init.question_text;
          beginQuestionPromptTurnRef.current(init.question_text);
          setActiveSkill(init.target_skill);
          setActiveProject(init.target_project ?? null);
          setAttemptNumber(init.attempt_number);
          setTranscript([
            {
              id: `init-q-${Date.now()}`,
              speaker: "interrogator",
              label: `FENNEC AI · Q${init.question_index ?? 1}`,
              text: init.question_text,
              attempt: init.attempt_number,
            },
          ]);
        }
        playTtsForTurn(initialPromptText, rawMsg.tts_audio, hasTtsField);

        if (init.mode === "gemini_live") {
          void startCaptureRef.current();
        }
        return;
      }

      if (msg.type === "question_started") {
        const q1 = msg.payload;
        const hasTtsField = "tts_audio" in rawMsg;
        setStage("questioning");
        setTurnError(null);
        setIsTranscribingVoice(false);
        setQuestionIndex(q1.question_index);
        setTotalQuestions(q1.total_questions);
        setActiveSkill(q1.target_skill);
        setActiveProject(q1.target_project ?? null);
        setAttemptNumber(q1.attempt_number ?? 1);
        setRemainingSeconds(q1.session_duration_seconds);
        beginQuestionPromptTurnRef.current(q1.question_text);
        setStatus("active");
        setTranscript((prev) => [
          ...prev.map((entry) =>
            entry.streaming ? { ...entry, streaming: false } : entry
          ),
          {
            id: `intro-ack-${Date.now()}`,
            speaker: "system",
            label: "BRIEFING COMPLETE · TIMER STARTED",
            text: q1.acknowledgment_text,
            attempt: 1,
          },
          {
            id: `q1-${Date.now()}`,
            speaker: "interrogator",
            label: `FENNEC AI · Q${q1.question_index}`,
            text: q1.question_text,
            attempt: q1.attempt_number ?? 1,
          },
        ]);
        playTtsForTurn(q1.question_text, rawMsg.tts_audio, hasTtsField);
        return;
      }

      if (msg.type === "mode_degraded") {
        sessionModeRef.current = "text_fallback";
        setSessionInit((prev) =>
          prev ? { ...prev, mode: "text_fallback" } : prev
        );
        stopCaptureRef.current();
        const notice =
          "Switched to resilient voice-assisted text mode — session continues uninterrupted";
        setDegradedNotice(notice);
        setTranscript((prev) => [
          ...prev,
          {
            id: `degraded-${Date.now()}`,
            speaker: "system",
            label: "CHANNEL AUTO-DEGRADED",
            text: notice,
            attempt: attemptRef.current,
          },
        ]);
        return;
      }

      if (msg.type === "voice_transcribed") {
        const spokenText = msg.text.trim();
        setIsTranscribingVoice(false);
        if (spokenText) {
          const att = attemptRef.current;
          const providerLabel = msg.provider.toUpperCase();
          setTranscript((prev) => [
            ...prev.map((entry) =>
              entry.streaming ? { ...entry, streaming: false } : entry
            ),
            {
              id: `voice-tx-${Date.now()}-${prev.length}`,
              speaker: "candidate",
              label:
                stageRef.current === "intro"
                  ? `YOU (VOICE · ${providerLabel}) · INTRO`
                  : `YOU (VOICE · ${providerLabel}) · Q${questionIndexRef.current}`,
              text: spokenText,
              attempt: att,
            },
          ]);
        }
        return;
      }

      if (msg.type === "tts_audio") {
        if (lastSyncedAudioText !== null && msg.text === lastSyncedAudioText) {
          lastSyncedAudioText = null;
          return;
        }
        lastSyncedAudioText = null;
        if (pendingAudioTimeoutRef.current !== null) {
          window.clearTimeout(pendingAudioTimeoutRef.current);
          pendingAudioTimeoutRef.current = null;
        }
        const targetText = activePromptRef.current || msg.text || "";
        const isReplay =
          replayPendingForTextRef.current === msg.text ||
          replayPendingForTextRef.current === targetText;
        replayPendingForTextRef.current = null;
        const turnKey = `${activeTurnIdRef.current}:${targetText}`;
        if (!isReplay && lastPlayedTurnKeyRef.current === turnKey) {
          return;
        }
        lastPlayedTurnKeyRef.current = turnKey;

        if (msg.audio_b64) {
          playEdgeTtsAudioRef.current(
            msg.audio_b64,
            msg.mime_type || "audio/mpeg",
            targetText,
            msg.text
          );
        } else {
          setIsGeneratingVoice(false);
          if (!isOutputMutedRef.current) {
            playBrowserSpeechFallbackRef.current(targetText);
          }
        }
        return;
      }

      if (msg.type === "audio_chunk") {
        return;
      }

      if (msg.type === "input_transcript") {
        const text = msg.text.trim();
        if (!text) return;
        const att = attemptRef.current;
        setTranscript((prev) => {
          const last = prev[prev.length - 1];
          if (
            last &&
            last.speaker === "candidate" &&
            last.streaming &&
            last.attempt === att
          ) {
            return [
              ...prev.slice(0, -1),
              { ...last, text: `${last.text} ${text}`.trim() },
            ];
          }
          return [
            ...prev,
            {
              id: `in-${Date.now()}-${prev.length}`,
              speaker: "candidate",
              label:
                stageRef.current === "intro"
                  ? "YOU (VOICE) · INTRO"
                  : `YOU (VOICE) · Q${questionIndexRef.current}`,
              text,
              attempt: att,
              streaming: true,
            },
          ];
        });
        return;
      }

      if (msg.type === "output_transcript") {
        return;
      }

      if (msg.type === "turn_complete") {
        setTranscript((prev) =>
          prev.map((entry) =>
            entry.streaming ? { ...entry, streaming: false } : entry
          )
        );
        return;
      }

      if (msg.type === "turn_result") {
        const result = msg.payload;
        setTurnError(null);
        setIsTranscribingVoice(false);
        setTranscript((prev) =>
          prev.map((entry) =>
            entry.streaming ? { ...entry, streaming: false } : entry
          )
        );

        if (result.verdict === "FOLLOW_UP" && !result.is_session_complete) {
          const hasTtsField = "tts_audio" in rawMsg;
          const nextPromptText =
            result.follow_up_question ||
            "Clarify the exact architectural trade-off and failure modes of your claim.";
          setAttemptNumber(2);
          beginQuestionPromptTurnRef.current(nextPromptText);
          setStatus("active");
          setTranscript((prev) => [
            ...prev,
            {
              id: `followup-${Date.now()}`,
              speaker: "interrogator",
              label: `FENNEC AI · Q${questionIndexRef.current}`,
              text: nextPromptText,
              attempt: 2,
            },
          ]);
          playTtsForTurn(nextPromptText, rawMsg.tts_audio, hasTtsField);
          return;
        }

        if (
          result.question_completed &&
          !result.is_session_complete &&
          result.next_question
        ) {
          const nq = result.next_question;
          const hasTtsField = "tts_audio" in rawMsg;
          setQuestionIndex(nq.question_index);
          setTotalQuestions(nq.total_questions);
          setActiveSkill(nq.target_skill);
          setActiveProject(nq.target_project ?? null);
          beginQuestionPromptTurnRef.current(nq.question_text);
          setAttemptNumber(1);
          setStatus("active");
          setTranscript((prev) => [
            ...prev,
            {
              id: `milestone-${Date.now()}`,
              speaker: "system",
              label: "SESSION MILESTONE",
              text: `Answer logged · Advancing to Question ${nq.question_index} of ${nq.total_questions}`,
              attempt: 1,
            },
            {
              id: `next-q-${Date.now()}-${nq.question_index}`,
              speaker: "interrogator",
              label: `FENNEC AI · Q${nq.question_index}`,
              text: nq.question_text,
              attempt: 1,
            },
          ]);
          playTtsForTurn(nq.question_text, rawMsg.tts_audio, hasTtsField);
          return;
        }

        if (result.is_session_complete) {
          if (result.session_mode) {
            setResolvedSessionMode(result.session_mode);
          }
          if (result.policy_name) {
            setResolvedPolicyName(result.policy_name);
          }
          setCameraVerifiedForReport(cameraHealthyRef.current);
          setStage("complete");
          setFinalResult(result);
          setStatus("complete");
          setIsGeneratingVoice(false);
          setIsTranscribingVoice(false);
          cancelRecordingRef.current();
          stopLocalAudioPlaybackRef.current();
          stopSpeakingRef.current();
          stopDictationRef.current();
          stopCaptureRef.current();
          interruptPlaybackRef.current();
          releaseCandidateVideo();
          stopCameraRef.current();
          releaseAllInterviewHardware();
        }
        return;
      }

      if (msg.type === "proctor_ack") {
        return;
      }

      if (msg.type === "proctor_warning") {
        setActiveWarning(msg);
        setStrikeProgress({
          strike: msg.strike,
          maxStrikes: msg.max_strikes,
        });
        return;
      }

      if (msg.type === "session_terminated") {
        intentionalClose = true;
        statusRef.current = "terminated";
        setIsWsOpen(false);
        setActiveWarning(null);
        setStrikeProgress({
          strike: msg.strike,
          maxStrikes: msg.max_strikes,
        });
        setTerminationData(msg);
        setStage("complete");
        setStatus("terminated");
        setIsGeneratingVoice(false);
        setIsTranscribingVoice(false);
        cancelRecordingRef.current();
        stopLocalAudioPlaybackRef.current();
        stopSpeakingRef.current();
        stopDictationRef.current();
        stopCaptureRef.current();
        interruptPlaybackRef.current();
        releaseCandidateVideo();
        stopCameraRef.current();
        releaseAllInterviewHardware();
        return;
      }

      if (msg.type === "session_complete") {
        intentionalClose = true;
        statusRef.current = "complete";
        setIsWsOpen(false);
        setActiveWarning(null);
        if (msg.payload.session_mode) {
          setResolvedSessionMode(msg.payload.session_mode);
        }
        if (msg.payload.policy_name) {
          setResolvedPolicyName(msg.payload.policy_name);
        }
        setCameraVerifiedForReport(cameraHealthyRef.current);
        setStage("complete");
        setFinalResult(msg.payload);
        setStatus("complete");
        setIsGeneratingVoice(false);
        setIsTranscribingVoice(false);
        cancelRecordingRef.current();
        stopLocalAudioPlaybackRef.current();
        stopSpeakingRef.current();
        stopDictationRef.current();
        stopCaptureRef.current();
        interruptPlaybackRef.current();
        releaseCandidateVideo();
        stopCameraRef.current();
        releaseAllInterviewHardware();
        return;
      }

      if (msg.type === "error") {
        setIsGeneratingVoice(false);
        setIsTranscribingVoice(false);
        if (
          msg.code !== 403 &&
          ws.readyState === WebSocket.OPEN &&
          (statusRef.current === "active" || statusRef.current === "evaluating")
        ) {
          setTurnError(msg.message);
          setStatus("active");
        } else {
          setIsWsOpen(false);
          setIsPolicyRejected(msg.code === 403);
          setFatalError(msg.message);
          setStatus("error");
          cancelRecordingRef.current();
          stopLocalAudioPlaybackRef.current();
          stopSpeakingRef.current();
          stopDictationRef.current();
          stopCaptureRef.current();
        }
      }
    };

    ws.onerror = () => {
      if (!isCurrentSocket() || intentionalClose) return;
      setIsWsOpen(false);
      setFatalError(
        "WebSocket connection interrupted. Ensure the Fennec AI backend is running."
      );
      setStatus("error");
      setIsGeneratingVoice(false);
      stopLocalAudioPlaybackRef.current();
      stopSpeakingRef.current();
      stopDictationRef.current();
      stopCaptureRef.current();
    };

    ws.onclose = (event) => {
      if (!isCurrentSocket() || intentionalClose) return;
      setIsWsOpen(false);
      if (
        statusRef.current !== "complete" &&
        statusRef.current !== "terminated" &&
        statusRef.current !== "error"
      ) {
        setFatalError(
          event.reason
            ? `Interrogation channel closed: ${event.reason}`
            : `Interrogation channel closed unexpectedly (code ${event.code}).`
        );
        setStatus("error");
      }
      setIsGeneratingVoice(false);
      stopLocalAudioPlaybackRef.current();
      stopSpeakingRef.current();
      stopDictationRef.current();
      stopCaptureRef.current();
    };

    return () => {
      cancelled = true;
      intentionalClose = true;
      setIsWsOpen(false);
      window.clearInterval(pingInterval);
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN) {
        ws.onopen = null;
        ws.close(1000);
      } else if (ws.readyState === WebSocket.CONNECTING) {
        ws.onopen = () => {
          ws.close(1000);
        };
      } else {
        ws.onopen = null;
      }
      cancelRecordingRef.current();
      stopLocalAudioPlaybackRef.current();
      stopSpeakingRef.current();
      stopDictationRef.current();
      stopCaptureRef.current();
      interruptPlaybackRef.current();
    };
  }, [config, reconnectNonce, releaseCandidateVideo]);

  const canSubmitAnswer =
    status === "active" &&
    cameraHealthy &&
    !effectiveIsAiSpeaking &&
    !isGeneratingVoice;

  const handleStartVoiceRecording = async () => {
    if (!canSubmitAnswer) return;
    unlockAudio();
    stopLocalAudioPlayback();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setTurnError(null);
    await startAnswerRecording();
  };

  const handleStopAndSubmitVoice = async () => {
    unlockAudio();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !cameraHealthy) {
      cancelAnswerRecording();
      return;
    }

    setTurnError(null);
    const recorded = await stopAnswerRecording();
    if (!recorded) {
      return;
    }

    setIsTranscribingVoice(true);
    setStatus("evaluating");
    ws.send(
      JSON.stringify({
        type: "voice_answer",
        audio_b64: recorded.audioB64,
        mime_type: recorded.mimeType,
        time_expired: isOvertimeRef.current,
      })
    );
  };

  const sendIntroReply = (greetingText?: string) => {
    if (!canSubmitAnswer || stage !== "intro") return;
    unlockAudio();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const trimmed = greetingText?.trim() ?? "";
    setTurnError(null);
    setStatus("evaluating");
    stopLocalAudioPlayback();
    stopSpeaking();
    stopDictation();
    interruptPlayback();

    if (trimmed) {
      setTranscript((prev) => [
        ...prev.map((entry) =>
          entry.streaming ? { ...entry, streaming: false } : entry
        ),
        {
          id: `intro-reply-${Date.now()}`,
          speaker: "candidate",
          label: "YOU · INTRO",
          text: trimmed,
          attempt: 1,
        },
      ]);
      ws.send(JSON.stringify({ type: "intro_reply", text: trimmed }));
      setTextAnswer("");
    } else {
      ws.send(JSON.stringify({ type: "intro_reply" }));
    }
  };

  const handleFinishSpeaking = () => {
    if (!canSubmitAnswer) return;
    unlockAudio();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setTurnError(null);
    setStatus("evaluating");
    stopLocalAudioPlayback();
    stopSpeaking();
    stopDictation();
    interruptPlayback();
    if (stage === "intro") {
      ws.send(JSON.stringify({ type: "intro_reply" }));
      return;
    }
    ws.send(
      JSON.stringify({ type: "end_turn", time_expired: isOvertimeRef.current })
    );
  };

  const handleSubmitTextAnswer = (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    if (!canSubmitAnswer) return;
    unlockAudio();
    const trimmed = textAnswer.trim();
    if (stage === "intro") {
      if (!trimmed) return;
      sendIntroReply(trimmed);
      return;
    }

    const ws = wsRef.current;
    if (!trimmed || !ws || ws.readyState !== WebSocket.OPEN) {
      return;
    }

    setTurnError(null);
    setStatus("evaluating");
    stopLocalAudioPlayback();
    stopSpeaking();
    stopDictation();
    interruptPlayback();

    const att = attemptNumber;
    setTranscript((prev) => [
      ...prev.map((entry) =>
        entry.streaming ? { ...entry, streaming: false } : entry
      ),
      {
        id: `txt-${Date.now()}`,
        speaker: "candidate",
        label: `YOU (TEXT) · Q${questionIndexRef.current}`,
        text: trimmed,
        attempt: att,
      },
    ]);

    ws.send(
      JSON.stringify({
        type: "text_answer",
        text: trimmed,
        time_expired: isOvertimeRef.current,
      })
    );
    setTextAnswer("");
  };

  const handleToggleDictation = () => {
    unlockAudio();
    if (isDictating) {
      stopDictation();
      return;
    }
    dictationBaseTextRef.current = textAnswer.trim();
    startDictation((spoken) => {
      const base = dictationBaseTextRef.current;
      setTextAnswer(base ? `${base} ${spoken}` : spoken);
    });
  };

  const handleToggleOutputMute = () => {
    unlockAudio();
    const nextMuted = !isOutputMutedRef.current;
    isOutputMutedRef.current = nextMuted;
    toggleOutputMute();
    if (nextMuted) {
      stopLocalAudioPlayback();
      setIsGeneratingVoice(false);
      setRevealedWordCount(
        activePromptRef.current.trim().split(/\s+/).filter(Boolean).length
      );
    }
  };

  const handleReplayPrompt = async () => {
    const prompt = activePromptRef.current || activePrompt;
    if (!prompt.trim()) return;
    unlockAudio();
    if (isOutputMuted) {
      isOutputMutedRef.current = false;
      setOutputMuted(false);
    }

    const cached = lastTtsClipRef.current;
    if (cached && cached.audioB64 && cached.promptText === prompt) {
      playEdgeTtsAudio(
        cached.audioB64,
        cached.mimeType,
        prompt,
        cached.spokenText
      );
      return;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      replayPendingForTextRef.current = prompt;
      setIsGeneratingVoice(true);
      ws.send(JSON.stringify({ type: "replay_audio", text: prompt }));
      return;
    }

    playBrowserSpeechFallback(prompt);
  };

  const handleFinishAndEvaluate = () => {
    const ws = wsRef.current;
    if (
      !ws ||
      ws.readyState !== WebSocket.OPEN ||
      finishSentRef.current ||
      (status !== "active" && status !== "evaluating")
    ) {
      return;
    }
    finishSentRef.current = true;
    setConfirmEndCall(false);
    setTurnError(null);
    setIsGeneratingVoice(false);
    setIsTranscribingVoice(false);
    setStatus("evaluating");
    cancelAnswerRecording();
    stopLocalAudioPlayback();
    stopSpeaking();
    stopDictation();
    stopCapture();
    interruptPlayback();
    releaseCandidateVideo();
    stopCamera();
    releaseAllInterviewHardware();
    ws.send(JSON.stringify({ type: "finish_session" }));
  };

  const handleTerminate = () => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "end_session" }));
      ws.close(1000);
    } else if (ws && ws.readyState === WebSocket.CONNECTING) {
      ws.close(1000);
    }
    setConfirmEndCall(false);
    setIsGeneratingVoice(false);
    cancelAnswerRecording();
    stopLocalAudioPlayback();
    stopSpeaking();
    stopDictation();
    stopCapture();
    interruptPlayback();
    releaseCandidateVideo();
    stopCamera();
    releaseAllInterviewHardware();
    onExitToLobby();
  };

  const isLiveVoice = sessionInit?.mode === "gemini_live";
  const textComposerExpanded = showTextComposer || Boolean(recordingError);

  const orbState: AiVoiceOrbState = effectiveIsAiSpeaking
    ? "speaking"
    : isRecordingAnswer || (isLiveVoice && isCapturing && !isMuted && inputLevel > 0.04)
    ? "listening"
    : status === "evaluating" || isTranscribingVoice || isGeneratingVoice
    ? "processing"
    : "idle";

  const orbStatusCaption =
    orbState === "speaking"
      ? "Speaking..."
      : orbState === "listening"
      ? "Listening..."
      : orbState === "processing"
      ? isTranscribingVoice
        ? "Transcribing & evaluating..."
        : isGeneratingVoice
        ? "Interviewer is thinking..."
        : "Evaluating response..."
      : "Waiting for your response";

  const latestCandidateEntry = React.useMemo(() => {
    for (let i = transcript.length - 1; i >= 0; i--) {
      if (transcript[i].speaker === "candidate") {
        return transcript[i];
      }
    }
    return null;
  }, [transcript]);

  if (status === "connecting") {
    return (
      <section
        aria-label="Connecting to Live Interview Studio"
        className="saas-card space-y-4 p-6"
      >
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div className="flex items-center gap-2.5">
            <Loader2
              className="h-4 w-4 animate-spin text-purple"
              strokeWidth={2}
            />
            <span className="font-mono text-xs font-semibold uppercase tracking-[0.08em] text-primary">
              CONNECTING TO LIVE VIDEO &amp; VOICE STUDIO...
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              releaseCandidateVideo();
              stopLocalAudioPlayback();
              stopCamera();
              releaseAllInterviewHardware();
              onExitToLobby();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 py-1.5 font-mono text-[11px] font-semibold text-secondary hover:text-primary"
          >
            <ArrowLeft className="h-3 w-3" strokeWidth={1.75} />
            <span>Cancel</span>
          </button>
        </div>
        <LoadingSkeleton variant="card" rows={4} className="border-0 p-0" />
      </section>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-4">
        <ErrorBanner
          title={
            isPolicyRejected
              ? "Session Blocked by Recruiter Audit Policy"
              : "Interrogation Channel Interrupted"
          }
          message={
            fatalError ||
            "Lost connection to the Fennec AI interview engine."
          }
          onRetry={
            isPolicyRejected
              ? () => {
                  releaseCandidateVideo();
                  stopLocalAudioPlayback();
                  stopCamera();
                  releaseAllInterviewHardware();
                  onExitToLobby("official");
                }
              : () => {
                  finishSentRef.current = false;
                  sessionModeRef.current = "text_fallback";
                  setStatus("connecting");
                  setStage("intro");
                  setSessionInit(null);
                  stopLocalAudioPlayback();
                  activePromptRef.current = "";
                  lastTtsClipRef.current = null;
                  lastPlayedTurnKeyRef.current = "";
                  replayPendingForTextRef.current = null;
                  setActivePrompt("");
                  setQuestionIndex(1);
                  setTotalQuestions(config.totalQuestions);
                  setActiveSkill(config.preferredSkill ?? "Skill Probe");
                  setActiveProject(null);
                  setAttemptNumber(1);
                  setRemainingSeconds(config.durationMinutes * 60);
                  setTranscript([]);
                  setFinalResult(null);
                  setFatalError(null);
                  setIsPolicyRejected(false);
                  setTurnError(null);
                  setDegradedNotice(null);
                  setIsOvertime(false);
                  isOvertimeRef.current = false;
                  timeUpSentRef.current = false;
                  setIsGeneratingVoice(false);
                  setIsTranscribingVoice(false);
                  setShowTextComposer(false);
                  setTextAnswer("");
                  setActiveWarning(null);
                  setStrikeProgress(null);
                  setTerminationData(null);
                  resetIntegrity();
                  void startCamera();
                  setReconnectNonce((n) => n + 1);
                }
          }
          retryLabel={
            isPolicyRejected ? "Return to Green Room" : "Reconnect Session"
          }
        />
        <div>
          <button
            type="button"
            onClick={() => {
              releaseCandidateVideo();
              stopLocalAudioPlayback();
              stopCamera();
              releaseAllInterviewHardware();
              onExitToLobby(isPolicyRejected ? "official" : undefined);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-elevated px-4 py-2 font-mono text-xs font-semibold text-primary hover:border-purple/35"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
            <span>Return to Pre-Call Green Room</span>
          </button>
        </div>
      </div>
    );
  }

  if (status === "terminated" && terminationData) {
    return (
      <section
        role="alert"
        aria-label="Session Terminated for Malpractice"
        className="saas-card overflow-hidden border-2 border-[#EF4444] bg-elevated shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EF4444]/30 bg-[#FEF2F2] px-6 py-4 text-[#991B1B]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#EF4444] text-white shadow-sm">
              <ShieldAlert className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#DC2626]">
                SESSION TERMINATED · MALPRACTICE DETECTED
              </p>
              <h2 className="font-display text-lg font-bold text-[#7F1D1D]">
                Interview Terminated for Malpractice
              </h2>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EF4444]/40 bg-white px-3 py-1 font-mono text-xs font-bold text-[#991B1B] tabular-nums">
            <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" strokeWidth={2.2} />
            <span>
              Strikes: {terminationData.strike}/{terminationData.max_strikes}
            </span>
          </span>
        </div>

        <div className="space-y-4 p-6">
          <div className="space-y-2 rounded-xl border border-hairline bg-surface p-4">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
              TERMINATION REASON · {terminationData.code}
            </div>
            <p className="text-sm font-semibold text-primary">
              {terminationData.reason}
            </p>
            <p className="text-xs leading-relaxed text-secondary">
              {terminationData.message}
            </p>
          </div>

          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              terminationData.reported_to_recruiter
                ? "border-[#EF4444]/35 bg-[#FEF2F2] text-[#991B1B]"
                : "border-claim/40 bg-claim/10 text-primary"
            }`}
          >
            {terminationData.reported_to_recruiter
              ? "This official session has been locked and the malpractice report has been submitted to the recruiter."
              : "Practice Warm-Up terminated to demonstrate proctoring enforcement. No official records were affected."}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/student"
              onClick={() => {
                releaseCandidateVideo();
                stopLocalAudioPlayback();
                stopCamera();
                releaseAllInterviewHardware();
              }}
              className="saas-btn-orange inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Return to Proof Portfolio</span>
            </Link>

            {!terminationData.reported_to_recruiter ? (
              <button
                type="button"
                onClick={() => {
                  releaseCandidateVideo();
                  stopLocalAudioPlayback();
                  stopCamera();
                  releaseAllInterviewHardware();
                  onExitToLobby("practice");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-4 py-2.5 font-mono text-xs font-semibold text-primary hover:border-purple/40"
              >
                <RotateCcw className="h-3.5 w-3.5 text-purple" strokeWidth={1.85} />
                <span>Return to Pre-Call Green Room</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  if (status === "complete" && finalResult) {
    const completedMode = finalResult.session_mode ?? resolvedSessionMode;
    const completedPolicy = finalResult.policy_name ?? resolvedPolicyName;
    return (
      <div className="space-y-6">
        <TrapRevealCard
          candidateId={config.candidateId}
          candidateName={sessionInit?.candidate_name ?? config.candidateName}
          targetSkill={
            sessionInit?.target_skill ??
            config.preferredSkill ??
            "Technical Claim"
          }
          result={finalResult}
          sessionMode={completedMode}
          policyName={completedPolicy}
          cameraVerified={cameraVerifiedForReport}
          tabSwitchCount={tabSwitchCount}
          onRunAnother={() => {
            releaseCandidateVideo();
            stopLocalAudioPlayback();
            stopCamera();
            releaseAllInterviewHardware();
            onExitToLobby(completedMode);
          }}
          onLaunchOfficial={() => {
            releaseCandidateVideo();
            stopLocalAudioPlayback();
            stopCamera();
            releaseAllInterviewHardware();
            onExitToLobby("official");
          }}
        />

        {transcript.length > 0 ? (
          <details className="saas-card overflow-hidden">
            <summary className="cursor-pointer px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-secondary hover:text-primary">
              Inspect Archived Session Transcript ({transcript.length} entries)
            </summary>
            <div className="divide-y divide-hairline border-t border-hairline px-5 py-2">
              {transcript.map((entry) => (
                <div key={entry.id} className="py-3">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
                    {entry.label}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-primary">
                    {entry.text}
                  </p>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    );
  }

  const isProctorFlowing =
    proctorStatus === "active" && proctorFramesProcessed > 0;

  const candidateSpeakingRing =
    isRecordingAnswer || (isLiveVoice && isCapturing && !isMuted && inputLevel > 0.05);

  return (
    <div className="relative space-y-5">
      {/* Top Obsidian Studio Status Header */}
      <section
        aria-label="Live Interview Studio Telemetry"
        className="obsidian-studio-banner flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#261E38] bg-[#0B0714] px-4 py-3 text-white shadow-lg sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#FF7139]/40 bg-[#FF5C1C]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#FFB08E]">
            <span className="h-2 w-2 rounded-full bg-[#FF5C1C] animate-pulse" />
            <span>
              {stage === "intro" ? "INTRODUCTION" : "LIVE INTERVIEW"}
            </span>
          </span>

          {resolvedSessionMode === "practice" ? (
            <span
              title={resolvedPolicyName}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-amber-200"
            >
              <FlaskConical className="h-3.5 w-3.5" strokeWidth={2} />
              <span>PRACTICE · UNSCORED</span>
            </span>
          ) : (
            <span
              title={resolvedPolicyName}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/35 bg-[#6D28D9]/25 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#DDD6FE]"
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              <span>OFFICIAL AUDIT</span>
            </span>
          )}

          <span className="rounded-full border border-white/[0.12] bg-white/[0.07] px-3 py-1 font-mono text-[11px] font-semibold text-white tabular-nums">
            {stage === "intro"
              ? `Intro · ${totalQuestions} Questions`
              : `Question ${questionIndex} of ${totalQuestions}`}
          </span>

          <span
            aria-label="Session countdown timer"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold tabular-nums ${
              stage === "intro"
                ? "border-white/[0.10] bg-white/[0.05] text-[#B8B0C8]"
                : isOvertime
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : remainingSeconds < 45
                ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                : remainingSeconds < 120
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-white/[0.12] bg-white/[0.07] text-white"
            }`}
          >
            <Clock className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{formatCountdown(remainingSeconds)}</span>
            {stage === "intro" || isTimerPaused ? (
              <span className="text-[9px] uppercase tracking-wider">
                {isOvertime ? "OVERTIME" : "PAUSED"}
              </span>
            ) : isOvertime ? (
              <span className="text-[9px] uppercase tracking-wider">
                OVERTIME
              </span>
            ) : null}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {strikeProgress ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-950/80 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-200 tabular-nums">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400" strokeWidth={2.2} />
              <span>
                Warnings: {strikeProgress.strike}/{strikeProgress.maxStrikes}
              </span>
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider ${
              cameraHealthy
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                : "border-rose-400/45 bg-rose-500/15 text-rose-200"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
            <span>
              {isCameraBlocked
                ? "Camera Covered"
                : cameraHealthy
                ? "Camera Verified"
                : "Camera Required"}
            </span>
          </span>

          <button
            type="button"
            disabled={!activePrompt.trim()}
            onClick={() => void handleReplayPrompt()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white transition-colors hover:border-[#A78BFA]/50 hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3 w-3 text-[#C4B5FD]" strokeWidth={2} />
            <span>Replay Question</span>
          </button>

          <button
            type="button"
            onClick={handleToggleOutputMute}
            aria-pressed={isOutputMuted}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
              isOutputMuted
                ? "border-amber-400/45 bg-amber-500/15 text-amber-200"
                : "border-white/[0.14] bg-white/[0.07] text-white hover:border-[#A78BFA]/50 hover:bg-white/[0.12]"
            }`}
          >
            {isOutputMuted ? (
              <>
                <VolumeX className="h-3 w-3" strokeWidth={2} />
                <span>Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3 w-3 text-emerald-400" strokeWidth={2} />
                <span>Audio On</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Non-blocking Soft Overtime Banner */}
      {isOvertime && stage === "questioning" ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-claim/50 bg-claim/10 px-4 py-2.5 font-mono text-xs text-primary"
        >
          <span className="font-bold text-claim">
            TIME UP · COMPLETE THIS FINAL QUESTION
          </span>
          <span className="text-[11px] text-secondary">
            Submit your current answer to finalize your evaluation cleanly.
          </span>
        </div>
      ) : null}

      {/* Non-blocking Live Degradation Notice */}
      {degradedNotice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-claim/40 bg-surface px-4 py-2.5 font-mono text-[11px] text-primary"
        >
          <span>{degradedNotice}</span>
          <span className="rounded-full border border-hairline bg-elevated px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-muted">
            VOICE + TEXT ASSISTED
          </span>
        </div>
      ) : null}

      {/* Live Malpractice Warning Banner (pinned at top of viewport) */}
      {activeWarning ? (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed top-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 rounded-xl border-2 border-[#EF4444] bg-[#FEF2F2] p-4 text-[#991B1B] shadow-2xl"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EF4444] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  <AlertTriangle className="h-3 w-3" strokeWidth={2.25} />
                  <span>
                    MALPRACTICE WARNING · STRIKE {activeWarning.strike} OF{" "}
                    {activeWarning.max_strikes}
                  </span>
                </span>
                {activeWarning.device_label ? (
                  <span className="rounded-full border border-[#EF4444]/40 bg-white/80 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#991B1B]">
                    {activeWarning.device_label}
                  </span>
                ) : null}
              </div>
              <p className="text-sm font-semibold leading-snug text-[#7F1D1D]">
                {activeWarning.message}
              </p>
              <p className="text-xs text-[#991B1B]/90">
                Resolve immediately — repeated violations will terminate the session and report to the recruiter.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveWarning(null)}
              className="inline-flex items-center gap-1 rounded-full border border-[#EF4444]/40 bg-white px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <X className="h-3 w-3" strokeWidth={2} />
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Dual-Tile Studio Stage (Responsive 2-Column on Desktop / Stacked on Mobile) */}
      <div className="relative grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left/Main Tile: Fennec AI Interviewer Orb */}
        <section
          aria-label="Fennec AI Interviewer"
          className="obsidian-studio-banner relative flex min-h-[320px] flex-col items-center justify-between overflow-hidden rounded-2xl border border-[#261E38] bg-[#0B0714] p-6 text-white shadow-xl lg:col-span-7 lg:min-h-[370px]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#6D28D9]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 rounded-full bg-[#FF5C1C]/20 blur-3xl"
          />

          <div className="relative z-10 flex w-full items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
              <FennecLogo
                size={18}
                showWordmark
                showAiTag
                className="text-white"
              />
            </span>

            <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E9E2F8]">
              {config.interviewType}
            </span>
          </div>

          <div className="relative z-10 my-4 flex flex-col items-center">
            <AiVoiceOrb
              state={orbState}
              inputLevel={inputLevel}
              outputLevel={effectiveOutputLevel}
            />
          </div>

          <div className="relative z-10 flex w-full items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#2D194D]/90 px-3.5 py-1.5 text-xs font-medium text-[#E9E2F8]">
              {orbState === "processing" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF7139]" />
              ) : (
                <span
                  className={`h-2 w-2 rounded-full ${
                    orbState === "speaking"
                      ? "bg-[#FF7139] animate-pulse"
                      : orbState === "listening"
                      ? "bg-emerald-400 animate-pulse"
                      : "bg-[#A78BFA]"
                  }`}
                />
              )}
              <span>{orbStatusCaption}</span>
            </span>

            {isLiveVoice && isCapturing ? (
              <button
                type="button"
                disabled={status === "evaluating" || isRecordingAnswer}
                onClick={toggleMute}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10px] font-semibold transition-colors ${
                  isMuted
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                }`}
              >
                {isMuted ? (
                  <>
                    <MicOff className="h-3 w-3" />
                    <span>Live Uplink Muted</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3 w-3" />
                    <span>Live Uplink On</span>
                  </>
                )}
              </button>
            ) : null}
          </div>
        </section>

        {/* Right Tile: Candidate Live Mirrored Webcam */}
        <section
          aria-label="Candidate Live Webcam"
          className={`relative min-h-[300px] overflow-hidden rounded-2xl border bg-[#0B0714] shadow-xl transition-all lg:col-span-5 lg:min-h-[370px] ${
            candidateSpeakingRing
              ? "border-emerald-400 ring-4 ring-emerald-400/35"
              : "border-[#261E38]"
          }`}
        >
          <video
            ref={candidateVideoRef}
            autoPlay
            playsInline
            muted
            className={
              cameraStream
                ? "h-full w-full scale-x-[-1] object-cover"
                : "hidden"
            }
          />
          {!cameraStream ? (
            <div className="flex h-full min-h-[300px] w-full flex-col items-center justify-center p-6 text-center text-white">
              <CameraOff className="h-10 w-10 text-[#FF7139]" strokeWidth={1.75} />
              <p className="mt-3 font-display text-sm font-semibold">
                Waiting for camera feed...
              </p>
            </div>
          ) : null}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#211138]/80 via-transparent to-[#211138]/30" />

          {/* Top-left AI Proctor Status Pill */}
          <div
            title={
              proctorStatus === "unavailable"
                ? proctorLastError || "MediaPipe offline — tab & window focus monitoring active"
                : proctorLastError || undefined
            }
            className={`absolute left-3.5 top-3.5 flex select-none items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md ${
              proctorStatus === "unavailable"
                ? "border-slate-400/35 bg-slate-900/80 text-slate-200"
                : isProctorFlowing
                ? proctorPhoneDetected
                  ? "border-rose-400/60 bg-rose-950/80 text-rose-200"
                  : "border-emerald-400/40 bg-emerald-950/75 text-emerald-200"
                : "border-amber-400/50 bg-amber-950/80 text-amber-200"
            }`}
          >
            <Eye
              className={`h-3 w-3 ${
                proctorStatus === "unavailable"
                  ? "text-slate-300"
                  : isProctorFlowing
                  ? proctorPhoneDetected
                    ? "text-rose-400"
                    : "text-emerald-400"
                  : "text-amber-400"
              }`}
              strokeWidth={2}
            />
            <span>
              {proctorStatus === "unavailable"
                ? "Proctor Offline"
                : isProctorFlowing
                ? `AI Proctor Active · ${proctorFaceCount} ${
                    proctorFaceCount === 1 ? "Face" : "Faces"
                  }${proctorPhoneDetected ? " · Device!" : ""}`
                : "AI Proctor Waiting..."}
            </span>
          </div>

          {/* Top-right Live CAM ON Indicator */}
          <div className="pointer-events-none absolute right-3.5 top-3.5 flex items-center gap-1.5 rounded-full border border-white/20 bg-[#211138]/80 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
            <span
              className={`h-2 w-2 rounded-full ${
                cameraHealthy ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            <span>{cameraHealthy ? "CAM ON" : "CAM OFF"}</span>
          </div>

          {/* Bottom-left Candidate Name Tag */}
          <div className="pointer-events-none absolute bottom-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#211138]/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
              <Camera className="h-3.5 w-3.5 text-emerald-400" />
              <span className="truncate max-w-[190px]">
                {sessionInit?.candidate_name ?? config.candidateName}
              </span>
            </span>

            {candidateSpeakingRing ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-white shadow-sm">
                <InlineMiniWaveform level={inputLevel} />
                <span>Speaking</span>
              </span>
            ) : null}
          </div>
        </section>

        {/* Compulsory Camera Enforcement Blocking Overlay */}
        {cameraEnforcedBlock ? (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="camera-block-title"
            className="absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-[#211138]/92 p-6 text-center text-white backdrop-blur-md"
          >
            <div className="max-w-md space-y-4 rounded-2xl border border-[#4C2A80] bg-[#2D194D] p-6 shadow-2xl">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF5C1C]/20 text-[#FF7139]">
                <ShieldAlert className="h-6 w-6" strokeWidth={2} />
              </div>
              <h3
                id="camera-block-title"
                className="font-display text-xl font-bold text-white"
              >
                Camera Required to Continue
              </h3>
              <p className="text-xs leading-relaxed text-[#D4CBE8]">
                {isCameraBlocked
                  ? "Your camera lens appears covered or completely dark. Uncover your webcam and restore normal lighting to resume the interview."
                  : cameraError ||
                    "Your webcam stream was disconnected or revoked. Timer is paused until live video resumes."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="saas-btn-orange px-5 py-2.5 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reconnect Camera</span>
                </button>
                <button
                  type="button"
                  onClick={handleTerminate}
                  className="rounded-full border border-[#4C2A80] bg-[#211138] px-4 py-2.5 text-xs font-semibold text-[#D4CBE8] hover:text-white"
                >
                  Exit to Lobby
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Live Captions & Active Prompt Card */}
      <section
        aria-label={
          stage === "intro"
            ? "Introductory Briefing Prompt"
            : "Active Interview Question"
        }
        className="saas-card space-y-4 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-purple/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-purple">
              {activeSkill}
            </span>
            {activeProject ? (
              <span className="font-mono text-[11px] text-muted">
                · {activeProject}
              </span>
            ) : null}
          </div>

          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
            {stage === "intro" ? "BRIEFING GREETING" : "ACTIVE PROMPT"}
          </span>
        </div>

        <AnimatePresence mode="wait">
          <motion.blockquote
            key={`${stage}-${questionIndex}-${attemptNumber}-${activePrompt}`}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.18,
              ease: "easeOut",
            }}
            className="min-h-[4.5rem] font-display text-xl font-bold leading-snug tracking-tight text-primary sm:text-2xl"
          >
            &ldquo;{visiblePrompt}&rdquo;
          </motion.blockquote>
        </AnimatePresence>

        {/* Latest Recognized Spoken / Typed Answer Caption */}
        {latestCandidateEntry ? (
          <div className="rounded-xl border border-hairline bg-surface px-4 py-3">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-verified">
              Latest Captured Response · {latestCandidateEntry.label}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              {latestCandidateEntry.text}
            </p>
          </div>
        ) : null}

        {/* Warm Quick-Reply Bar during Intro Stage */}
        {stage === "intro" ? (
          <div className="space-y-2 border-t border-hairline pt-3.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              QUICK GREETING REPLIES
            </div>
            <div className="flex flex-wrap gap-2">
              {INTRO_QUICK_REPLIES.map((replyText) => (
                <button
                  key={replyText}
                  type="button"
                  disabled={!canSubmitAnswer || isRecordingAnswer}
                  onClick={() => sendIntroReply(replyText)}
                  className="rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-left text-xs font-medium text-primary transition-colors hover:border-purple/40 hover:bg-purple/5 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  &ldquo;{replyText}&rdquo;
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Optional Live Uplink Submit Button when Gemini Live is active */}
        {isLiveVoice ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
            <span className="text-xs text-muted">
              Using continuous live uplink? Click when finished speaking:
            </span>
            <button
              type="button"
              disabled={!canSubmitAnswer || isRecordingAnswer}
              onClick={handleFinishSpeaking}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 py-1.5 font-mono text-[11px] font-semibold text-primary hover:border-purple/40 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5 text-verified" strokeWidth={2} />
              <span>
                {stage === "intro" ? "Finish Live Greeting" : "Submit Live Turn"}
              </span>
            </button>
          </div>
        ) : null}

        {micError && isLiveVoice ? (
          <div className="rounded-xl border border-claim/40 bg-claim/8 px-3.5 py-2.5 font-mono text-[11px] text-claim">
            {micError}
          </div>
        ) : null}
        {recordingError ? (
          <div
            role="alert"
            className="rounded-xl border border-claim/40 bg-claim/8 px-3.5 py-2.5 font-mono text-[11px] text-claim"
          >
            {recordingError}
          </div>
        ) : null}
        {turnError ? (
          <div
            role="alert"
            className="rounded-xl border border-flag/40 bg-flag/8 px-3.5 py-2.5 font-mono text-[11px] text-flag"
          >
            {turnError}
          </div>
        ) : null}
      </section>

      {/* Expandable Type Answer Console above Dock */}
      <AnimatePresence>
        {textComposerExpanded ? (
          <motion.form
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            onSubmit={handleSubmitTextAnswer}
            className="saas-card space-y-3 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="interview-text-answer"
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-purple"
              >
                {stage === "intro" ? "Typed Greeting Reply" : "Typed Response"}
              </label>
              <div className="flex items-center gap-2">
                {!isLiveVoice && supportsDictation ? (
                  <button
                    type="button"
                    disabled={!canSubmitAnswer || isRecordingAnswer}
                    onClick={handleToggleDictation}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors disabled:opacity-45 ${
                      isDictating
                        ? "border-verified/50 bg-verified/10 text-verified"
                        : "border-hairline bg-surface text-primary hover:border-purple/40"
                    }`}
                  >
                    {isDictating ? (
                      <>
                        <MicOff className="h-3 w-3" />
                        <span>Stop Dictation</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3 w-3 text-verified" />
                        <span>Dictate</span>
                      </>
                    )}
                  </button>
                ) : null}
                <span className="font-mono text-[10px] text-muted">
                  Ctrl / Cmd + Enter
                </span>
              </div>
            </div>

            <textarea
              id="interview-text-answer"
              rows={stage === "intro" ? 2 : 3}
              value={textAnswer}
              disabled={!canSubmitAnswer || isRecordingAnswer}
              onChange={(e) => setTextAnswer(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSubmitTextAnswer();
                }
              }}
              placeholder={
                stage === "intro"
                  ? "Type a brief greeting to begin Question 1..."
                  : "Explain your architectural reasoning or identify any flawed premise..."
              }
              className="w-full resize-y rounded-xl border border-hairline bg-canvas p-3 text-sm leading-relaxed text-primary placeholder:text-muted/70 focus:border-purple focus:ring-2 focus:ring-purple/15 focus:outline-none disabled:opacity-60"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTextComposer(false)}
                className="rounded-full border border-hairline bg-surface px-4 py-2 text-xs font-semibold text-secondary hover:text-primary"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={
                  !canSubmitAnswer || isRecordingAnswer || !textAnswer.trim()
                }
                className="saas-btn-orange px-4 py-2 text-xs disabled:opacity-45 disabled:shadow-none"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {stage === "intro" ? "Send Greeting" : "Submit Response"}
                </span>
              </button>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      {/* Inline End Call Confirmation Bar */}
      <AnimatePresence>
        {confirmEndCall ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="saas-card flex flex-wrap items-center justify-between gap-3 border-flag/40 bg-surface px-5 py-3.5"
          >
            <div>
              <p className="font-display text-sm font-bold text-primary">
                End interview &amp; generate scorecard?
              </p>
              <p className="text-xs text-secondary">
                Completed answers will be scored immediately into your final
                verification report.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmEndCall(false)}
                className="rounded-full border border-hairline bg-elevated px-3.5 py-2 text-xs font-semibold text-primary hover:bg-surface"
              >
                Continue Call
              </button>
              <button
                type="button"
                onClick={handleTerminate}
                className="rounded-full border border-hairline bg-elevated px-3.5 py-2 text-xs font-semibold text-secondary hover:text-primary"
              >
                Exit Without Scoring
              </button>
              <button
                type="button"
                disabled={status !== "active" && status !== "evaluating"}
                onClick={handleFinishAndEvaluate}
                className="rounded-full bg-flag px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-45"
              >
                Confirm End &amp; Score
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Bottom Ribbon AI Call Control Dock */}
      <div className="flex justify-center pt-1">
        <div
          role="toolbar"
          aria-label="Live interview call controls"
          className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-hairline bg-elevated/95 p-2 shadow-xl backdrop-blur-md"
        >
          {/* 1. Primary Start Speaking / Stop & Send Answer */}
          {isRecordingAnswer ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!cameraHealthy}
                onClick={() => void handleStopAndSubmitVoice()}
                className="inline-flex h-11 items-center gap-2.5 rounded-full bg-verified px-5 text-xs font-bold text-white shadow-md transition-all hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified disabled:opacity-45"
              >
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-white" />
                  <Square className="relative h-2.5 w-2.5 fill-current" />
                </span>
                <span>Stop &amp; Send Answer</span>
                <InlineMiniWaveform level={inputLevel} />
                <span className="rounded-full bg-black/20 px-2 py-0.5 font-mono text-[10px] tabular-nums">
                  {formatCountdown(recordingSeconds)}
                </span>
              </button>
              <button
                type="button"
                onClick={cancelAnswerRecording}
                aria-label="Cancel voice recording"
                title="Cancel recording"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-surface text-secondary hover:border-flag/40 hover:text-flag"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!canSubmitAnswer}
              onClick={() => void handleStartVoiceRecording()}
              className="saas-btn-orange h-11 px-5 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            >
              {status === "evaluating" && isTranscribingVoice ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  <span>Transcribing &amp; Evaluating...</span>
                </>
              ) : status === "evaluating" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  <span>
                    {stage === "intro"
                      ? "Preparing Question 1..."
                      : "Evaluating Defense..."}
                  </span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" strokeWidth={2} />
                  <span>Start Speaking</span>
                </>
              )}
            </button>
          )}

          {/* 2. Type Answer Toggle */}
          <button
            type="button"
            onClick={() => setShowTextComposer((prev) => !prev)}
            aria-pressed={showTextComposer}
            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors ${
              showTextComposer
                ? "border-purple/40 bg-purple/10 text-purple"
                : "border-hairline bg-surface text-primary hover:border-purple/35"
            }`}
          >
            <Keyboard className="h-4 w-4" strokeWidth={1.85} />
            <span className="hidden sm:inline">Type Answer</span>
          </button>

          {/* 3. Transcript Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowTranscriptDrawer((prev) => !prev)}
            aria-pressed={showTranscriptDrawer}
            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors ${
              showTranscriptDrawer
                ? "border-purple/40 bg-purple/10 text-purple"
                : "border-hairline bg-surface text-primary hover:border-purple/35"
            }`}
          >
            <MessageSquareText className="h-4 w-4" strokeWidth={1.85} />
            <span className="hidden sm:inline">Transcript</span>
            <span className="rounded-full bg-purple/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple tabular-nums">
              {transcript.length}
            </span>
          </button>

          {/* 4. Red End Call Button */}
          <button
            type="button"
            onClick={() => setConfirmEndCall((prev) => !prev)}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-flag px-4 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-90"
          >
            <PhoneOff className="h-4 w-4" strokeWidth={2} />
            <span>End Call</span>
          </button>
        </div>
      </div>

      {/* Smooth Framer Motion Right-Side Slide-Over Transcript Drawer */}
      <AnimatePresence>
        {showTranscriptDrawer ? (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setShowTranscriptDrawer(false)}
              className="fixed inset-0 bg-[#211138]/40 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Live Interview Transcript Drawer"
              className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-hairline bg-elevated shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-purple">
                    LIVE CONVERSATION LOG
                  </span>
                  <h3 className="font-display text-lg font-bold text-primary">
                    Interview Transcript ({transcript.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTranscriptDrawer(false)}
                  aria-label="Close transcript drawer"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-surface text-secondary hover:text-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 divide-y divide-hairline overflow-y-auto px-5 py-2">
                {transcript.map((entry) => (
                  <div key={entry.id} className="py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                          entry.speaker === "interrogator"
                            ? "text-purple"
                            : entry.speaker === "system"
                            ? "text-muted"
                            : "text-verified"
                        }`}
                      >
                        {entry.label}
                      </span>
                      {entry.streaming ? (
                        <span className="font-mono text-[9px] font-semibold uppercase text-brand-orange">
                          LIVE
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-primary">
                      {entry.text}
                    </p>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

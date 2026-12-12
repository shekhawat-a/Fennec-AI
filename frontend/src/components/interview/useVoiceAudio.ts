"use client";

import * as React from "react";
import {
  registerMediaRecorder,
  registerMediaStream,
  stopMediaStream,
  unregisterMediaRecorder,
} from "@/lib/mediaStreamRegistry";

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

export type MicPermissionState =
  | "idle"
  | "requesting"
  | "granted"
  | "denied"
  | "unavailable";

interface SpeechRecognitionResultAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export interface UseVoiceAudioOptions {
  onPcmChunk?: (buffer: ArrayBuffer) => void;
}

export interface RecordedVoiceAnswer {
  audioB64: string;
  mimeType: string;
}

export interface UseVoiceAudioReturn {
  isCapturing: boolean;
  isMuted: boolean;
  isOutputMuted: boolean;
  isAiSpeaking: boolean;
  isDictating: boolean;
  supportsDictation: boolean;
  isRecordingAnswer: boolean;
  recordingSeconds: number;
  recordingError: string | null;
  micStatus: MicPermissionState;
  micError: string | null;
  inputLevel: number;
  outputLevel: number;
  startCapture: () => Promise<boolean>;
  stopCapture: () => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  toggleOutputMute: () => void;
  setOutputMuted: (muted: boolean) => void;
  speakText: (text: string) => void;
  stopSpeaking: () => void;
  startDictation: (onTranscript: (transcript: string) => void) => boolean;
  stopDictation: () => void;
  startAnswerRecording: () => Promise<boolean>;
  stopAnswerRecording: () => Promise<RecordedVoiceAnswer | null>;
  cancelAnswerRecording: () => void;
  unlockAudio: () => void;
  playAudioClip: (audioB64: string, mimeType?: string) => Promise<void>;
  replayLastClip: () => Promise<boolean>;
  enqueuePcm24kBase64: (base64Pcm: string, turn?: number) => void;
  interruptPlayback: () => void;
}

function downsampleFloat32ToInt16Pcm(
  input: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number
): ArrayBuffer {
  if (sourceSampleRate <= 0) {
    return new ArrayBuffer(0);
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const buffer = new ArrayBuffer(outputLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idxLow = Math.floor(srcIndex);
    const idxHigh = Math.min(input.length - 1, idxLow + 1);
    const frac = srcIndex - idxLow;
    const interpolated =
      input[idxLow] + (input[idxHigh] - input[idxLow]) * frac;
    const clamped = Math.max(-1, Math.min(1, interpolated));
    const int16 =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }

  return buffer;
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function decodeBase64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = window.atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const dataView = new DataView(bytes.buffer);
  const sampleCount = byteLength / 2;
  const float32 = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    float32[i] = dataView.getInt16(i * 2, true) / 32768;
  }

  return float32;
}

function computeAnalyserLevel(
  analyser: AnalyserNode | null,
  scratch: Uint8Array<ArrayBuffer>
): number {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(scratch);
  let sumSq = 0;
  for (let i = 0; i < scratch.length; i++) {
    const normalized = (scratch[i] - 128) / 128;
    sumSq += normalized * normalized;
  }
  const rms = Math.sqrt(sumSq / scratch.length);
  return Math.min(1, rms * 3.4);
}

const VOICE_PRIORITY_NAMES = [
  "google us english",
  "microsoft aria online (natural)",
  "microsoft jenny online (natural)",
  "microsoft zira",
  "samantha",
] as const;

function selectDeterministicVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  for (const target of VOICE_PRIORITY_NAMES) {
    const exact = voices.find((v) => v.name.toLowerCase() === target);
    if (exact) return exact;
    const partial = voices.find((v) => v.name.toLowerCase().includes(target));
    if (partial) return partial;
  }

  const enUs = voices.find((v) => v.lang.toLowerCase().startsWith("en-us"));
  if (enUs) return enUs;

  const enAny = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
  return enAny ?? null;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function subscribeNoop() {
  return () => {};
}

function getClientDictationSupport(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

function getServerDictationSupport(): boolean {
  return false;
}

function pickSupportedRecorderMimeType(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const candidate of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(candidate)
    ) {
      return candidate;
    }
  }
  return "";
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

export function useVoiceAudio(
  options?: UseVoiceAudioOptions
): UseVoiceAudioReturn {
  const onPcmChunkRef = React.useRef(options?.onPcmChunk);

  React.useEffect(() => {
    onPcmChunkRef.current = options?.onPcmChunk;
  }, [options?.onPcmChunk]);

  const [isCapturing, setIsCapturing] = React.useState(false);
  const [isMuted, setIsMutedState] = React.useState(false);
  const [isOutputMuted, setIsOutputMutedState] = React.useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = React.useState(false);
  const [isDictating, setIsDictating] = React.useState(false);
  const supportsDictation = React.useSyncExternalStore(
    subscribeNoop,
    getClientDictationSupport,
    getServerDictationSupport
  );
  const [isRecordingAnswer, setIsRecordingAnswer] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [recordingError, setRecordingError] = React.useState<string | null>(
    null
  );
  const [micStatus, setMicStatus] = React.useState<MicPermissionState>("idle");
  const [micError, setMicError] = React.useState<string | null>(null);
  const [inputLevel, setInputLevel] = React.useState(0);
  const [outputLevel, setOutputLevel] = React.useState(0);

  const mountedRef = React.useRef(true);
  const captureSeqRef = React.useRef(0);
  const recSeqRef = React.useRef(0);
  const isCapturingRef = React.useRef(false);
  const isMutedRef = React.useRef(false);
  const isOutputMutedRef = React.useRef(false);
  const isRecordingAnswerRef = React.useRef(false);
  const ttsSpeakingRef = React.useRef(false);
  const ttsTokenRef = React.useRef(0);
  const ttsSafetyTimerRef = React.useRef<number | null>(null);
  const lockedVoiceRef = React.useRef<SpeechSynthesisVoice | null>(null);

  // Input Web Audio refs
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const inputCtxRef = React.useRef<AudioContext | null>(null);
  const inputSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null);
  const inputAnalyserRef = React.useRef<AnalyserNode | null>(null);
  const processorRef = React.useRef<ScriptProcessorNode | null>(null);
  const muteGainRef = React.useRef<GainNode | null>(null);

  // Output Web Audio refs
  const outputCtxRef = React.useRef<AudioContext | null>(null);
  const outputAnalyserRef = React.useRef<AnalyserNode | null>(null);
  const activeSourcesRef = React.useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = React.useRef<number>(0);
  const clipTokenRef = React.useRef(0);
  const htmlAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const htmlAudioPlayingRef = React.useRef(false);
  const lastClipRef = React.useRef<{ audioB64: string; mimeType: string } | null>(
    null
  );

  // Dictation ref
  const recognitionRef = React.useRef<SpeechRecognitionInstance | null>(null);

  // Push-to-speak MediaRecorder refs
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const recStreamRef = React.useRef<MediaStream | null>(null);
  const recCtxRef = React.useRef<AudioContext | null>(null);
  const recSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null);
  const recAnalyserRef = React.useRef<AnalyserNode | null>(null);
  const recChunksRef = React.useRef<Blob[]>([]);
  const recMimeTypeRef = React.useRef<string>("audio/webm");
  const recTimerRef = React.useRef<number | null>(null);
  const recCancelledRef = React.useRef<boolean>(false);
  const recStopPromiseRef =
    React.useRef<Promise<RecordedVoiceAnswer | null> | null>(null);

  // Meter RAF loop
  const rafIdRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const lockAvailableVoice = () => {
      if (lockedVoiceRef.current) return;
      const picked = selectDeterministicVoice(
        window.speechSynthesis.getVoices()
      );
      if (picked) {
        lockedVoiceRef.current = picked;
      }
    };
    lockAvailableVoice();
    window.speechSynthesis.addEventListener("voiceschanged", lockAvailableVoice);
    return () => {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        lockAvailableVoice
      );
    };
  }, []);

  const resolveLockedVoice = React.useCallback(async (): Promise<
    SpeechSynthesisVoice | null
  > => {
    if (lockedVoiceRef.current) {
      return lockedVoiceRef.current;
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
        const timer = window.setTimeout(finish, 350);
        window.speechSynthesis.addEventListener(
          "voiceschanged",
          onVoicesChanged
        );
      });
    }

    if (lockedVoiceRef.current) {
      return lockedVoiceRef.current;
    }
    const picked = selectDeterministicVoice(voices);
    if (picked) {
      lockedVoiceRef.current = picked;
    }
    return picked;
  }, []);

  const stopMeterLoop = React.useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const ensureMeterLoop = React.useCallback(() => {
    if (rafIdRef.current !== null || typeof window === "undefined") return;
    const inScratch = new Uint8Array(
      new ArrayBuffer(256)
    ) as Uint8Array<ArrayBuffer>;
    const outScratch = new Uint8Array(
      new ArrayBuffer(256)
    ) as Uint8Array<ArrayBuffer>;

    const tick = () => {
      const hasLiveInput = isCapturingRef.current && !isMutedRef.current;
      const hasRecInput = isRecordingAnswerRef.current;
      const hasPcmOutput = activeSourcesRef.current.size > 0;
      const hasTtsOutput =
        (ttsSpeakingRef.current || htmlAudioPlayingRef.current) &&
        !isOutputMutedRef.current;

      const nextIn = hasRecInput
        ? computeAnalyserLevel(recAnalyserRef.current, inScratch)
        : hasLiveInput
        ? computeAnalyserLevel(inputAnalyserRef.current, inScratch)
        : 0;
      const nextOut = hasPcmOutput
        ? computeAnalyserLevel(outputAnalyserRef.current, outScratch)
        : hasTtsOutput
        ? 0.24 + 0.18 * Math.abs(Math.sin(performance.now() * 0.0085))
        : 0;

      setInputLevel((prev) =>
        Math.abs(nextIn - prev) > 0.015 || (nextIn === 0 && prev !== 0)
          ? nextIn
          : prev
      );
      setOutputLevel((prev) =>
        Math.abs(nextOut - prev) > 0.015 || (nextOut === 0 && prev !== 0)
          ? nextOut
          : prev
      );

      if (
        isCapturingRef.current ||
        isRecordingAnswerRef.current ||
        activeSourcesRef.current.size > 0 ||
        ttsSpeakingRef.current ||
        htmlAudioPlayingRef.current
      ) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
        setInputLevel(0);
        setOutputLevel(0);
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, []);

  const stopCapture = React.useCallback(() => {
    captureSeqRef.current += 1;
    isCapturingRef.current = false;
    setIsCapturing(false);
    setInputLevel(0);

    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    processorRef.current = null;

    try {
      inputAnalyserRef.current?.disconnect();
    } catch {
      // ignore
    }
    inputAnalyserRef.current = null;

    try {
      inputSourceRef.current?.disconnect();
    } catch {
      // ignore
    }
    inputSourceRef.current = null;

    try {
      muteGainRef.current?.disconnect();
    } catch {
      // ignore
    }
    muteGainRef.current = null;

    if (mediaStreamRef.current) {
      stopMediaStream(mediaStreamRef.current);
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
  }, []);

  const startCapture = React.useCallback(async (): Promise<boolean> => {
    if (isCapturingRef.current) return true;

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setMicStatus("unavailable");
      setMicError(
        "Microphone capture is unavailable in this browser context. Using Universal Text Console."
      );
      return false;
    }

    setMicStatus("requesting");
    setMicError(null);
    const seq = ++captureSeqRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!mountedRef.current || captureSeqRef.current !== seq) {
        stopMediaStream(stream);
        return false;
      }
      registerMediaStream(stream);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      if (!mountedRef.current || captureSeqRef.current !== seq) {
        void audioCtx.close().catch(() => {});
        stopMediaStream(stream);
        return false;
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (!isCapturingRef.current || isMutedRef.current) return;
        const channelData = event.inputBuffer.getChannelData(0);
        const pcmBuffer = downsampleFloat32ToInt16Pcm(
          channelData,
          audioCtx.sampleRate,
          TARGET_INPUT_SAMPLE_RATE
        );
        if (pcmBuffer.byteLength > 0) {
          onPcmChunkRef.current?.(pcmBuffer);
        }
      };

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);

      mediaStreamRef.current = stream;
      inputCtxRef.current = audioCtx;
      inputSourceRef.current = source;
      inputAnalyserRef.current = analyser;
      processorRef.current = processor;
      muteGainRef.current = muteGain;

      isCapturingRef.current = true;
      isMutedRef.current = false;
      setIsMutedState(false);
      setIsCapturing(true);
      setMicStatus("granted");
      ensureMeterLoop();
      return true;
    } catch (err) {
      stopCapture();
      const message =
        err instanceof Error
          ? err.message
          : "Microphone access was denied or unavailable.";
      setMicStatus("denied");
      setMicError(
        `Microphone unavailable (${message}). Continue via the Universal Text Console below.`
      );
      return false;
    }
  }, [ensureMeterLoop, stopCapture]);

  const setMuted = React.useCallback((muted: boolean) => {
    isMutedRef.current = muted;
    setIsMutedState(muted);
    if (muted) {
      setInputLevel(0);
    }
  }, []);

  const toggleMute = React.useCallback(() => {
    setMuted(!isMutedRef.current);
  }, [setMuted]);

  const ensureOutputContext = React.useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!outputCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(ctx.destination);
      outputCtxRef.current = ctx;
      outputAnalyserRef.current = analyser;
    }
    if (outputCtxRef.current.state === "suspended") {
      void outputCtxRef.current.resume().catch(() => {});
    }
    return outputCtxRef.current;
  }, []);

  const unlockAudio = React.useCallback(() => {
    const ctx = ensureOutputContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }, [ensureOutputContext]);

  const stopSpeaking = React.useCallback(() => {
    ttsTokenRef.current += 1;
    clipTokenRef.current += 1;
    ttsSpeakingRef.current = false;
    htmlAudioPlayingRef.current = false;
    if (ttsSafetyTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(ttsSafetyTimerRef.current);
      ttsSafetyTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore synthesis cancel errors
      }
    }
    const htmlAudio = htmlAudioRef.current;
    htmlAudioRef.current = null;
    if (htmlAudio) {
      htmlAudio.onended = null;
      htmlAudio.onerror = null;
      try {
        htmlAudio.pause();
        htmlAudio.src = "";
      } catch {
        // ignore HTMLAudio cleanup errors
      }
    }
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // ignore if already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    setIsAiSpeaking(false);
    setOutputLevel(0);
  }, []);

  const speakText = React.useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (
        !trimmed ||
        isOutputMutedRef.current ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        return;
      }

      stopSpeaking();
      const token = ttsTokenRef.current;

      void resolveLockedVoice().then((lockedVoice) => {
        if (ttsTokenRef.current !== token || isOutputMutedRef.current) {
          return;
        }

        try {
          const utterance = new SpeechSynthesisUtterance(trimmed);
          utterance.lang = lockedVoice?.lang || "en-US";
          utterance.rate = 1.0;
          utterance.pitch = 1.0;
          if (lockedVoice) {
            utterance.voice = lockedVoice;
          }

          const finishUtterance = () => {
            if (ttsTokenRef.current !== token) return;
            ttsSpeakingRef.current = false;
            if (ttsSafetyTimerRef.current !== null) {
              window.clearTimeout(ttsSafetyTimerRef.current);
              ttsSafetyTimerRef.current = null;
            }
            if (activeSourcesRef.current.size === 0) {
              setIsAiSpeaking(false);
              setOutputLevel(0);
            }
          };

          utterance.onstart = () => {
            if (ttsTokenRef.current !== token) return;
            ttsSpeakingRef.current = true;
            setIsAiSpeaking(true);
            ensureMeterLoop();
          };
          utterance.onend = finishUtterance;
          utterance.onerror = finishUtterance;

          ttsSpeakingRef.current = true;
          setIsAiSpeaking(true);
          ensureMeterLoop();

          const estimatedMs = Math.max(15000, trimmed.length * 140);
          ttsSafetyTimerRef.current = window.setTimeout(() => {
            if (
              ttsTokenRef.current === token &&
              !window.speechSynthesis.speaking
            ) {
              finishUtterance();
            }
          }, estimatedMs);

          window.speechSynthesis.speak(utterance);
        } catch {
          ttsSpeakingRef.current = false;
          if (activeSourcesRef.current.size === 0) {
            setIsAiSpeaking(false);
            setOutputLevel(0);
          }
        }
      });
    },
    [ensureMeterLoop, resolveLockedVoice, stopSpeaking]
  );

  const playAudioClip = React.useCallback(
    async (audioB64: string, mimeType = "audio/mpeg"): Promise<void> => {
      if (!audioB64 || typeof window === "undefined") return;
      const cleanMime = mimeType.split(";")[0].trim() || "audio/mpeg";
      lastClipRef.current = { audioB64, mimeType: cleanMime };
      if (isOutputMutedRef.current) return;

      stopSpeaking();
      const token = clipTokenRef.current;

      const ctx = ensureOutputContext();
      const analyser = outputAnalyserRef.current;

      if (ctx && analyser) {
        try {
          if (ctx.state === "suspended") {
            await ctx.resume();
          }
          const rawBuffer = decodeBase64ToArrayBuffer(audioB64);
          const audioBuffer = await ctx.decodeAudioData(rawBuffer.slice(0));
          if (clipTokenRef.current !== token || isOutputMutedRef.current) {
            return;
          }

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(analyser);

          activeSourcesRef.current.add(source);
          setIsAiSpeaking(true);
          source.onended = () => {
            activeSourcesRef.current.delete(source);
            if (
              activeSourcesRef.current.size === 0 &&
              !ttsSpeakingRef.current &&
              !htmlAudioPlayingRef.current
            ) {
              setIsAiSpeaking(false);
              setOutputLevel(0);
            }
          };

          source.start(0);
          ensureMeterLoop();
          return;
        } catch {
          // Fall through to HTML5 Audio element fallback if decodeAudioData fails
        }
      }

      if (clipTokenRef.current !== token || isOutputMutedRef.current) {
        return;
      }

      try {
        const audioEl = new Audio(`data:${cleanMime};base64,${audioB64}`);
        htmlAudioRef.current = audioEl;
        htmlAudioPlayingRef.current = true;
        setIsAiSpeaking(true);
        ensureMeterLoop();

        const finishHtmlAudio = () => {
          if (htmlAudioRef.current === audioEl) {
            htmlAudioRef.current = null;
          }
          htmlAudioPlayingRef.current = false;
          if (
            clipTokenRef.current === token &&
            activeSourcesRef.current.size === 0 &&
            !ttsSpeakingRef.current
          ) {
            setIsAiSpeaking(false);
            setOutputLevel(0);
          }
        };

        audioEl.onended = finishHtmlAudio;
        audioEl.onerror = finishHtmlAudio;
        await audioEl.play();
      } catch {
        htmlAudioPlayingRef.current = false;
        htmlAudioRef.current = null;
        if (clipTokenRef.current === token && activeSourcesRef.current.size === 0) {
          setIsAiSpeaking(false);
          setOutputLevel(0);
        }
      }
    },
    [ensureMeterLoop, ensureOutputContext, stopSpeaking]
  );

  const replayLastClip = React.useCallback(async (): Promise<boolean> => {
    const cached = lastClipRef.current;
    if (!cached) return false;
    await playAudioClip(cached.audioB64, cached.mimeType);
    return true;
  }, [playAudioClip]);

  const enqueuePcm24kBase64 = React.useCallback(
    (base64Pcm: string, turn?: number) => {
      if (!base64Pcm || isOutputMutedRef.current) return;
      const ctx = ensureOutputContext();
      const analyser = outputAnalyserRef.current;
      if (!ctx || !analyser) return;

      let float32: Float32Array;
      try {
        float32 = decodeBase64Pcm16ToFloat32(base64Pcm);
      } catch {
        return;
      }
      if (float32.length === 0) return;

      const audioBuffer = ctx.createBuffer(
        1,
        float32.length,
        OUTPUT_SAMPLE_RATE
      );
      audioBuffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = 1.0;
      source.connect(analyser);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;
      const enqueuedAt = performance.now();

      activeSourcesRef.current.add(source);
      setIsAiSpeaking(true);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
        console.info("[InterviewAudio]", {
          turn: turn ?? null,
          path: "pcm24k",
          hasTtsAudio: false,
          sampleRate: OUTPUT_SAMPLE_RATE,
          durationSec: audioBuffer.duration,
          bytes: float32.length * 2,
          audio: {
            duration: audioBuffer.duration,
            playbackRate: source.playbackRate.value,
          },
          utterance: { rate: null },
          elapsedMs: Math.round(performance.now() - enqueuedAt),
          playError: null,
        });
        if (activeSourcesRef.current.size === 0) {
          nextPlayTimeRef.current = 0;
          if (!ttsSpeakingRef.current) {
            setIsAiSpeaking(false);
          }
        }
      };

      source.start(startAt);
      ensureMeterLoop();
    },
    [ensureMeterLoop, ensureOutputContext]
  );

  const interruptPlayback = React.useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // ignore if already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    if (!ttsSpeakingRef.current) {
      setIsAiSpeaking(false);
      setOutputLevel(0);
    }
  }, []);

  const setOutputMuted = React.useCallback(
    (muted: boolean) => {
      isOutputMutedRef.current = muted;
      setIsOutputMutedState(muted);
      if (muted) {
        stopSpeaking();
        interruptPlayback();
      }
    },
    [interruptPlayback, stopSpeaking]
  );

  const toggleOutputMute = React.useCallback(() => {
    setOutputMuted(!isOutputMutedRef.current);
  }, [setOutputMuted]);

  const stopDictation = React.useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
    }
    setIsDictating(false);
  }, []);

  const startDictation = React.useCallback(
    (onTranscript: (transcript: string) => void): boolean => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) return false;

      stopDictation();

      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          const parts: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            const item = event.results[i];
            if (item && item.length > 0 && item[0]?.transcript) {
              parts.push(item[0].transcript.trim());
            }
          }
          const combined = parts.filter(Boolean).join(" ").trim();
          if (combined) {
            onTranscript(combined);
          }
        };

        rec.onerror = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
            setIsDictating(false);
          }
        };

        rec.onend = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
            setIsDictating(false);
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setIsDictating(true);
        return true;
      } catch {
        recognitionRef.current = null;
        setIsDictating(false);
        return false;
      }
    },
    [stopDictation]
  );

  const cleanupRecorderResources = React.useCallback(() => {
    isRecordingAnswerRef.current = false;
    setIsRecordingAnswer(false);
    setRecordingSeconds(0);
    if (!isCapturingRef.current) {
      setInputLevel(0);
    }

    if (recTimerRef.current !== null && typeof window !== "undefined") {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }

    try {
      recAnalyserRef.current?.disconnect();
    } catch {
      // ignore
    }
    recAnalyserRef.current = null;

    try {
      recSourceRef.current?.disconnect();
    } catch {
      // ignore
    }
    recSourceRef.current = null;

    if (recStreamRef.current) {
      stopMediaStream(recStreamRef.current);
      recStreamRef.current = null;
    }

    if (recCtxRef.current) {
      void recCtxRef.current.close().catch(() => {});
      recCtxRef.current = null;
    }
  }, []);

  const cancelAnswerRecording = React.useCallback(() => {
    recSeqRef.current += 1;
    recCancelledRef.current = true;
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    recStopPromiseRef.current = null;
    if (recorder) {
      unregisterMediaRecorder(recorder);
      try {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      } catch {
        // ignore stop errors on cancel
      }
    }
    recChunksRef.current = [];
    cleanupRecorderResources();
  }, [cleanupRecorderResources]);

  const startAnswerRecording = React.useCallback(async (): Promise<boolean> => {
    if (isRecordingAnswerRef.current) return true;

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setRecordingError(
        "Voice recording is unavailable in this browser. Use the text response fallback below."
      );
      return false;
    }

    // Stop AI speech/playback immediately so the mic never captures the AI's voice
    stopSpeaking();
    interruptPlayback();
    stopDictation();

    recCancelledRef.current = false;
    setRecordingError(null);
    setRecordingSeconds(0);
    const seq = ++recSeqRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!mountedRef.current || recSeqRef.current !== seq) {
        stopMediaStream(stream);
        return false;
      }
      registerMediaStream(stream);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      if (!mountedRef.current || recSeqRef.current !== seq) {
        void audioCtx.close().catch(() => {});
        stopMediaStream(stream);
        return false;
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const preferredMime = pickSupportedRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      registerMediaRecorder(recorder);

      const resolvedMime =
        (recorder.mimeType || preferredMime || "audio/webm").trim() ||
        "audio/webm";

      recChunksRef.current = [];
      recMimeTypeRef.current = resolvedMime;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          recChunksRef.current.push(ev.data);
        }
      };

      recStopPromiseRef.current = new Promise<RecordedVoiceAnswer | null>(
        (resolve) => {
          recorder.onstop = async () => {
            unregisterMediaRecorder(recorder);
            const chunks = recChunksRef.current;
            const mime = recMimeTypeRef.current;
            const cancelled = recCancelledRef.current;
            recChunksRef.current = [];
            mediaRecorderRef.current = null;
            cleanupRecorderResources();

            if (cancelled) {
              resolve(null);
              return;
            }

            const blob = new Blob(chunks, { type: mime });
            if (blob.size < 100) {
              setRecordingError(
                "No audio was captured. Speak clearly into your microphone and try again."
              );
              resolve(null);
              return;
            }

            try {
              const audioB64 = await blobToBase64(blob);
              resolve({ audioB64, mimeType: mime });
            } catch {
              setRecordingError(
                "Unable to encode recorded audio. Try again or use text fallback."
              );
              resolve(null);
            }
          };

          recorder.onerror = () => {
            unregisterMediaRecorder(recorder);
            mediaRecorderRef.current = null;
            recChunksRef.current = [];
            cleanupRecorderResources();
            setRecordingError(
              "Microphone recording failed. Try again or type your response below."
            );
            resolve(null);
          };
        }
      );

      recStreamRef.current = stream;
      recCtxRef.current = audioCtx;
      recSourceRef.current = source;
      recAnalyserRef.current = analyser;
      mediaRecorderRef.current = recorder;

      isRecordingAnswerRef.current = true;
      setIsRecordingAnswer(true);
      setMicStatus("granted");
      setMicError(null);

      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      recorder.start(250);
      ensureMeterLoop();
      return true;
    } catch (err) {
      cleanupRecorderResources();
      const message =
        err instanceof Error
          ? err.message
          : "Microphone access was denied or unavailable.";
      setMicStatus("denied");
      setRecordingError(
        `Microphone unavailable (${message}). Use the text response option below.`
      );
      return false;
    }
  }, [
    cleanupRecorderResources,
    ensureMeterLoop,
    interruptPlayback,
    stopDictation,
    stopSpeaking,
  ]);

  const stopAnswerRecording =
    React.useCallback(async (): Promise<RecordedVoiceAnswer | null> => {
      const recorder = mediaRecorderRef.current;
      const pendingPromise = recStopPromiseRef.current;
      if (!recorder || !isRecordingAnswerRef.current || !pendingPromise) {
        return null;
      }

      recCancelledRef.current = false;
      if (recTimerRef.current !== null && typeof window !== "undefined") {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }

      try {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      } catch {
        cleanupRecorderResources();
        return null;
      }

      const result = await pendingPromise;
      recStopPromiseRef.current = null;
      return result;
    }, [cleanupRecorderResources]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopMeterLoop();
      cancelAnswerRecording();
      stopCapture();
      stopSpeaking();
      interruptPlayback();
      stopDictation();
      lastClipRef.current = null;
      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {});
        outputCtxRef.current = null;
      }
      outputAnalyserRef.current = null;
    };
  }, [
    cancelAnswerRecording,
    interruptPlayback,
    stopCapture,
    stopDictation,
    stopMeterLoop,
    stopSpeaking,
  ]);

  return {
    isCapturing,
    isMuted,
    isOutputMuted,
    isAiSpeaking,
    isDictating,
    supportsDictation,
    isRecordingAnswer,
    recordingSeconds,
    recordingError,
    micStatus,
    micError,
    inputLevel,
    outputLevel,
    startCapture,
    stopCapture,
    toggleMute,
    setMuted,
    toggleOutputMute,
    setOutputMuted,
    speakText,
    stopSpeaking,
    startDictation,
    stopDictation,
    startAnswerRecording,
    stopAnswerRecording,
    cancelAnswerRecording,
    unlockAudio,
    playAudioClip,
    replayLastClip,
    enqueuePcm24kBase64,
    interruptPlayback,
  };
}

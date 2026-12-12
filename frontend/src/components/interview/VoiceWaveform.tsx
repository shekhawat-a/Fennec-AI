"use client";

import * as React from "react";
import { useTheme } from "next-themes";

interface VoiceWaveformProps {
  inputLevel: number;
  outputLevel: number;
  isLiveVoice: boolean;
  isActive: boolean;
  isMuted?: boolean;
  isAiSpeaking?: boolean;
  isDictating?: boolean;
}

export function VoiceWaveform({
  inputLevel,
  outputLevel,
  isLiveVoice,
  isActive,
  isMuted = false,
  isAiSpeaking = false,
  isDictating = false,
}: VoiceWaveformProps) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const levelsRef = React.useRef({ input: 0, output: 0 });
  const phaseRef = React.useRef(0);

  React.useEffect(() => {
    levelsRef.current.input = inputLevel;
    levelsRef.current.output = outputLevel;
  }, [inputLevel, outputLevel]);

  const [size, setSize] = React.useState<{ width: number; height: number }>({
    width: 600,
    height: 56,
  });

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = 56;
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const baselineColor = isLight ? "#E2DED5" : "#252932";
    const aiInkColor = isLight ? "#141413" : "#F2F1ED";
    const candidateColor = isLight ? "#059669" : "#10B981";
    const idleBarColor = isLight ? "#B6B0A4" : "#3E4451";

    let rafId = 0;

    const drawFrame = () => {
      const { width, height } = size;
      const midY = height / 2;

      ctx.clearRect(0, 0, width, height);

      // Center hairline baseline
      ctx.strokeStyle = baselineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      const inLvl = isActive && isLiveVoice && !isMuted ? levelsRef.current.input : 0;
      const outLvl = isActive ? levelsRef.current.output : 0;
      const activeSpeaker =
        outLvl >= inLvl && outLvl > 0.02
          ? "ai"
          : inLvl > 0.02
          ? "candidate"
          : "idle";

      const barCount = Math.max(28, Math.min(72, Math.floor(width / 10)));
      const gap = width / barCount;
      const barWidth = 2;

      const amplitude =
        activeSpeaker === "ai"
          ? outLvl
          : activeSpeaker === "candidate"
          ? inLvl
          : 0;

      if (!prefersReducedMotion) {
        phaseRef.current += activeSpeaker === "idle" ? 0.025 : 0.14;
      }

      ctx.fillStyle =
        activeSpeaker === "ai"
          ? aiInkColor
          : activeSpeaker === "candidate"
          ? candidateColor
          : idleBarColor;

      for (let i = 0; i < barCount; i++) {
        const normX = i / (barCount - 1);
        const envelope = Math.sin(normX * Math.PI); // taper edges cleanly
        let barHeight = 2;

        if (amplitude > 0.015) {
          const wave = prefersReducedMotion
            ? 0.65
            : 0.45 +
              0.55 *
                Math.abs(
                  Math.sin(phaseRef.current + i * 0.42) *
                    Math.cos(phaseRef.current * 0.5 - i * 0.19)
                );
          barHeight = Math.max(
            2,
            Math.min(height - 10, amplitude * (height - 10) * envelope * wave)
          );
        } else if (isActive && isLiveVoice && !prefersReducedMotion) {
          barHeight = 2 + 1.5 * envelope * (0.5 + 0.5 * Math.sin(phaseRef.current + i * 0.35));
        }

        const x = Math.round(i * gap + (gap - barWidth) / 2);
        const y = Math.round(midY - barHeight / 2);
        ctx.fillRect(x, y, barWidth, Math.max(2, Math.round(barHeight)));
      }

      if (!prefersReducedMotion && isActive) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size, isLight, isLiveVoice, isActive, isMuted]);

  const statusLabel = !isActive
    ? "STANDBY"
    : outputLevel > 0.03 || isAiSpeaking
    ? "INTERROGATOR SPEAKING"
    : !isLiveVoice
    ? isDictating
      ? "VOICE DICTATION ACTIVE"
      : "TEXT PROTOCOL · SPEECH SYNTHESIS READY"
    : isMuted
    ? "MICROPHONE MUTED"
    : inputLevel > 0.03
    ? "CANDIDATE TRANSMITTING"
    : "LISTENING (16 kHz PCM)";

  return (
    <div className="rounded-[6px] border border-hairline bg-canvas px-3.5 py-2.5">
      <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
        <span>AUDIO OSCILLOSCOPE</span>
        <span
          className={
            isActive && (outputLevel > 0.03 || isAiSpeaking)
              ? "text-primary"
              : isActive &&
                ((isLiveVoice && !isMuted && inputLevel > 0.03) ||
                  (!isLiveVoice && isDictating))
              ? "text-verified"
              : "text-muted"
          }
        >
          {statusLabel}
        </span>
      </div>
      <div ref={containerRef} className="w-full">
        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: "56px" }}
          aria-label="Audio waveform oscilloscope"
        />
      </div>
    </div>
  );
}

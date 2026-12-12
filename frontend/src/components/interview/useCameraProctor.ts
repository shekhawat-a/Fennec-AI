"use client";

import * as React from "react";
import {
  registerMediaStream,
  stopMediaStream,
} from "@/lib/mediaStreamRegistry";

export interface UseCameraProctorOptions {
  /** Enable tab-visibility monitoring (e.g., while stage === "questioning"). */
  isMonitoringIntegrity?: boolean;
}

export interface UseCameraProctorReturn {
  stream: MediaStream | null;
  isCameraReady: boolean;
  cameraError: string | null;
  isCameraBlocked: boolean;
  tabSwitchCount: number;
  startCamera: () => Promise<boolean>;
  stopCamera: () => void;
  resetIntegrity: () => void;
}

/**
 * Decoupled video-only camera & integrity proctoring hook.
 * Requests `{ video: ..., audio: false }` so starting/stopping the microphone
 * MediaRecorder in `useVoiceAudio` never interrupts or flickers the webcam feed.
 */
export function useCameraProctor(
  options?: UseCameraProctorOptions
): UseCameraProctorReturn {
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const [isCameraReady, setIsCameraReady] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [isCameraBlocked, setIsCameraBlocked] = React.useState(false);
  const [tabSwitchCount, setTabSwitchCount] = React.useState(0);

  const streamRef = React.useRef<MediaStream | null>(null);
  const mountedRef = React.useRef(true);
  const acquisitionSeqRef = React.useRef(0);
  const monitoringRef = React.useRef<boolean>(
    Boolean(options?.isMonitoringIntegrity)
  );
  const offscreenVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const offscreenCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const lumaTimerRef = React.useRef<number | null>(null);
  const consecutiveBlockedRef = React.useRef<number>(0);

  React.useEffect(() => {
    monitoringRef.current = Boolean(options?.isMonitoringIntegrity);
  }, [options?.isMonitoringIntegrity]);

  const clearLumaCheck = React.useCallback(() => {
    if (lumaTimerRef.current !== null && typeof window !== "undefined") {
      window.clearInterval(lumaTimerRef.current);
      lumaTimerRef.current = null;
    }
    consecutiveBlockedRef.current = 0;
    const video = offscreenVideoRef.current;
    if (video) {
      try {
        video.pause();
        video.srcObject = null;
      } catch {
        // ignore video cleanup errors
      }
      offscreenVideoRef.current = null;
    }
    offscreenCanvasRef.current = null;
  }, []);

  const stopCamera = React.useCallback(() => {
    acquisitionSeqRef.current += 1;
    clearLumaCheck();
    const activeStream = streamRef.current;
    streamRef.current = null;
    if (activeStream) {
      for (const track of activeStream.getTracks()) {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
      }
      stopMediaStream(activeStream);
    }
    setStream(null);
    setIsCameraReady(false);
    setIsCameraBlocked(false);
  }, [clearLumaCheck]);

  const startLumaMonitoring = React.useCallback(
    (activeStream: MediaStream) => {
      if (typeof window === "undefined" || typeof document === "undefined") {
        return;
      }
      clearLumaCheck();

      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.srcObject = activeStream;
      void video.play().catch(() => {});

      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 36;

      offscreenVideoRef.current = video;
      offscreenCanvasRef.current = canvas;

      lumaTimerRef.current = window.setInterval(() => {
        if (!streamRef.current || streamRef.current !== activeStream) return;
        const vid = offscreenVideoRef.current;
        const cvs = offscreenCanvasRef.current;
        if (!vid || !cvs) return;
        if (vid.readyState < 2 || vid.videoWidth === 0 || vid.videoHeight === 0) {
          return;
        }

        const ctx = cvs.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        try {
          ctx.drawImage(vid, 0, 0, cvs.width, cvs.height);
          const frame = ctx.getImageData(0, 0, cvs.width, cvs.height).data;
          let sumLuma = 0;
          let minLuma = 255;
          let maxLuma = 0;
          const pixelCount = frame.length / 4;

          for (let i = 0; i < frame.length; i += 4) {
            const luma =
              0.2126 * frame[i] +
              0.7152 * frame[i + 1] +
              0.0722 * frame[i + 2];
            sumLuma += luma;
            if (luma < minLuma) minLuma = luma;
            if (luma > maxLuma) maxLuma = luma;
          }

          const avgLuma = sumLuma / Math.max(1, pixelCount);
          const lumaSpread = maxLuma - minLuma;
          const frameLooksCovered =
            avgLuma < 8 || (avgLuma < 24 && lumaSpread < 5);

          if (frameLooksCovered) {
            consecutiveBlockedRef.current += 1;
            if (consecutiveBlockedRef.current >= 2) {
              setIsCameraBlocked(true);
            }
          } else {
            consecutiveBlockedRef.current = 0;
            setIsCameraBlocked(false);
          }
        } catch {
          // ignore canvas readback errors
        }
      }, 2500);
    },
    [clearLumaCheck]
  );

  const startCamera = React.useCallback(async (): Promise<boolean> => {
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setIsCameraReady(false);
      setCameraError(
        "Camera API is unavailable in this browser context. Use a secure browser context in Chrome/Edge."
      );
      return false;
    }

    // If a healthy live stream is already running, reuse it cleanly
    if (
      streamRef.current &&
      streamRef.current
        .getVideoTracks()
        .some((t) => t.readyState === "live" && !t.muted)
    ) {
      setIsCameraReady(true);
      setCameraError(null);
      return true;
    }

    stopCamera();
    setCameraError(null);
    const seq = ++acquisitionSeqRef.current;

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });

      if (!mountedRef.current || acquisitionSeqRef.current !== seq) {
        stopMediaStream(nextStream);
        return false;
      }

      const videoTracks = nextStream.getVideoTracks();
      if (videoTracks.length === 0) {
        stopMediaStream(nextStream);
        setIsCameraReady(false);
        setCameraError("No active video track was returned by the camera.");
        return false;
      }

      for (const track of videoTracks) {
        track.onended = () => {
          if (streamRef.current === nextStream) {
            setIsCameraReady(false);
            setCameraError(
              "Camera stream ended. Reconnect your webcam to continue."
            );
          }
        };
        track.onmute = () => {
          if (streamRef.current === nextStream) {
            setIsCameraReady(false);
            setCameraError(
              "Camera was muted or covered by the OS. Restore camera access to continue."
            );
          }
        };
        track.onunmute = () => {
          if (streamRef.current === nextStream) {
            setIsCameraReady(true);
            setCameraError(null);
          }
        };
      }

      registerMediaStream(nextStream);
      streamRef.current = nextStream;
      setStream(nextStream);
      setIsCameraReady(true);
      setIsCameraBlocked(false);
      setCameraError(null);
      startLumaMonitoring(nextStream);
      return true;
    } catch (err) {
      stopCamera();
      const rawMessage =
        err instanceof Error ? err.message : "Camera permission was denied.";
      setIsCameraReady(false);
      setCameraError(
        `Camera access required (${rawMessage}). Allow camera permissions in your browser address bar and retry.`
      );
      return false;
    }
  }, [startLumaMonitoring, stopCamera]);

  const resetIntegrity = React.useCallback(() => {
    setTabSwitchCount(0);
    setIsCameraBlocked(false);
    consecutiveBlockedRef.current = 0;
  }, []);

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden" && monitoringRef.current) {
        setTabSwitchCount((prev) => prev + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  return {
    stream,
    isCameraReady,
    cameraError,
    isCameraBlocked,
    tabSwitchCount,
    startCamera,
    stopCamera,
    resetIntegrity,
  };
}

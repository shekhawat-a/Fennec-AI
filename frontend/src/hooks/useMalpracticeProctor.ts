"use client";

import * as React from "react";
import type { FaceLandmarker, ObjectDetector } from "@mediapipe/tasks-vision";
import type { ProctorEventPayload } from "@/types/skillproof";
import {
  getCachedProctorModels,
  getProctorPreloadState,
  preloadProctorModels,
  withScopedMediaPipeConsoleFilterSync,
} from "@/lib/proctorPreloader";

export type ProctorStatus = "initializing" | "active" | "unavailable";

export interface UseMalpracticeProctorOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stream?: MediaStream | null;
  enabled: boolean;
  onEvent: (event: ProctorEventPayload) => void;
}

export interface UseMalpracticeProctorReturn {
  status: ProctorStatus;
  framesProcessed: number;
  faceCount: number;
  phoneDetected: boolean;
  lastError: string | null;
}

const TARGET_FRAME_WIDTH = 512;
const INITIAL_FRAME_HEIGHT = 288;

const FACE_CHECK_INTERVAL_MS = 500;
const OBJECT_CHECK_INTERVAL_MS = 450;

const CELL_PHONE_MIN_SCORE = 0.22;
const CELL_PHONE_INSTANT_SCORE = 0.48;
const REMOTE_MIN_SCORE = 0.36;
const DEVICE_CANDIDATE_LOG_SCORE = 0.20;
const DEVICE_WINDOW_SIZE = 4;
const DEVICE_WINDOW_MIN_HITS = 2;
const DEVICE_EMIT_THROTTLE_MS = 2000;
const DEVICE_CANDIDATE_LOG_THROTTLE_MS = 1500;

const MULTI_FACE_CONSECUTIVE_CHECKS = 2;
const CAMERA_BLOCKED_SUSTAINED_MS = 3000;
const FACE_ABSENT_SUSTAINED_MS = 3500;
const GAZE_DEVIATION_SUSTAINED_MS = 5000;

const GAZE_BLENDSHAPE_THRESHOLD = 0.62;
const HEAD_YAW_THRESHOLD_DEG = 30;
const WINDOW_BLUR_DEFER_MS = 250;
const TAB_BLUR_DEDUP_MS = 500;
const WARN_THROTTLE_MS = 3000;
const FRAME_DEBUG_THROTTLE_MS = 2000;

const LUMA_CANVAS_WIDTH = 32;
const LUMA_CANVAS_HEIGHT = 24;
const LUMA_AVG_THRESHOLD = 14;
const LUMA_VARIANCE_THRESHOLD = 10;

const GAZE_BLENDSHAPE_NAMES = new Set([
  "eyeLookOutLeft",
  "eyeLookOutRight",
  "eyeLookInLeft",
  "eyeLookInRight",
]);

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return String(err || "Unknown MediaPipe error");
}

function ensureVideoStreamAttached(
  video: HTMLVideoElement | null,
  stream: MediaStream | null
): void {
  if (!video) return;
  if (stream && video.srcObject !== stream) {
    video.srcObject = stream;
  }
  if (video.srcObject !== null && video.paused) {
    void video.play().catch(() => {});
  }
}

function getVideoSkipReason(video: HTMLVideoElement | null): string | null {
  if (!video) return "videoRef.current is null";
  if (video.srcObject === null) return "video.srcObject is null";
  if (video.readyState < 2) {
    return `video.readyState < 2 (${video.readyState})`;
  }
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    return `video dimensions are 0 (${video.videoWidth}x${video.videoHeight})`;
  }
  if (video.paused) return "video.paused is true";
  return null;
}

function isVideoReady(video: HTMLVideoElement | null): video is HTMLVideoElement {
  return getVideoSkipReason(video) === null;
}

function isVideoTrackBlocked(video: HTMLVideoElement): boolean {
  const srcObj = video.srcObject;
  if (!(srcObj instanceof MediaStream)) {
    return false;
  }
  const tracks = srcObj.getVideoTracks();
  if (tracks.length === 0) {
    return true;
  }
  return tracks.every(
    (track) => track.muted || track.readyState === "ended" || !track.enabled
  );
}

function isCanvasCameraBlocked(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): boolean {
  if (!isVideoReady(video)) {
    return false;
  }
  try {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const pixelCount = data.length / 4;
    if (pixelCount <= 0) return false;

    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += luma;
      sumSq += luma * luma;
    }

    const avgLuma = sum / pixelCount;
    const variance = Math.max(0, sumSq / pixelCount - avgLuma * avgLuma);
    return avgLuma < LUMA_AVG_THRESHOLD && variance < LUMA_VARIANCE_THRESHOLD;
  } catch {
    return false;
  }
}

function syncFrameCanvasDimensions(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw <= 0 || vh <= 0) return;
  const targetW = TARGET_FRAME_WIDTH;
  const targetH = Math.max(1, Math.round((vh / vw) * targetW));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
}

function detectFrameWithFallback<T>(
  video: HTMLVideoElement,
  frameCanvas: HTMLCanvasElement,
  frameCtx: CanvasRenderingContext2D,
  modeState: { mode: "imageData" | "canvas" },
  detectFn: (source: ImageData | HTMLCanvasElement) => T
): T {
  syncFrameCanvasDimensions(video, frameCanvas);
  frameCtx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
  if (modeState.mode === "imageData") {
    const imageData = frameCtx.getImageData(
      0,
      0,
      frameCanvas.width,
      frameCanvas.height
    );
    try {
      return withScopedMediaPipeConsoleFilterSync(() => detectFn(imageData));
    } catch (imageDataErr) {
      try {
        const fallbackResult = withScopedMediaPipeConsoleFilterSync(() =>
          detectFn(frameCanvas)
        );
        modeState.mode = "canvas";
        console.debug(
          "[Proctor] Switched MediaPipe input from ImageData to canvas fallback:",
          formatErrorMessage(imageDataErr)
        );
        return fallbackResult;
      } catch {
        throw imageDataErr;
      }
    }
  }
  return withScopedMediaPipeConsoleFilterSync(() => detectFn(frameCanvas));
}

function extractMaxEyeLookScore(
  blendshapes:
    | Array<{ categories?: Array<{ categoryName?: string; score?: number }> }>
    | undefined
): number {
  const categories = blendshapes?.[0]?.categories;
  if (!categories) return 0;
  let maxScore = 0;
  for (const cat of categories) {
    if (
      cat.categoryName &&
      GAZE_BLENDSHAPE_NAMES.has(cat.categoryName) &&
      typeof cat.score === "number" &&
      cat.score > maxScore
    ) {
      maxScore = cat.score;
    }
  }
  return maxScore;
}

function extractHeadYawDegrees(
  matrix: { data?: number[] } | undefined
): number {
  const data = matrix?.data;
  if (!data || data.length < 11) return 0;
  const sinYaw = data[8];
  const cosYaw = data[10];
  if (!Number.isFinite(sinYaw) || !Number.isFinite(cosYaw)) return 0;
  const yawRad = Math.atan2(Math.abs(sinYaw), Math.max(1e-6, Math.abs(cosYaw)));
  return (yawRad * 180) / Math.PI;
}

/**
 * 100% browser-local MediaPipe proctoring hook using the warm singleton preloader
 * and stateless IMAGE mode on a 480x360 canvas. Never transmits video frames.
 */
export function useMalpracticeProctor({
  videoRef,
  stream = null,
  enabled,
  onEvent,
}: UseMalpracticeProctorOptions): UseMalpracticeProctorReturn {
  const [status, setStatus] = React.useState<ProctorStatus>("initializing");
  const [framesProcessed, setFramesProcessed] = React.useState<number>(0);
  const [faceCount, setFaceCount] = React.useState<number>(0);
  const [phoneDetected, setPhoneDetected] = React.useState<boolean>(false);
  const [lastError, setLastError] = React.useState<string | null>(null);

  const videoRefHolder = React.useRef(videoRef);
  const streamRef = React.useRef<MediaStream | null>(stream);
  const onEventRef = React.useRef(onEvent);
  const lastTabSwitchAtRef = React.useRef<number>(0);
  const blurTimerRef = React.useRef<number | null>(null);
  const unavailableSentRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    videoRefHolder.current = videoRef;
  }, [videoRef]);

  React.useEffect(() => {
    streamRef.current = stream;
  }, [stream]);

  React.useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  // Browser tab-visibility & deferred window-blur listeners (prevents double-strikes on single tab switch)
  React.useEffect(() => {
    if (!enabled || typeof document === "undefined" || typeof window === "undefined") {
      return;
    }

    const clearBlurTimer = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearBlurTimer();
        lastTabSwitchAtRef.current = Date.now();
        console.debug("[Proctor] Emit TAB_SWITCHED");
        onEventRef.current({ code: "TAB_SWITCHED" });
      }
    };

    const handleWindowFocus = () => {
      clearBlurTimer();
    };

    const handleWindowBlur = () => {
      if (document.hidden) return;
      if (Date.now() - lastTabSwitchAtRef.current <= TAB_BLUR_DEDUP_MS) {
        return;
      }
      clearBlurTimer();
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (!document.hidden && !document.hasFocus()) {
          console.debug("[Proctor] Emit WINDOW_BLUR");
          onEventRef.current({ code: "WINDOW_BLUR" });
        }
      }, WINDOW_BLUR_DEFER_MS);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      clearBlurTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [enabled]);

  // Warm singleton MediaPipe attachment + immediate first frame + periodic 500ms/650ms loops
  React.useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      unavailableSentRef.current = false;
      return;
    }

    let cancelled = false;
    let faceLandmarker: FaceLandmarker | null = null;
    let objectDetector: ObjectDetector | null = null;
    let faceIntervalId: number | null = null;
    let objectIntervalId: number | null = null;
    let attachedVideoEl: HTMLVideoElement | null = null;
    let onVideoFrameReady: (() => void) | null = null;

    let localFramesProcessed = 0;
    let lastKnownFaces = 0;
    let lastKnownPhones = 0;
    let lastWarnLogAt = 0;
    let lastFrameLogAt = 0;
    let lastCandidateLogAt = 0;
    let lastDeviceEmitAt = 0;
    let isObjectTickRunning = false;
    let initErrorMessage: string | null = null;

    const faceInputMode = { mode: "imageData" as "imageData" | "canvas" };
    const objectInputMode = { mode: "imageData" as "imageData" | "canvas" };

    let cameraBlockedStartAt: number | null = null;
    let faceAbsentStartAt: number | null = null;
    let gazeDeviationStartAt: number | null = null;
    let multiFaceStartAt: number | null = null;
    let multiFaceStreak = 0;
    let phoneStartAt: number | null = null;
    const deviceHitWindow: boolean[] = [];

    const lumaCanvas = document.createElement("canvas");
    lumaCanvas.width = LUMA_CANVAS_WIDTH;
    lumaCanvas.height = LUMA_CANVAS_HEIGHT;
    const lumaCtx = lumaCanvas.getContext("2d", { willReadFrequently: true });

    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = TARGET_FRAME_WIDTH;
    frameCanvas.height = INITIAL_FRAME_HEIGHT;
    const frameCtx = frameCanvas.getContext("2d", { willReadFrequently: true });

    const logSkipOrError = (reason: string, err?: unknown) => {
      if (cancelled) return;
      setLastError(reason);
      const nowMs = Date.now();
      if (nowMs - lastWarnLogAt >= WARN_THROTTLE_MS) {
        lastWarnLogAt = nowMs;
        if (err !== undefined) {
          console.warn("[Proctor] skip/error:", reason, err);
        } else {
          console.warn("[Proctor] skip/error:", reason);
        }
      }
    };

    const logFrameDebug = (faces: number, phones: number) => {
      const nowMs = Date.now();
      if (nowMs - lastFrameLogAt >= FRAME_DEBUG_THROTTLE_MS) {
        lastFrameLogAt = nowMs;
        console.debug("[Proctor] frame", { faces, phones });
      }
    };

    const markFrameProcessed = () => {
      localFramesProcessed += 1;
      setFramesProcessed(localFramesProcessed);
      setLastError(initErrorMessage);
    };

    const resetFaceTrackers = () => {
      faceAbsentStartAt = null;
      gazeDeviationStartAt = null;
      multiFaceStartAt = null;
      multiFaceStreak = 0;
    };

    const emitUnavailableOnce = (detail: string) => {
      if (cancelled) return;
      setLastError(detail);
      setStatus("unavailable");
      if (!unavailableSentRef.current) {
        unavailableSentRef.current = true;
        onEventRef.current({
          code: "PROCTOR_UNAVAILABLE",
          detail: detail.slice(0, 280),
        });
      }
    };

    const detachVideoListeners = () => {
      if (attachedVideoEl && onVideoFrameReady) {
        attachedVideoEl.removeEventListener("loadeddata", onVideoFrameReady);
        attachedVideoEl.removeEventListener("playing", onVideoFrameReady);
      }
      attachedVideoEl = null;
      onVideoFrameReady = null;
    };

    const cleanupLoops = () => {
      if (faceIntervalId !== null) {
        window.clearInterval(faceIntervalId);
        faceIntervalId = null;
      }
      if (objectIntervalId !== null) {
        window.clearInterval(objectIntervalId);
        objectIntervalId = null;
      }
      detachVideoListeners();
      // Keep singleton models warm in proctorPreloader — do NOT close detectors on unmount.
      faceLandmarker = null;
      objectDetector = null;
    };

    const runFaceTick = () => {
      if (cancelled || !faceLandmarker || !frameCtx) return;
      const video = videoRefHolder.current.current;
      ensureVideoStreamAttached(video, streamRef.current);

      if (!video) {
        logSkipOrError("videoRef.current is null");
        return;
      }

      const now = performance.now();
      const trackBlocked = isVideoTrackBlocked(video);
      if (trackBlocked) {
        resetFaceTrackers();
        setFaceCount(0);
        if (cameraBlockedStartAt === null) {
          cameraBlockedStartAt = now;
        } else if (now - cameraBlockedStartAt >= CAMERA_BLOCKED_SUSTAINED_MS) {
          const durationMs = Math.round(now - cameraBlockedStartAt);
          cameraBlockedStartAt = null;
          console.debug("[Proctor] Emit CAMERA_BLOCKED", { durationMs });
          onEventRef.current({
            code: "CAMERA_BLOCKED",
            duration_ms: durationMs,
          });
        }
        return;
      }

      const skipReason = getVideoSkipReason(video);
      if (skipReason) {
        logSkipOrError(skipReason);
        return;
      }

      const lumaBlocked = lumaCtx
        ? isCanvasCameraBlocked(video, lumaCanvas, lumaCtx)
        : false;

      if (lumaBlocked) {
        resetFaceTrackers();
        setFaceCount(0);
        if (cameraBlockedStartAt === null) {
          cameraBlockedStartAt = now;
        } else if (now - cameraBlockedStartAt >= CAMERA_BLOCKED_SUSTAINED_MS) {
          const durationMs = Math.round(now - cameraBlockedStartAt);
          cameraBlockedStartAt = null;
          console.debug("[Proctor] Emit CAMERA_BLOCKED", { durationMs });
          onEventRef.current({
            code: "CAMERA_BLOCKED",
            duration_ms: durationMs,
          });
        }
        return;
      }

      cameraBlockedStartAt = null;

      let result;
      try {
        result = detectFrameWithFallback(
          video,
          frameCanvas,
          frameCtx,
          faceInputMode,
          (source) => faceLandmarker!.detect(source)
        );
      } catch (err) {
        logSkipOrError(
          `FaceLandmarker.detect failed: ${formatErrorMessage(err)}`,
          err
        );
        return;
      }

      const detectedFaces = result.faceLandmarks?.length ?? 0;
      lastKnownFaces = detectedFaces;
      setFaceCount(detectedFaces);
      markFrameProcessed();
      logFrameDebug(lastKnownFaces, lastKnownPhones);

      if (detectedFaces === 0) {
        multiFaceStartAt = null;
        multiFaceStreak = 0;
        gazeDeviationStartAt = null;

        if (faceAbsentStartAt === null) {
          faceAbsentStartAt = now;
        } else if (now - faceAbsentStartAt >= FACE_ABSENT_SUSTAINED_MS) {
          const durationMs = Math.round(now - faceAbsentStartAt);
          faceAbsentStartAt = null;
          console.debug("[Proctor] Emit FACE_ABSENT", { durationMs });
          onEventRef.current({
            code: "FACE_ABSENT",
            duration_ms: durationMs,
          });
        }
        return;
      }

      faceAbsentStartAt = null;

      if (detectedFaces >= 2) {
        gazeDeviationStartAt = null;
        if (multiFaceStartAt === null) {
          multiFaceStartAt = now;
        }
        multiFaceStreak += 1;
        console.debug("[Proctor] Multiple faces streak", {
          streak: multiFaceStreak,
          required: MULTI_FACE_CONSECUTIVE_CHECKS,
          detectedFaces,
        });
        if (multiFaceStreak >= MULTI_FACE_CONSECUTIVE_CHECKS) {
          const durationMs = Math.max(0, Math.round(now - multiFaceStartAt));
          multiFaceStreak = 0;
          multiFaceStartAt = null;
          console.debug("[Proctor] Emit MULTIPLE_FACES", {
            detectedFaces,
            durationMs,
          });
          onEventRef.current({
            code: "MULTIPLE_FACES",
            detail: `${detectedFaces} faces detected in camera frame`,
            duration_ms: durationMs,
          });
        }
        return;
      }

      multiFaceStartAt = null;
      multiFaceStreak = 0;

      const maxEyeLook = extractMaxEyeLookScore(result.faceBlendshapes);
      const headYawDeg = extractHeadYawDegrees(
        result.facialTransformationMatrixes?.[0]
      );

      if (
        maxEyeLook > GAZE_BLENDSHAPE_THRESHOLD ||
        headYawDeg > HEAD_YAW_THRESHOLD_DEG
      ) {
        if (gazeDeviationStartAt === null) {
          gazeDeviationStartAt = now;
        } else if (now - gazeDeviationStartAt >= GAZE_DEVIATION_SUSTAINED_MS) {
          const durationMs = Math.round(now - gazeDeviationStartAt);
          gazeDeviationStartAt = null;
          console.debug("[Proctor] Emit GAZE_DEVIATION", { durationMs });
          onEventRef.current({
            code: "GAZE_DEVIATION",
            duration_ms: durationMs,
          });
        }
      } else {
        gazeDeviationStartAt = null;
      }
    };

    const runObjectTick = () => {
      if (cancelled || !objectDetector || !frameCtx || isObjectTickRunning) {
        return;
      }
      isObjectTickRunning = true;
      try {
        const video = videoRefHolder.current.current;
        ensureVideoStreamAttached(video, streamRef.current);

        const skipReason = getVideoSkipReason(video);
        if (skipReason || !video) {
          logSkipOrError(skipReason || "videoRef.current is null");
          return;
        }

        const now = performance.now();
        let objResult;
        try {
          objResult = detectFrameWithFallback(
            video,
            frameCanvas,
            frameCtx,
            objectInputMode,
            (source) => objectDetector!.detect(source)
          );
        } catch (err) {
          logSkipOrError(
            `ObjectDetector.detect failed: ${formatErrorMessage(err)}`,
            err
          );
          return;
        }

        let bestHitScore = 0;
        let bestDeviceLabel = "cell phone";
        let instantConfirm = false;
        let detectedDeviceCount = 0;
        let topCandidateScore = 0;
        let topCandidateLabel = "";

        for (const detection of objResult.detections ?? []) {
          let detectionMatchedDevice = false;
          for (const category of detection.categories ?? []) {
            const label = (category.categoryName || "").trim().toLowerCase();
            const score = typeof category.score === "number" ? category.score : 0;

            if (score >= DEVICE_CANDIDATE_LOG_SCORE && score > topCandidateScore) {
              topCandidateScore = score;
              topCandidateLabel = label || "unknown";
            }

            if (label === "cell phone" && score >= CELL_PHONE_MIN_SCORE) {
              detectionMatchedDevice = true;
              if (score >= CELL_PHONE_INSTANT_SCORE) {
                instantConfirm = true;
              }
              if (score > bestHitScore) {
                bestHitScore = score;
                bestDeviceLabel = "cell phone";
              }
            } else if (label === "remote" && score >= REMOTE_MIN_SCORE) {
              detectionMatchedDevice = true;
              if (score > bestHitScore) {
                bestHitScore = score;
                bestDeviceLabel = "cell phone / handheld device";
              }
            }
          }
          if (detectionMatchedDevice) {
            detectedDeviceCount += 1;
          }
        }

        const isHit = bestHitScore > 0;
        deviceHitWindow.push(isHit);
        if (deviceHitWindow.length > DEVICE_WINDOW_SIZE) {
          deviceHitWindow.shift();
        }
        const windowHits = deviceHitWindow.filter(Boolean).length;

        if (topCandidateScore >= DEVICE_CANDIDATE_LOG_SCORE) {
          const nowMs = Date.now();
          if (nowMs - lastCandidateLogAt >= DEVICE_CANDIDATE_LOG_THROTTLE_MS) {
            lastCandidateLogAt = nowMs;
            console.debug("[Proctor] device candidate", {
              label: topCandidateLabel,
              score: Math.round(topCandidateScore * 1000) / 1000,
              windowHits,
            });
          }
        }

        lastKnownPhones = detectedDeviceCount;
        markFrameProcessed();
        logFrameDebug(lastKnownFaces, lastKnownPhones);

        if (isHit) {
          setPhoneDetected(true);
          if (phoneStartAt === null) {
            phoneStartAt = now;
          }

          const shouldConfirm =
            instantConfirm || windowHits >= DEVICE_WINDOW_MIN_HITS;
          const nowMs = Date.now();
          if (
            shouldConfirm &&
            nowMs - lastDeviceEmitAt >= DEVICE_EMIT_THROTTLE_MS
          ) {
            const durationMs = Math.max(0, Math.round(now - phoneStartAt));
            const confidence = Math.round(bestHitScore * 1000) / 1000;
            lastDeviceEmitAt = nowMs;
            deviceHitWindow.length = 0;
            phoneStartAt = null;
            console.debug("[Proctor] Emit PROHIBITED_DEVICE", {
              deviceLabel: bestDeviceLabel,
              confidence,
              durationMs,
              instantConfirm,
              windowHits,
            });
            onEventRef.current({
              code: "PROHIBITED_DEVICE",
              device_label: bestDeviceLabel,
              confidence,
              duration_ms: durationMs,
            });
          }
        } else {
          setPhoneDetected(false);
          if (windowHits === 0) {
            phoneStartAt = null;
          }
        }
      } finally {
        isObjectTickRunning = false;
      }
    };

    async function startProctorLoops() {
      const cachedState = getProctorPreloadState();
      const cached = getCachedProctorModels();
      const isAlreadyWarm =
        cachedState.status === "ready" &&
        (Boolean(cached.faceLandmarker) || Boolean(cached.objectDetector));

      if (!isAlreadyWarm) {
        setStatus("initializing");
      }
      setFramesProcessed(0);
      setLastError(null);
      setFaceCount(0);
      setPhoneDetected(false);

      const models = isAlreadyWarm ? cached : await preloadProctorModels();
      if (cancelled) return;

      faceLandmarker = models.faceLandmarker;
      objectDetector = models.objectDetector;
      const preloadState = getProctorPreloadState();

      if (!faceLandmarker && !objectDetector) {
        emitUnavailableOnce(
          preloadState.errorMessage || "MediaPipe vision initialization failed"
        );
        return;
      }

      initErrorMessage = preloadState.errorMessage || null;
      if (initErrorMessage) {
        setLastError(initErrorMessage);
      }

      setStatus("active");
      console.debug("[Proctor] active (warm singleton)", {
        faceReady: Boolean(faceLandmarker),
        objectReady: Boolean(objectDetector),
        wasPreloaded: isAlreadyWarm,
      });

      // Run first detection immediately (0ms delay) if video is ready, plus hook loadeddata/playing
      const currentVideo = videoRefHolder.current.current;
      ensureVideoStreamAttached(currentVideo, streamRef.current);

      if (faceLandmarker && frameCtx) {
        if (isVideoReady(currentVideo)) {
          runFaceTick();
        }
        faceIntervalId = window.setInterval(runFaceTick, FACE_CHECK_INTERVAL_MS);
      }

      if (objectDetector && frameCtx) {
        if (isVideoReady(currentVideo)) {
          runObjectTick();
        }
        objectIntervalId = window.setInterval(
          runObjectTick,
          OBJECT_CHECK_INTERVAL_MS
        );
      }

      if (currentVideo && localFramesProcessed === 0) {
        attachedVideoEl = currentVideo;
        onVideoFrameReady = () => {
          if (cancelled || localFramesProcessed > 0) {
            detachVideoListeners();
            return;
          }
          if (isVideoReady(currentVideo)) {
            if (faceLandmarker) runFaceTick();
            if (objectDetector) runObjectTick();
            if (localFramesProcessed > 0) {
              detachVideoListeners();
            }
          }
        };
        currentVideo.addEventListener("loadeddata", onVideoFrameReady);
        currentVideo.addEventListener("playing", onVideoFrameReady);
      }
    }

    void startProctorLoops();

    return () => {
      cancelled = true;
      cleanupLoops();
    };
  }, [enabled]);

  return {
    status,
    framesProcessed: enabled ? framesProcessed : 0,
    faceCount: enabled ? faceCount : 0,
    phoneDetected: enabled ? phoneDetected : false,
    lastError,
  };
}

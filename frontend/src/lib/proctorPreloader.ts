"use client";

import type { FaceLandmarker, ObjectDetector } from "@mediapipe/tasks-vision";

export type ProctorPreloadStatus = "idle" | "loading" | "ready" | "error";

export interface ProctorPreloadState {
  status: ProctorPreloadStatus;
  errorMessage: string | null;
}

export interface CachedProctorModels {
  faceLandmarker: FaceLandmarker | null;
  objectDetector: ObjectDetector | null;
}

const MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const OBJECT_DETECTOR_MODEL_PRIMARY_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/float16/latest/efficientdet_lite2.tflite";
const OBJECT_DETECTOR_MODEL_FALLBACK_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

export const PROCTOR_FACE_DETECTION_CONFIDENCE = 0.35;
export const PROCTOR_FACE_PRESENCE_CONFIDENCE = 0.35;
export const PROCTOR_OBJECT_SCORE_THRESHOLD = 0.20;
export const PROCTOR_OBJECT_MAX_RESULTS = 6;
export const PROCTOR_OBJECT_CATEGORY_ALLOWLIST = ["cell phone", "remote"];

let activeConsolePatchCount = 0;
let originalConsoleError: typeof console.error | null = null;

function isHarmlessMediaPipeInfo(args: unknown[]): boolean {
  const first = typeof args[0] === "string" ? args[0] : "";
  return (
    first.includes("INFO: Created TensorFlow Lite XNNPACK delegate") ||
    first.includes("Created TensorFlow Lite XNNPACK delegate for CPU")
  );
}

function enterMediaPipeConsoleFilter(): void {
  if (typeof console === "undefined") return;
  if (activeConsolePatchCount === 0) {
    originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (isHarmlessMediaPipeInfo(args)) {
        console.debug(...args);
        return;
      }
      originalConsoleError?.apply(console, args);
    };
  }
  activeConsolePatchCount += 1;
}

function exitMediaPipeConsoleFilter(): void {
  if (typeof console === "undefined") return;
  activeConsolePatchCount = Math.max(0, activeConsolePatchCount - 1);
  if (activeConsolePatchCount === 0 && originalConsoleError) {
    console.error = originalConsoleError;
    originalConsoleError = null;
  }
}

export function withScopedMediaPipeConsoleFilterSync<T>(fn: () => T): T {
  enterMediaPipeConsoleFilter();
  try {
    return fn();
  } finally {
    exitMediaPipeConsoleFilter();
  }
}

export async function withScopedMediaPipeConsoleFilterAsync<T>(
  fn: () => Promise<T>
): Promise<T> {
  enterMediaPipeConsoleFilter();
  try {
    return await fn();
  } finally {
    exitMediaPipeConsoleFilter();
  }
}

function formatPreloadError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return String(err || "Unknown MediaPipe preload error");
}

let cachedModels: CachedProctorModels = {
  faceLandmarker: null,
  objectDetector: null,
};

let preloadState: ProctorPreloadState = {
  status: "idle",
  errorMessage: null,
};

let inFlightPreload: Promise<CachedProctorModels> | null = null;
const listeners = new Set<(state: ProctorPreloadState) => void>();

function updatePreloadState(next: ProctorPreloadState): void {
  preloadState = next;
  for (const listener of listeners) {
    listener(next);
  }
}

export function getCachedProctorModels(): CachedProctorModels {
  return cachedModels;
}

export function getProctorPreloadState(): ProctorPreloadState {
  return preloadState;
}

export function subscribeProctorPreloadState(
  listener: (state: ProctorPreloadState) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Module-level singleton preloader for MediaPipe FaceLandmarker and ObjectDetector (float16).
 * Deduplicates concurrent calls (including React StrictMode double-mounts) and caches warm models
 * across Green Room -> InterrogationArena transitions.
 */
export async function preloadProctorModels(): Promise<CachedProctorModels> {
  if (typeof window === "undefined") {
    return cachedModels;
  }

  if (
    preloadState.status === "ready" &&
    (cachedModels.faceLandmarker || cachedModels.objectDetector)
  ) {
    return cachedModels;
  }

  if (inFlightPreload) {
    return inFlightPreload;
  }

  updatePreloadState({ status: "loading", errorMessage: null });

  inFlightPreload = (async () => {
    try {
      const vision = await withScopedMediaPipeConsoleFilterAsync(() =>
        import("@mediapipe/tasks-vision")
      );
      const wasmFileset = await withScopedMediaPipeConsoleFilterAsync(() =>
        vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
      );

      type VisionModule = typeof import("@mediapipe/tasks-vision");
      type WasmFilesetType = Awaited<
        ReturnType<VisionModule["FilesetResolver"]["forVisionTasks"]>
      >;

      const createObjectDetectorWithFallback = async (
        v: VisionModule,
        fileset: WasmFilesetType
      ) => {
        const buildOptions = (modelAssetPath: string) => ({
          baseOptions: {
            modelAssetPath,
            delegate: "CPU" as const,
          },
          runningMode: "IMAGE" as const,
          scoreThreshold: PROCTOR_OBJECT_SCORE_THRESHOLD,
          maxResults: PROCTOR_OBJECT_MAX_RESULTS,
          categoryAllowlist: PROCTOR_OBJECT_CATEGORY_ALLOWLIST,
        });

        try {
          return await withScopedMediaPipeConsoleFilterAsync(() =>
            v.ObjectDetector.createFromOptions(
              fileset,
              buildOptions(OBJECT_DETECTOR_MODEL_PRIMARY_URL)
            )
          );
        } catch (lite2Err) {
          console.warn(
            "[Proctor] efficientdet_lite2 load failed, falling back to efficientdet_lite0:",
            lite2Err
          );
          return withScopedMediaPipeConsoleFilterAsync(() =>
            v.ObjectDetector.createFromOptions(
              fileset,
              buildOptions(OBJECT_DETECTOR_MODEL_FALLBACK_URL)
            )
          );
        }
      };

      const [faceResult, objectResult] = await Promise.allSettled([
        withScopedMediaPipeConsoleFilterAsync(() =>
          vision.FaceLandmarker.createFromOptions(wasmFileset, {
            baseOptions: {
              modelAssetPath: FACE_LANDMARKER_MODEL_URL,
              delegate: "CPU",
            },
            runningMode: "IMAGE",
            numFaces: 3,
            minFaceDetectionConfidence: PROCTOR_FACE_DETECTION_CONFIDENCE,
            minFacePresenceConfidence: PROCTOR_FACE_PRESENCE_CONFIDENCE,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
          })
        ),
        createObjectDetectorWithFallback(vision, wasmFileset),
      ]);

      const faceLandmarker =
        faceResult.status === "fulfilled" ? faceResult.value : null;
      const objectDetector =
        objectResult.status === "fulfilled" ? objectResult.value : null;

      const errors: string[] = [];
      if (faceResult.status === "rejected") {
        const msg = formatPreloadError(faceResult.reason);
        errors.push(msg);
        console.warn("[Proctor] FaceLandmarker preload error:", faceResult.reason);
      }
      if (objectResult.status === "rejected") {
        const msg = formatPreloadError(objectResult.reason);
        errors.push(msg);
        console.warn("[Proctor] ObjectDetector preload error:", objectResult.reason);
      }

      if (!faceLandmarker && !objectDetector) {
        const combined =
          errors.join(" | ") || "MediaPipe vision initialization failed";
        cachedModels = { faceLandmarker: null, objectDetector: null };
        updatePreloadState({ status: "error", errorMessage: combined });
        inFlightPreload = null;
        return cachedModels;
      }

      cachedModels = { faceLandmarker, objectDetector };
      updatePreloadState({
        status: "ready",
        errorMessage: errors.length > 0 ? errors.join(" | ") : null,
      });
      console.debug("[Proctor] Singleton models ready", {
        faceReady: Boolean(faceLandmarker),
        objectReady: Boolean(objectDetector),
      });
      return cachedModels;
    } catch (err) {
      const msg = formatPreloadError(err);
      console.warn("[Proctor] MediaPipe preload failed:", err);
      cachedModels = { faceLandmarker: null, objectDetector: null };
      updatePreloadState({ status: "error", errorMessage: msg });
      inFlightPreload = null;
      return cachedModels;
    }
  })();

  return inFlightPreload;
}

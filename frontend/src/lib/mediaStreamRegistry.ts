/**
 * Global active MediaStream & MediaRecorder registry for guaranteed hardware
 * shutoff (camera LED & browser microphone indicator) on call end, unmount,
 * React StrictMode double-mount, and page teardown.
 */

const activeStreams = new Set<MediaStream>();
const activeRecorders = new Set<MediaRecorder>();

/**
 * Registers an acquired MediaStream so it can be deterministically stopped
 * even if its owning component unmounts mid-acquisition.
 */
export function registerMediaStream(stream: MediaStream): MediaStream {
  activeStreams.add(stream);
  return stream;
}

/**
 * Stops and disables every audio/video track on a MediaStream and removes it
 * from the active registry.
 */
export function stopMediaStream(
  stream: MediaStream | null | undefined
): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.onended = null;
    track.onmute = null;
    track.onunmute = null;
    try {
      track.enabled = false;
    } catch {
      // ignore track disable errors
    }
    try {
      track.stop();
    } catch {
      // ignore track stop errors
    }
  }
  activeStreams.delete(stream);
}

/**
 * Registers an active MediaRecorder for global teardown safety.
 */
export function registerMediaRecorder(
  recorder: MediaRecorder
): MediaRecorder {
  activeRecorders.add(recorder);
  return recorder;
}

/**
 * Removes a MediaRecorder from the active registry once stopped cleanly.
 */
export function unregisterMediaRecorder(
  recorder: MediaRecorder | null | undefined
): void {
  if (!recorder) return;
  activeRecorders.delete(recorder);
}

/**
 * Force-stops all active MediaRecorders and clears their handlers.
 */
export function stopAllMediaRecorders(): void {
  for (const recorder of Array.from(activeRecorders)) {
    recorder.ondataavailable = null;
    recorder.onerror = null;
    recorder.onstop = null;
    try {
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    } catch {
      // ignore recorder stop errors
    }
  }
  activeRecorders.clear();
}

/**
 * Stops every active MediaRecorder, stops and disables every track on every
 * registered MediaStream, and cancels any active Web Speech synthesis.
 */
export function releaseAllInterviewHardware(): void {
  stopAllMediaRecorders();

  for (const stream of Array.from(activeStreams)) {
    stopMediaStream(stream);
  }
  activeStreams.clear();

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore synthesis cancel errors
    }
  }
}

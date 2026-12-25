// A hand-cranked stand-in for requestAnimationFrame: frames happen when a test says so.
import type { FrameScheduler } from '../lib/playbackController';

export interface ManualFrames {
  scheduler: FrameScheduler;
  /** Lets `ms` of time pass and runs the frame callbacks that were waiting for it. */
  tick: (ms: number) => void;
  /** Number of frame callbacks that have been asked for and not yet run or cancelled. */
  waiting: () => number;
}

export function manualFrames(): ManualFrames {
  const callbacks = new Map<number, (timeMs: number) => void>();
  let nextHandle = 1;
  let nowMs = 0;
  return {
    scheduler: {
      request: (callback) => {
        const handle = nextHandle;
        nextHandle += 1;
        callbacks.set(handle, callback);
        return handle;
      },
      cancel: (handle) => {
        callbacks.delete(handle);
      },
    },
    tick: (ms) => {
      nowMs += ms;
      const due = [...callbacks.values()];
      callbacks.clear();
      for (const callback of due) callback(nowMs);
    },
    waiting: () => callbacks.size,
  };
}

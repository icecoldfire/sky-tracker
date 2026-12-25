// The playback with a clock: advances the animated time frame by frame while playing and tells
// its subscribers. The frames come from an injected scheduler, so it runs without a browser.

import { initialPlayback, reducePlayback } from './playback';
import type { PlaybackAction, PlaybackState } from './playback';

/** `requestAnimationFrame` and `cancelAnimationFrame`, or a stand-in for them. */
export interface FrameScheduler {
  /** Asks for one call of `callback` with the time of the frame in milliseconds. */
  request: (callback: (timeMs: number) => void) => number;
  cancel: (handle: number) => void;
}

/**
 * The longest stretch of real time one frame may account for. A frame that comes later than
 * this (a busy main thread, a tab that was in the background) moves the sky by this much and no
 * more: the rest of the delay is not played, so that the sky does not jump.
 */
export const MAX_FRAME_GAP_MS = 250;
/** How often, in real time, `coarseOffsetMs` follows the animated time while playing. */
export const COARSE_INTERVAL_MS = 250;
/** With reduced motion the animated time moves in jumps this far apart in real time. */
export const REDUCED_MOTION_STEP_MS = 1000;

export interface PlaybackSnapshot extends PlaybackState {
  /**
   * The animated time as it was at most `COARSE_INTERVAL_MS` of real time ago: for what should
   * not be worked out again every frame (the placement of the dome's labels). Equal to
   * `offsetMs` whenever the playback is paused.
   */
  readonly coarseOffsetMs: number;
  /**
   * The animated time where the playback last rested: it follows `offsetMs` while paused and
   * stands still while playing. The tables are computed for this instant.
   */
  readonly settledOffsetMs: number;
}

/** What the user can do to the playback; time itself is advanced by the controller. */
export type PlaybackCommand = Exclude<PlaybackAction, { type: 'advance' }>;

export interface PlaybackController {
  getSnapshot: () => PlaybackSnapshot;
  /** Calls `listener` after every change; returns the function that ends the subscription. */
  subscribe: (listener: () => void) => () => void;
  dispatch: (command: PlaybackCommand) => void;
}

export interface PlaybackControllerOptions {
  scheduler: FrameScheduler;
  windowMs: number;
  /** Whether the user asked for reduced motion, asked again on every frame. */
  prefersReducedMotion: () => boolean;
}

export function createPlaybackController({
  scheduler,
  windowMs,
  prefersReducedMotion,
}: PlaybackControllerOptions): PlaybackController {
  let snapshot: PlaybackSnapshot = { ...initialPlayback(windowMs), coarseOffsetMs: 0, settledOffsetMs: 0 };
  const listeners = new Set<() => void>();
  /** Handle of the frame that has been asked for, if any. */
  let frame: number | null = null;
  let lastFrameAt: number | null = null;
  let lastCoarseAt: number | null = null;
  /** Real time that has passed but not yet been played, while waiting for a reduced-motion step. */
  let unplayedMs = 0;

  const publish = (state: PlaybackState, coarse: boolean): void => {
    const resting = !state.playing;
    const next: PlaybackSnapshot = {
      ...state,
      coarseOffsetMs: coarse || resting ? state.offsetMs : snapshot.coarseOffsetMs,
      settledOffsetMs: resting ? state.offsetMs : snapshot.settledOffsetMs,
    };
    const unchanged =
      next.offsetMs === snapshot.offsetMs &&
      next.playing === snapshot.playing &&
      next.speedId === snapshot.speedId &&
      next.windowMs === snapshot.windowMs &&
      next.coarseOffsetMs === snapshot.coarseOffsetMs &&
      next.settledOffsetMs === snapshot.settledOffsetMs;
    if (unchanged) return;
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };

  /** Real time to play for a frame that comes `elapsedMs` after the previous one. */
  const playable = (elapsedMs: number): number => {
    if (!prefersReducedMotion()) {
      unplayedMs = 0;
      return elapsedMs;
    }
    unplayedMs += elapsedMs;
    const steps = Math.floor(unplayedMs / REDUCED_MOTION_STEP_MS);
    unplayedMs -= steps * REDUCED_MOTION_STEP_MS;
    return steps * REDUCED_MOTION_STEP_MS;
  };

  const onFrame = (timeMs: number): void => {
    frame = null;
    const elapsedMs = lastFrameAt === null ? 0 : Math.min(Math.max(0, timeMs - lastFrameAt), MAX_FRAME_GAP_MS);
    lastFrameAt = timeMs;
    const coarse = lastCoarseAt === null || timeMs - lastCoarseAt >= COARSE_INTERVAL_MS;
    if (coarse) lastCoarseAt = timeMs;
    publish(reducePlayback(snapshot, { type: 'advance', elapsedMs: playable(elapsedMs) }), coarse);
    schedule();
  };

  /** Keeps exactly one frame asked for while playing, and none while paused. */
  function schedule(): void {
    if (snapshot.playing && frame === null) {
      frame = scheduler.request(onFrame);
    } else if (!snapshot.playing) {
      if (frame !== null) scheduler.cancel(frame);
      frame = null;
      lastFrameAt = null;
      lastCoarseAt = null;
      unplayedMs = 0;
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch: (command) => {
      publish(reducePlayback(snapshot, command), true);
      schedule();
    },
  };
}

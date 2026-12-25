import { describe, expect, it, vi } from 'vitest';
import { manualFrames } from '../test/frames';
import {
  COARSE_INTERVAL_MS,
  MAX_FRAME_GAP_MS,
  REDUCED_MOTION_STEP_MS,
  createPlaybackController,
} from './playbackController';

const HOUR_MS = 3_600_000;
const WINDOW_MS = 24 * HOUR_MS;
const FRAME_MS = 16;
/** Animated milliseconds per real millisecond at the default speed, 10 min/s. */
const DEFAULT_RATE = 600;

function setup(reducedMotion = false) {
  const frames = manualFrames();
  let reduced = reducedMotion;
  const controller = createPlaybackController({
    scheduler: frames.scheduler,
    windowMs: WINDOW_MS,
    prefersReducedMotion: () => reduced,
  });
  return {
    frames,
    controller,
    setReducedMotion: (next: boolean) => {
      reduced = next;
    },
  };
}

describe('createPlaybackController', () => {
  it('starts paused at the start and asks for no frame', () => {
    const { frames, controller } = setup();
    expect(controller.getSnapshot()).toMatchObject({
      offsetMs: 0,
      playing: false,
      coarseOffsetMs: 0,
      settledOffsetMs: 0,
    });
    expect(frames.waiting()).toBe(0);
  });

  it('advances with every frame while playing, by the real time between the frames', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    expect(frames.waiting()).toBe(1);
    // The first frame only sets the reference time.
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(0);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(FRAME_MS * DEFAULT_RATE);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(2 * FRAME_MS * DEFAULT_RATE);
    expect(frames.waiting()).toBe(1);
  });

  it('stops asking for frames when paused, and does not count the pause as playing time', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    controller.dispatch({ type: 'pause' });
    expect(frames.waiting()).toBe(0);
    const pausedAt = controller.getSnapshot().offsetMs;
    frames.tick(10_000);
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(pausedAt);
  });

  it('stops by itself at the end of the window', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'seek', offsetMs: WINDOW_MS - 1000 });
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot()).toMatchObject({ offsetMs: WINDOW_MS, playing: false, settledOffsetMs: WINDOW_MS });
    expect(frames.waiting()).toBe(0);
  });

  it('does not let a late frame make the sky jump', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(60_000);
    expect(controller.getSnapshot().offsetMs).toBe(MAX_FRAME_GAP_MS * DEFAULT_RATE);
  });

  it('keeps the settled time still while playing and moves it when the playback rests', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'seek', offsetMs: HOUR_MS });
    expect(controller.getSnapshot().settledOffsetMs).toBe(HOUR_MS);
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    controller.dispatch({ type: 'step', steps: 1 });
    expect(controller.getSnapshot().settledOffsetMs).toBe(HOUR_MS);
    controller.dispatch({ type: 'pause' });
    const { offsetMs, settledOffsetMs } = controller.getSnapshot();
    expect(settledOffsetMs).toBe(offsetMs);
    expect(offsetMs).toBeGreaterThan(HOUR_MS);
  });

  it('lets the coarse time follow at most every quarter of a second while playing', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    const framesPerInterval = Math.ceil(COARSE_INTERVAL_MS / FRAME_MS);
    for (let i = 1; i < framesPerInterval; i++) {
      frames.tick(FRAME_MS);
      expect(controller.getSnapshot().coarseOffsetMs).toBe(0);
    }
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().coarseOffsetMs).toBe(controller.getSnapshot().offsetMs);
    controller.dispatch({ type: 'pause' });
    expect(controller.getSnapshot().coarseOffsetMs).toBe(controller.getSnapshot().offsetMs);
  });

  it('follows a seek with the coarse time at once, also while playing', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    controller.dispatch({ type: 'seek', offsetMs: 5 * HOUR_MS });
    expect(controller.getSnapshot()).toMatchObject({ playing: true, coarseOffsetMs: 5 * HOUR_MS });
  });

  it('moves in whole steps of a second when reduced motion is asked for', () => {
    const { frames, controller } = setup(true);
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    const framesPerStep = Math.floor(REDUCED_MOTION_STEP_MS / FRAME_MS);
    for (let i = 0; i < framesPerStep; i++) frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(0);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(REDUCED_MOTION_STEP_MS * DEFAULT_RATE);
  });

  it('takes a change of the reduced-motion preference into account while playing', () => {
    const { frames, controller, setReducedMotion } = setup(true);
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(0);
    setReducedMotion(false);
    frames.tick(FRAME_MS);
    expect(controller.getSnapshot().offsetMs).toBe(FRAME_MS * DEFAULT_RATE);
  });

  it('returns to the start, paused, when another window is planned', () => {
    const { frames, controller } = setup();
    controller.dispatch({ type: 'play' });
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    controller.dispatch({ type: 'setWindow', windowMs: 12 * HOUR_MS });
    expect(controller.getSnapshot()).toMatchObject({
      offsetMs: 0,
      playing: false,
      windowMs: 12 * HOUR_MS,
      coarseOffsetMs: 0,
      settledOffsetMs: 0,
    });
    expect(frames.waiting()).toBe(0);
  });

  it('tells its subscribers about changes, and only about changes', () => {
    const { frames, controller } = setup();
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    controller.dispatch({ type: 'pause' });
    expect(listener).not.toHaveBeenCalled();
    controller.dispatch({ type: 'play' });
    expect(listener).toHaveBeenCalledTimes(1);
    frames.tick(FRAME_MS);
    frames.tick(FRAME_MS);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    frames.tick(FRAME_MS);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEED_ID,
  PAGE_STEPS,
  SPEED_IDS,
  STEP_MS,
  initialPlayback,
  reducePlayback,
  speedRate,
} from './playback';
import type { PlaybackAction, PlaybackState } from './playback';

const HOUR_MS = 3_600_000;
const WINDOW_MS = 24 * HOUR_MS;

const start = initialPlayback(WINDOW_MS);
const run = (state: PlaybackState, ...actions: PlaybackAction[]): PlaybackState =>
  actions.reduce(reducePlayback, state);

describe('speeds', () => {
  it('offers 1 min/s, 10 min/s, 1 h/s and 6 h/s', () => {
    expect(SPEED_IDS.map((id) => [id, speedRate(id)])).toEqual([
      ['1min', 60],
      ['10min', 600],
      ['1h', 3600],
      ['6h', 21_600],
    ]);
  });

  it('steps by ten minutes, and by an hour for a page', () => {
    expect(STEP_MS).toBe(600_000);
    expect(PAGE_STEPS * STEP_MS).toBe(HOUR_MS);
  });
});

describe('reducePlayback', () => {
  it('starts paused at the start of the window, at the default speed', () => {
    expect(start).toEqual({ offsetMs: 0, playing: false, speedId: DEFAULT_SPEED_ID, windowMs: WINDOW_MS });
  });

  it('plays, pauses and toggles', () => {
    expect(run(start, { type: 'play' }).playing).toBe(true);
    expect(run(start, { type: 'play' }, { type: 'pause' }).playing).toBe(false);
    expect(run(start, { type: 'toggle' }).playing).toBe(true);
    expect(run(start, { type: 'toggle' }, { type: 'toggle' }).playing).toBe(false);
  });

  it('advances by the elapsed time multiplied by the speed, only while playing', () => {
    expect(run(start, { type: 'advance', elapsedMs: 1000 })).toBe(start);
    const playing = run(start, { type: 'play' }, { type: 'advance', elapsedMs: 1000 });
    expect(playing.offsetMs).toBe(600_000);
    const fast = run(start, { type: 'setSpeed', speedId: '6h' }, { type: 'play' }, { type: 'advance', elapsedMs: 500 });
    expect(fast.offsetMs).toBe(3 * HOUR_MS);
  });

  it('stops at the end of the window instead of starting over', () => {
    const ended = run(
      start,
      { type: 'seek', offsetMs: WINDOW_MS - 60_000 },
      { type: 'play' },
      { type: 'advance', elapsedMs: 1000 },
    );
    expect(ended).toMatchObject({ offsetMs: WINDOW_MS, playing: false });
    expect(run(ended, { type: 'advance', elapsedMs: 1000 })).toBe(ended);
  });

  it('starts over when asked to play at the end', () => {
    const ended = run(start, { type: 'seek', offsetMs: WINDOW_MS });
    expect(run(ended, { type: 'play' })).toMatchObject({ offsetMs: 0, playing: true });
    expect(run(ended, { type: 'toggle' })).toMatchObject({ offsetMs: 0, playing: true });
  });

  it('clamps a seek to the window and keeps playing unless it reaches the end', () => {
    expect(run(start, { type: 'seek', offsetMs: -5 }).offsetMs).toBe(0);
    expect(run(start, { type: 'seek', offsetMs: WINDOW_MS + 5 }).offsetMs).toBe(WINDOW_MS);
    expect(run(start, { type: 'play' }, { type: 'seek', offsetMs: HOUR_MS })).toMatchObject({
      offsetMs: HOUR_MS,
      playing: true,
    });
    expect(run(start, { type: 'play' }, { type: 'seek', offsetMs: WINDOW_MS }).playing).toBe(false);
  });

  it('steps back and forward by ten minutes, inside the window', () => {
    expect(run(start, { type: 'step', steps: 1 }).offsetMs).toBe(STEP_MS);
    expect(run(start, { type: 'step', steps: PAGE_STEPS }).offsetMs).toBe(HOUR_MS);
    expect(run(start, { type: 'step', steps: -1 }).offsetMs).toBe(0);
    expect(run(start, { type: 'seek', offsetMs: WINDOW_MS }, { type: 'step', steps: 1 }).offsetMs).toBe(WINDOW_MS);
  });

  it('goes back to the start, paused', () => {
    const state = run(start, { type: 'play' }, { type: 'advance', elapsedMs: 2000 }, { type: 'toStart' });
    expect(state).toMatchObject({ offsetMs: 0, playing: false });
  });

  it('keeps the speed but returns to the start when another window is planned', () => {
    const state = run(
      start,
      { type: 'setSpeed', speedId: '1h' },
      { type: 'play' },
      { type: 'advance', elapsedMs: 2000 },
      { type: 'setWindow', windowMs: 12 * HOUR_MS },
    );
    expect(state).toEqual({ offsetMs: 0, playing: false, speedId: '1h', windowMs: 12 * HOUR_MS });
  });
});

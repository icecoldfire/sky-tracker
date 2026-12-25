// Playing the planned window as an animation: the state of the playback and how it changes.
// Pure; `playbackController` adds the clock.

import { MS_PER_HOUR, MS_PER_MINUTE, MS_PER_SECOND } from './duration';

export const SPEED_IDS = ['1min', '10min', '1h', '6h'] as const;
export type SpeedId = (typeof SPEED_IDS)[number];

/** How much faster than the clock the animation runs: seconds of sky per second of watching. */
const SPEED_RATES: Readonly<Record<SpeedId, number>> = {
  '1min': MS_PER_MINUTE / MS_PER_SECOND,
  '10min': (10 * MS_PER_MINUTE) / MS_PER_SECOND,
  '1h': MS_PER_HOUR / MS_PER_SECOND,
  '6h': (6 * MS_PER_HOUR) / MS_PER_SECOND,
};

export const DEFAULT_SPEED_ID: SpeedId = '10min';

/** What one press of "step back" or "step forward", or of an arrow key, moves the time by. */
export const STEP_MS = 10 * MS_PER_MINUTE;
/** Steps taken by Page Up and Page Down: one hour. */
export const PAGE_STEPS = MS_PER_HOUR / STEP_MS;

export interface PlaybackState {
  /** Animated time, as milliseconds after the start of the window: 0..windowMs. */
  readonly offsetMs: number;
  readonly playing: boolean;
  readonly speedId: SpeedId;
  /** Length of the window that is played. */
  readonly windowMs: number;
}

export type PlaybackAction =
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'toggle' }
  /** Jump to an offset; it is clamped to the window. */
  | { readonly type: 'seek'; readonly offsetMs: number }
  /** Move by whole steps of `STEP_MS`, negative for back. */
  | { readonly type: 'step'; readonly steps: number }
  | { readonly type: 'toStart' }
  | { readonly type: 'setSpeed'; readonly speedId: SpeedId }
  /** Another window is planned: back to its start, paused. */
  | { readonly type: 'setWindow'; readonly windowMs: number }
  /** `elapsedMs` of real time have passed while playing. */
  | { readonly type: 'advance'; readonly elapsedMs: number };

export function initialPlayback(windowMs: number): PlaybackState {
  return { offsetMs: 0, playing: false, speedId: DEFAULT_SPEED_ID, windowMs };
}

export function speedRate(speedId: SpeedId): number {
  return SPEED_RATES[speedId];
}

/** At `offsetMs`, clamped to the window; playback ends there, it never wraps around. */
function at(state: PlaybackState, offsetMs: number): PlaybackState {
  const clamped = Math.min(state.windowMs, Math.max(0, offsetMs));
  return { ...state, offsetMs: clamped, playing: state.playing && clamped < state.windowMs };
}

function play(state: PlaybackState): PlaybackState {
  // Play at the end of the window starts over: the only way the animation ever returns to the
  // start is by the user asking for it.
  return { ...state, playing: true, offsetMs: state.offsetMs >= state.windowMs ? 0 : state.offsetMs };
}

export function reducePlayback(state: PlaybackState, action: PlaybackAction): PlaybackState {
  switch (action.type) {
    case 'play':
      return play(state);
    case 'pause':
      return { ...state, playing: false };
    case 'toggle':
      return state.playing ? { ...state, playing: false } : play(state);
    case 'seek':
      return at(state, action.offsetMs);
    case 'step':
      return at(state, state.offsetMs + action.steps * STEP_MS);
    case 'toStart':
      return { ...state, offsetMs: 0, playing: false };
    case 'setSpeed':
      return { ...state, speedId: action.speedId };
    case 'setWindow':
      return { ...state, offsetMs: 0, playing: false, windowMs: action.windowMs };
    case 'advance':
      return state.playing ? at(state, state.offsetMs + action.elapsedMs * speedRate(state.speedId)) : state;
  }
}

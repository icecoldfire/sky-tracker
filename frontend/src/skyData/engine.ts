// The sky engine: the part of the app that runs the sky service (`../astro/service`). This
// module is its protocol only, and deliberately imports no astronomy: the browser runs the
// service in a worker (`engineClient`, `engine.worker`), so that the series and tables it needs
// are loaded there and not with the page. Tests run it in place (`directEngine`).

import type { AstroInputReason, InstantPosition } from '../astro/service';
import type {
  Observer,
  PassesParams,
  PassesResult,
  SkyObject,
  SkyParams,
  SkyResult,
  TrackParams,
  TrackResult,
} from '../model/types';

/** Parameters of the positions at one instant, which is used to the millisecond. */
export type PositionsParams = Observer & {
  /** The instant as milliseconds since the Unix epoch. */
  readonly timeMs: number;
};

export type EngineJob =
  | { readonly kind: 'sky'; readonly objects: readonly SkyObject[]; readonly params: SkyParams }
  | { readonly kind: 'passes'; readonly objects: readonly SkyObject[]; readonly params: PassesParams }
  | { readonly kind: 'track'; readonly object: SkyObject; readonly params: TrackParams }
  | { readonly kind: 'positions'; readonly objects: readonly SkyObject[]; readonly params: PositionsParams };

/** Why a job produced no answer. */
export type EngineFailure =
  /** A value of the job is outside what the service accepts. */
  | { readonly kind: 'invalid_input'; readonly reason: AstroInputReason }
  /** The calculation itself failed; `message` is its technical account, in English. */
  | { readonly kind: 'failed'; readonly message: string };

export type EngineOutcome =
  | { readonly kind: 'sky'; readonly value: SkyResult }
  | { readonly kind: 'passes'; readonly value: PassesResult }
  | { readonly kind: 'track'; readonly value: TrackResult }
  | { readonly kind: 'positions'; readonly value: InstantPosition[] }
  | { readonly kind: 'error'; readonly failure: EngineFailure };

/** One job on its way to the engine's worker; `id` pairs the answer with it. */
export interface EngineTask {
  readonly id: number;
  readonly job: EngineJob;
}

export interface EngineAnswer {
  readonly id: number;
  readonly outcome: EngineOutcome;
}

/** A job of one kind as its caller gives it: without the kind, which the method says. */
type JobOf<K extends EngineJob['kind']> = Omit<Extract<EngineJob, { kind: K }>, 'kind'>;

/**
 * Runs the sky service. Every call answers later; an aborted call rejects with an abort error.
 * Failures are `SkyDataError`s of kind `invalid_input`, `engine` or `failed`.
 */
export interface SkyEngine {
  sky: (job: JobOf<'sky'>, signal: AbortSignal) => Promise<SkyResult>;
  passes: (job: JobOf<'passes'>, signal: AbortSignal) => Promise<PassesResult>;
  track: (job: JobOf<'track'>, signal: AbortSignal) => Promise<TrackResult>;
  /** Where the objects are at one instant, in the order given: what an animation asks every frame. */
  positions: (job: JobOf<'positions'>, signal: AbortSignal) => Promise<InstantPosition[]>;
}

/** Picks the value out of an outcome of the expected kind. */
export type Accept<T> = (outcome: EngineOutcome) => T | undefined;

export const acceptSky: Accept<SkyResult> = (outcome) => (outcome.kind === 'sky' ? outcome.value : undefined);
export const acceptPasses: Accept<PassesResult> = (outcome) => (outcome.kind === 'passes' ? outcome.value : undefined);
export const acceptTrack: Accept<TrackResult> = (outcome) => (outcome.kind === 'track' ? outcome.value : undefined);
export const acceptPositions: Accept<InstantPosition[]> = (outcome) =>
  outcome.kind === 'positions' ? outcome.value : undefined;

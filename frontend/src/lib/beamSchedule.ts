// The crossings of the beam as the lists show them. The engine works out which culminations matter
// for the beam and when an object enters and leaves it (`PassesResult.beam_culminations`); here
// they are joined to the passes above the minimum altitude, picked and counted.

import type { BeamCrossing, Pass, WindowCulmination } from '../model/types';
import { samePointing } from './beam';
import type { Pointing } from './beam';
import { compareEntries } from './timeline';
import type { ScheduleEntry } from './timeline';

/** The pointing together with the latitude it is used at. */
export interface Beam {
  pointing: Pointing;
  latDeg: number;
}

/**
 * Whether there is an answer for the dishes as they point now: `current`, or it is being worked out,
 * or that failed.
 */
export type BeamAnswer = 'current' | 'working' | 'failed';

/** Judges the latest answer, which was worked out for `answered`, against where the dishes point now. */
export function beamAnswerFor(now: Pointing | null, answered: Pointing | null | undefined, failed: boolean): BeamAnswer {
  if (now === null || (answered && samePointing(now, answered))) return 'current';
  return failed ? 'failed' : 'working';
}

/** The beam during a planned window. */
export interface WindowBeam extends Beam {
  answer: BeamAnswer;
  /** The culminations that matter for the beam; none as long as the answer is not current. */
  culminations: readonly WindowCulmination[];
}

export const crossesBeam = (crossing: BeamCrossing): boolean => crossing.kind !== 'miss';

/**
 * Whether the source is on its way through the beam at `atMs`. Not said of one that never leaves
 * the beam: it has no crossing that begins or ends.
 */
export function isInProgress(crossing: BeamCrossing, atMs: number): boolean {
  return crossing.kind === 'crossing' && Date.parse(crossing.entry) <= atMs && atMs <= Date.parse(crossing.exit);
}

/** A culmination that matters for the beam, with the pass it belongs to. */
export type BeamScheduleEntry = ScheduleEntry & WindowCulmination;

/**
 * The pass a culmination belongs to. One outside the window belongs to the pass that the window
 * cuts off on that side. A culmination below the minimum altitude belongs to none.
 */
function passOf({ object, transit, below_min_alt }: WindowCulmination, passes: readonly Pass[]): Pass | null {
  if (below_min_alt) return null;
  const atMs = Date.parse(transit.time);
  const holds = (pass: Pass): boolean =>
    pass.object.id === object.id &&
    (atMs >= Date.parse(pass.start) || pass.starts_before_window) &&
    (atMs <= Date.parse(pass.end) || pass.ends_after_window);
  return passes.find(holds) ?? null;
}

/** The culminations that matter for the beam, each with its pass, by time. */
export function buildBeamSchedule(
  passes: readonly Pass[],
  culminations: readonly WindowCulmination[],
): BeamScheduleEntry[] {
  return culminations.map((entry) => ({ ...entry, pass: passOf(entry, passes) })).sort(compareEntries);
}

/** How many objects are in the beam at some moment of the window; one that crosses twice counts once. */
export function countInBeam(culminations: readonly WindowCulmination[]): number {
  return new Set(culminations.filter(({ crossing }) => crossesBeam(crossing)).map(({ object }) => object.id)).size;
}

/**
 * The schedule entries that are in the beam at or after `afterMs`, in time order: one still
 * crossing at that moment counts, one that has already left does not.
 */
export function upcomingInBeam(entries: readonly BeamScheduleEntry[], afterMs: number): BeamScheduleEntry[] {
  return entries.filter(
    ({ crossing }) =>
      crossing.kind === 'stays' || (crossing.kind === 'crossing' && Date.parse(crossing.exit) >= afterMs),
  );
}

/** The schedule entries whose transit is at or after `afterMs`. */
export function upcomingTransits<T extends ScheduleEntry>(entries: readonly T[], afterMs: number): T[] {
  return entries.filter((entry) => Date.parse(entry.transit.time) >= afterMs);
}

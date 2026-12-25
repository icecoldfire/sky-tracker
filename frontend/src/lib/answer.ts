// Which question an answer or a failure belongs to. Every part of the page that shows worked-out
// data judges it here, against what the controls ask for now.

import type { SkyDataError } from '../skyData/skyData';
import { samePointing } from './beam';
import type { Pointing } from '../astro/pointing';

/**
 * The settings of a question, as far as an answer to other settings would mislead. The instant is
 * not among them: the clock moves on every minute and the animation many times a second, and the
 * page says of which instant its lists are.
 */
export interface Settings {
  /** The observer and the catalogue. */
  place: string;
  /** The rest of the plan that the calculation depends on: start, length, minimum altitude. */
  plan: string;
  /** Where the dishes point; null while that is off. */
  pointing: Pointing | null;
}

/** An answer with the settings it was asked for. */
interface Answered<T> {
  settings: Settings;
  data: T;
}

/** A failure with the settings of the question that failed. */
interface Failed {
  settings: Settings;
  error: SkyDataError;
}

/** The last answer and, when a later question failed, that failure. */
export interface Outcome<T> {
  answer: Answered<T> | undefined;
  failure: Failed | undefined;
}

/**
 * What the last answer is to the question the controls ask now:
 *
 * - `first`: there is no answer yet;
 * - `current`: it may be shown as it is;
 * - `updating`: it is for other settings, and the one for these is on its way;
 * - `failed`: there is none that may be shown, and the question failed.
 */
export type Standing = 'first' | 'current' | 'updating' | 'failed';

const samePointings = (a: Pointing | null, b: Pointing | null): boolean =>
  a === b || (a !== null && b !== null && samePointing(a, b));

const sameSettings = (a: Settings, b: Settings): boolean =>
  a.place === b.place && a.plan === b.plan && samePointings(a.pointing, b.pointing);

/** The failure of the question the controls ask now; one of an earlier question does not count. */
export function failureNow(asked: Settings, { failure }: Outcome<unknown>): SkyDataError | undefined {
  return failure !== undefined && sameSettings(asked, failure.settings) ? failure.error : undefined;
}

/**
 * How everything but the beam in the answer stands. An answer for another place is wrong when the
 * new question fails. One for another plan is only another plan, which it names itself: it then
 * stays, next to the notice that the update failed.
 */
export function standingOf(asked: Settings, outcome: Outcome<unknown>): Standing {
  const { answer } = outcome;
  const failed = failureNow(asked, outcome) !== undefined;
  if (answer === undefined) return failed ? 'failed' : 'first';
  if (answer.settings.place !== asked.place) return failed ? 'failed' : 'updating';
  return answer.settings.plan === asked.plan || failed ? 'current' : 'updating';
}

/**
 * How what the answer says of the beam stands: like the rest, and it is wrong for any other
 * pointing. With the pointing off nothing is said of the beam.
 */
export function beamStandingOf(asked: Settings, outcome: Outcome<unknown>): Standing {
  const standing = standingOf(asked, outcome);
  if (standing !== 'current' || asked.pointing === null) return standing;
  if (samePointings(asked.pointing, outcome.answer?.settings.pointing ?? null)) return 'current';
  return failureNow(asked, outcome) === undefined ? 'updating' : 'failed';
}

/**
 * How a part stands that also marks what is in the beam: old marks make it old, but when they could
 * not be worked out it does without them.
 */
export function standingWithMarks(standing: Standing, beamStanding: Standing): Standing {
  return standing === 'current' && beamStanding !== 'failed' ? beamStanding : standing;
}

/** What a part of the page needs to know of the calculation behind it. */
export interface PartState {
  standing: Standing;
  /** The calculation is taking so long that the part says it is waiting. */
  slow: boolean;
}

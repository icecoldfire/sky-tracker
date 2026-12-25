// Conversion between calendar timestamps (`Date`) and Julian dates.

import { roundHalfAwayFromZero } from './numeric';
import { MS_PER_SECOND, jdFromUnixSeconds, unixSecondsFromJd } from './time';

/** Years that an ISO-8601 timestamp writes with exactly four digits. */
const FIRST_FOUR_DIGIT_YEAR = 0;
const LAST_FOUR_DIGIT_YEAR = 9999;
/** Length of `2026-12-24T18:30:00`, the part of `Date.prototype.toISOString` down to the second. */
const ISO_SECONDS_LENGTH = 19;

/** Julian date (UT) of a timestamp. */
export function jdFromDate(date: Date): number {
  return jdFromUnixSeconds(date.getTime() / MS_PER_SECOND);
}

/**
 * Timestamp of a Julian date, rounded to the nearest second (halves away from zero); `null` if
 * it is not representable.
 *
 * Representable here means a year of four digits, 0000–9999: ISO-8601 writes other years with a
 * sign and more digits. No computation of this library gets anywhere near either limit.
 */
export function dateFromJd(jd: number): Date | null {
  const seconds = roundHalfAwayFromZero(unixSecondsFromJd(jd));
  const date = new Date(seconds * MS_PER_SECOND);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  return year >= FIRST_FOUR_DIGIT_YEAR && year <= LAST_FOUR_DIGIT_YEAR ? date : null;
}

/** ISO-8601 UTC string with whole seconds, e.g. `2026-12-24T18:30:00Z`; `null` if not representable. */
export function formatJd(jd: number): string | null {
  const date = dateFromJd(jd);
  return date === null ? null : `${date.toISOString().slice(0, ISO_SECONDS_LENGTH)}Z`;
}

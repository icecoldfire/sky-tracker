// Helpers shared by the unit tests.

import { expect } from 'vitest';
import { DEG_PER_HOUR, fromSexagesimal } from './angles';
import { HOURS_PER_DAY, SIDEREAL_DEG_PER_DAY } from './time';

/** Tolerance for values that should agree up to floating-point rounding. */
const ROUNDING_TOLERANCE = 1e-9;

/** Rotation of the Earth with respect to the stars, degrees per (solar) hour: 15.041069°. */
export const SIDEREAL_DEG_PER_HOUR = SIDEREAL_DEG_PER_DAY / HOURS_PER_DAY;

/** Assert that two numbers agree up to floating-point rounding. */
export function assertClose(actual: number, expected: number): void {
  expect(Math.abs(actual - expected), `${actual} is not ${expected}`).toBeLessThanOrEqual(ROUNDING_TOLERANCE);
}

/** Assert that two numbers are exactly the same value. */
export function assertSame(actual: number, expected: number): void {
  expect(Object.is(actual, expected), `${actual} is not exactly ${expected}`).toBe(true);
}

/** Right ascension in degrees from hours, minutes and seconds. */
export function hms(h: number, m: number, s: number): number {
  return fromSexagesimal(h, m, s) * DEG_PER_HOUR;
}

/** Degrees from a sign and the magnitudes of degrees, arcminutes and arcseconds. */
export function dms(sign: 1 | -1, d: number, m: number, s: number): number {
  return sign * fromSexagesimal(d, m, s);
}

/** Last month that Meeus counts as month 13 or 14 of the preceding year (eq. 7.1). */
const LAST_MONTH_OF_PRECEDING_YEAR = 2;
const MONTHS_PER_YEAR = 12;

/** Julian date of a Gregorian calendar date; `day` may carry a fraction (Meeus eq. 7.1). */
export function julianDay(year: number, month: number, day: number): number {
  const shifted = month <= LAST_MONTH_OF_PRECEDING_YEAR;
  const y = shifted ? year - 1 : year;
  const m = shifted ? month + MONTHS_PER_YEAR : month;
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

// Helpers shared by the unit tests.

import { expect } from 'vitest';
import { DEG_PER_HOUR, fromSexagesimal } from './angles';

/** Tolerance for values that should agree up to floating-point rounding. */
const ROUNDING_TOLERANCE = 1e-9;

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

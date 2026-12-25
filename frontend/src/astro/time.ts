// Time scales: Julian date and sidereal time (Meeus, *Astronomical Algorithms*, ch. 7 and 12).

import { FULL_TURN_DEG, norm360 } from './angles';
import type { Equinox } from './coords';
import { polynomial } from './numeric';

/** Milliseconds in a second. */
export const MS_PER_SECOND = 1000;
/** Seconds in a day. */
export const SECONDS_PER_DAY = 86_400;
/** Minutes in a day. */
export const MINUTES_PER_DAY = 1440;
/** Hours in a day. */
export const HOURS_PER_DAY = 24;
/** Days in a Julian century. */
const DAYS_PER_CENTURY = 36_525;
/** Julian date of the J2000.0 epoch. */
export const J2000 = 2_451_545.0;
/** Julian date of the Unix epoch (1970-01-01T00:00:00Z). */
export const UNIX_EPOCH_JD = 2_440_587.5;
/** Ratio of the mean sidereal to the mean solar rate (Meeus ch. 12). */
const SIDEREAL_RATE = 1.002_737_909_35;
/** Rotation of the Earth with respect to the stars, degrees per (solar) day. */
export const SIDEREAL_DEG_PER_DAY = FULL_TURN_DEG * SIDEREAL_RATE;
/** The same per (solar) hour: 15.041069°. */
export const SIDEREAL_DEG_PER_HOUR = SIDEREAL_DEG_PER_DAY / HOURS_PER_DAY;
/** Length of a sidereal day in (solar) days. */
export const SIDEREAL_DAY_DAYS = FULL_TURN_DEG / SIDEREAL_DEG_PER_DAY;
/** Length of a sidereal day in milliseconds: 23 h 56 min 4.09 s. */
export const SIDEREAL_DAY_MS = (SECONDS_PER_DAY * MS_PER_SECOND) / SIDEREAL_RATE;

/** Julian date from Unix time in seconds. */
export function jdFromUnixSeconds(seconds: number): number {
  return seconds / SECONDS_PER_DAY + UNIX_EPOCH_JD;
}

/** Unix time in seconds from a Julian date. */
export function unixSecondsFromJd(jd: number): number {
  return (jd - UNIX_EPOCH_JD) * SECONDS_PER_DAY;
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

/** Julian centuries since J2000.0. */
export function centuriesSinceJ2000(jd: number): number {
  return (jd - J2000) / DAYS_PER_CENTURY;
}

/** Days in a Julian year. */
const DAYS_PER_YEAR = 365.25;
/** Julian date of 2000 January 1.0, the origin of the decimal year used for ΔT. */
const JD_YEAR_2000 = 2_451_544.5;
/** Earliest decimal year covered by the ΔT expressions implemented here. */
const DELTA_T_FIRST_YEAR = 1700;

/** ΔT in seconds at January 1.0 of a year. */
export type DeltaTKnot = readonly [year: number, seconds: number];

/**
 * Observed ΔT in seconds at January 1.0 of the given year: USNO/IERS `deltat.data`
 * (<https://maia.usno.navy.mil/ser7/deltat.data>, read 2026-12-24), rounded to 0.01 s.
 */
const OBSERVED_DELTA_T: readonly [DeltaTKnot, ...DeltaTKnot[]] = [
  [2005, 64.69],
  [2010, 66.07],
  [2015, 67.64],
  [2020, 69.36],
  [2025, 69.14],
];

/**
 * ΔT from the observed values of {@link OBSERVED_DELTA_T} for a year not before the first knot:
 * linear interpolation between the knots, the last value after them.
 */
function observedDeltaT(year: number): number {
  const [first, ...later] = OBSERVED_DELTA_T;
  let [y0, v0] = first;
  for (const [y1, v1] of later) {
    if (year < y1) return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
    [y0, v0] = [y1, v1];
  }
  return v0;
}

/**
 * One segment of the Espenak–Meeus expressions: for years before `before`, the polynomial with
 * the given coefficients in the years elapsed since `origin`.
 */
interface DeltaTSegment {
  readonly before: number;
  readonly origin: number;
  readonly coefficients: readonly number[];
}

/** The segments from 1700 to 2005, in time order ("Polynomial Expressions for Delta T"). */
const DELTA_T_SEGMENTS: readonly DeltaTSegment[] = [
  {
    before: 1800,
    origin: 1700,
    coefficients: [8.83, 0.1603, -0.005_928_5, 0.000_133_36, -1 / 1_174_000],
  },
  {
    before: 1860,
    origin: 1800,
    coefficients: [
      13.72, -0.332_447, 0.006_861_2, 0.004_111_6, -0.000_374_36, 0.000_012_127_2, -0.000_000_169_9,
      0.000_000_000_875,
    ],
  },
  {
    before: 1900,
    origin: 1860,
    coefficients: [7.62, 0.5737, -0.251_754, 0.016_806_68, -0.000_447_362_4, 1 / 233_174],
  },
  {
    before: 1920,
    origin: 1900,
    coefficients: [-2.79, 1.494_119, -0.059_893_9, 0.006_196_6, -0.000_197],
  },
  { before: 1941, origin: 1920, coefficients: [21.2, 0.844_93, -0.0761, 0.002_093_6] },
  { before: 1961, origin: 1950, coefficients: [29.07, 0.407, -1 / 233, 1 / 2547] },
  { before: 1986, origin: 1975, coefficients: [45.45, 1.067, -1 / 260, -1 / 718] },
  {
    before: 2005,
    origin: 2000,
    coefficients: [63.86, 0.3345, -0.060_374, 0.001_727_5, 0.000_651_814, 0.000_023_735_99],
  },
];

/**
 * ΔT = TT − UT in seconds for a decimal year.
 *
 * Before 2005: the polynomial expressions of F. Espenak and J. Meeus, *Five Millennium Canon
 * of Solar Eclipses* (NASA/TP-2006-214141), as published on the NASA eclipse web site,
 * "Polynomial Expressions for Delta T" (segments from 1700; earlier years are clamped to
 * 1700). Their expression for 2005–2050 is an extrapolation made in 2005 that has since
 * drifted 6 s above reality, so from 2005 on the observed values of {@link OBSERVED_DELTA_T}
 * are interpolated linearly instead; the two join within 0.1 s at 2005.
 *
 * After the last observed value (2025) ΔT is held constant. That is a prediction: ΔT has been
 * flat at about 69 s since 2017, but nobody can compute its future. An error of one second
 * moves the Moon by 0.5″ and nothing else measurably.
 */
export function deltaTSeconds(year: number): number {
  const y = Math.max(year, DELTA_T_FIRST_YEAR);
  for (const segment of DELTA_T_SEGMENTS) {
    if (y < segment.before) return polynomial(y - segment.origin, segment.coefficients);
  }
  return observedDeltaT(y);
}

/** Decimal year of a Julian date (Julian years counted from 2000 January 1.0). */
export function decimalYear(jd: number): number {
  return 2000 + (jd - JD_YEAR_2000) / DAYS_PER_YEAR;
}

/** Julian Ephemeris Day (TT) for a UT Julian date, using {@link deltaTSeconds}. */
export function jdeFromJd(jdUt: number): number {
  return jdUt + deltaTSeconds(decimalYear(jdUt)) / SECONDS_PER_DAY;
}

/** Greenwich mean sidereal time in degrees, 0..360 (Meeus eq. 12.4). */
export function gmstDeg(jdUt: number): number {
  const t = centuriesSinceJ2000(jdUt);
  return norm360(
    280.460_618_37 + 360.985_647_366_29 * (jdUt - J2000) + 0.000_387_933 * t * t - (t * t * t) / 38_710_000,
  );
}

/**
 * Local sidereal time in degrees, 0..360, counted from the given equinox: mean sidereal time
 * for the mean equinox of date, apparent sidereal time (mean plus the equation of the
 * equinoxes) for the true equinox of date. Longitude is positive east.
 */
export function localSiderealDeg(jdUt: number, lonEastDeg: number, equinox: Equinox): number {
  const equationDeg = equinox.kind === 'trueOfDate' ? equinox.equationOfEquinoxesDeg : 0;
  return norm360(gmstDeg(jdUt) + equationDeg + lonEastDeg);
}

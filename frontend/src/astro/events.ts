// Rise / transit / set events and passes above a minimum altitude.
//
// Fixed sources are solved analytically from the hour angle. Moving bodies (Sun, Moon,
// planets) are scanned numerically: 5-minute sampling, then bisection to < 1 s; culmination
// instants are added to the sample grid so that even a pass shorter than the sampling step is
// found.

import { HALF_TURN_DEG, norm180, norm360, toDegrees, toRadians } from './angles';
import { horizontal, hourAngleDeg } from './coords';
import type { OfDate } from './coords';
import { midpoint, pairwise, totalCompare } from './numeric';
import { createSampler } from './target';
import type { Observer, Sample, SampleAt, Target } from './target';
import { MINUTES_PER_DAY, SECONDS_PER_DAY, SIDEREAL_DAY_DAYS, SIDEREAL_DEG_PER_DAY } from './time';

/** Sampling step of the numerical scan, days (5 minutes). */
export const SCAN_STEP_DAYS = 5 / MINUTES_PER_DAY;
/** Bisection stops when the bracket is narrower than this, days (0.5 s). */
const BISECT_TOLERANCE_DAYS = 0.5 / SECONDS_PER_DAY;
/**
 * Span over which a moving body is classified and its next transit is looked for, days.
 * Two days always contain an upper culmination, even for the Moon (one every 24 h 50 m).
 */
export const MOVING_SEARCH_DAYS = 2;
/**
 * How far ahead the next rise or set of a moving body is searched for when it does not occur
 * within {@link MOVING_SEARCH_DAYS} (polar latitudes), days. Covers a full lunar month.
 */
export const EXTENDED_SEARCH_DAYS = 30;
/** Azimuth of a culmination south / north of the zenith. */
const AZIMUTH_SOUTH_DEG = 180;
const AZIMUTH_NORTH_DEG = 0;
/** Azimuths strictly between east and west lie on the southern half of the sky. */
const AZIMUTH_EAST_DEG = 90;
const AZIMUTH_WEST_DEG = 270;
/** Altitude of the zenith. */
const ZENITH_ALT_DEG = 90;

/** Whether a target ever crosses the minimum altitude at this latitude. */
export type Visibility = 'never' | 'always' | 'rises_and_sets';

/** Summary of the next events for one target, relative to a start instant. */
export interface Events {
  readonly visibility: Visibility;
  /** Altitude at upper culmination. */
  readonly transitAltDeg: number;
  /** Next upper culmination at or after the start instant (JD). */
  readonly nextTransit: number;
  /** Altitude at the next lower culmination; negative when that is below the horizon. */
  readonly lowerTransitAltDeg: number;
  /** Next lower culmination at or after the start instant (JD). */
  readonly nextLowerTransit: number;
  /**
   * Next upward crossing of the minimum altitude; `null` if never/always, or if a moving body
   * does not rise within {@link EXTENDED_SEARCH_DAYS}.
   */
  readonly nextRise: number | null;
  /**
   * Next downward crossing of the minimum altitude; `null` if never/always, or if a moving
   * body does not set within {@link EXTENDED_SEARCH_DAYS}.
   */
  readonly nextSet: number | null;
}

/** One passage of the meridian: an upper culmination (hour angle 0) or a lower one (±180°). */
export interface Transit {
  readonly jd: number;
  readonly altDeg: number;
  /** 180 if the target culminates south of the zenith, 0 if north. */
  readonly azDeg: number;
}

/** One continuous stretch above the minimum altitude, clipped to the window. */
export interface PassInterval {
  readonly start: number;
  readonly end: number;
  readonly startsBeforeWindow: boolean;
  readonly endsAfterWindow: boolean;
  /** Every upper culmination inside `[start, end]`, in time order. */
  readonly transits: readonly Transit[];
  /** Every lower culmination inside `[start, end]`: of a target that stays up all day. */
  readonly lowerTransits: readonly Transit[];
  /** Highest altitude reached inside `[start, end]`. */
  readonly maxAltDeg: number;
}

/**
 * The numerical scan found no upper or no lower culmination of a moving body. Every body has both within
 * {@link MOVING_SEARCH_DAYS}, so this indicates a defect rather than a property of the sky.
 */
export class NoCulminationFoundError extends Error {
  /** Start of the scanned span (JD). */
  readonly fromJd: number;

  constructor(fromJd: number, which: 'upper' | 'lower' = 'upper') {
    super(`no ${which} culmination within ${MOVING_SEARCH_DAYS} days of JD ${fromJd}`);
    this.name = 'NoCulminationFoundError';
    this.fromJd = fromJd;
  }
}

// ---------------------------------------------------------------------------------------------
// Fixed sources: analytic
// ---------------------------------------------------------------------------------------------

/** Altitude of a fixed source at upper culmination. */
export function transitAltitudeDeg(decDeg: number, latDeg: number): number {
  return ZENITH_ALT_DEG - Math.abs(latDeg - decDeg);
}

/** Altitude of a fixed source at lower culmination. */
export function lowerCulminationAltitudeDeg(decDeg: number, latDeg: number): number {
  return Math.abs(latDeg + decDeg) - ZENITH_ALT_DEG;
}

/**
 * How the diurnal circle of a fixed source lies with respect to a minimum altitude: it never
 * reaches it, never drops below it, or is above it while the hour angle is within
 * ±`halfArcDeg`.
 */
export type FixedGeometry =
  | { readonly kind: 'never' }
  | { readonly kind: 'always' }
  | { readonly kind: 'crosses'; readonly halfArcDeg: number };

const GEOMETRY_NEVER: FixedGeometry = { kind: 'never' };
const GEOMETRY_ALWAYS: FixedGeometry = { kind: 'always' };

/** The visibility class that goes with a geometry. */
export function visibilityOf(geometry: FixedGeometry): Visibility {
  switch (geometry.kind) {
    case 'never':
      return 'never';
    case 'always':
      return 'always';
    case 'crosses':
      return 'rises_and_sets';
  }
}

/** Solve cos H0 = (sin h0 − sin φ sin δ) / (cos φ cos δ) (Meeus eq. 15.1) for a fixed source. */
export function fixedGeometry(decDeg: number, latDeg: number, minAltDeg: number): FixedGeometry {
  if (transitAltitudeDeg(decDeg, latDeg) < minAltDeg) return GEOMETRY_NEVER;
  if (lowerCulminationAltitudeDeg(decDeg, latDeg) >= minAltDeg) return GEOMETRY_ALWAYS;
  const dec = toRadians(decDeg);
  const lat = toRadians(latDeg);
  const cosH0 = (Math.sin(toRadians(minAltDeg)) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec));
  // Only touches the limit at culmination (rounding at the boundary).
  if (cosH0 >= 1) return GEOMETRY_NEVER;
  if (cosH0 > -1) return { kind: 'crosses', halfArcDeg: toDegrees(Math.acos(cosH0)) };
  // cos H0 ≤ −1, or undefined at a geographic pole where the altitude is constant.
  return GEOMETRY_ALWAYS;
}

/** Events for a source at fixed coordinates of date, starting at `jd`. */
function fixedEvents(source: OfDate, observer: Observer, minAltDeg: number, jd: number): Events {
  const decDeg = source.position.decDeg;
  const geometry = fixedGeometry(decDeg, observer.latDeg, minAltDeg);
  const hourAngle = hourAngleDeg(source, jd, observer.lonDeg);
  // Time at which the hour angle next reaches a given value.
  const when = (targetHourAngle: number): number => jd + norm360(targetHourAngle - hourAngle) / SIDEREAL_DEG_PER_DAY;
  const crosses = geometry.kind === 'crosses';
  return {
    visibility: visibilityOf(geometry),
    transitAltDeg: transitAltitudeDeg(decDeg, observer.latDeg),
    nextTransit: when(0),
    lowerTransitAltDeg: lowerCulminationAltitudeDeg(decDeg, observer.latDeg),
    nextLowerTransit: when(HALF_TURN_DEG),
    nextRise: crosses ? when(-geometry.halfArcDeg) : null,
    nextSet: crosses ? when(geometry.halfArcDeg) : null,
  };
}

/** Passes of a source at fixed coordinates of date above `minAltDeg` within `[t0, t1]`. */
function fixedPasses(
  source: OfDate,
  observer: Observer,
  minAltDeg: number,
  t0: number,
  t1: number,
): PassInterval[] {
  const lat = observer.latDeg;
  const decDeg = source.position.decDeg;
  const altitude = (jd: number): number =>
    horizontal(hourAngleDeg(source, jd, observer.lonDeg), decDeg, lat).altDeg;
  const transitAlt = transitAltitudeDeg(decDeg, lat);
  const culminationAt = (jd: number): Transit => ({
    jd,
    altDeg: transitAlt,
    azDeg: decDeg > lat ? AZIMUTH_NORTH_DEG : AZIMUTH_SOUTH_DEG,
  });
  // Above the horizon a lower culmination is always on the side of the visible pole.
  const lowerCulminationAt = (jd: number): Transit => ({
    jd,
    altDeg: lowerCulminationAltitudeDeg(decDeg, lat),
    azDeg: decDeg > 0 ? AZIMUTH_NORTH_DEG : AZIMUTH_SOUTH_DEG,
  });
  // Rise and set are the unclipped ends of the pass.
  const pass = (rise: number, set: number, transits: readonly Transit[], lowerTransits: readonly Transit[]): PassInterval => {
    const start = Math.max(rise, t0);
    const end = Math.min(set, t1);
    return {
      start,
      end,
      startsBeforeWindow: rise < t0,
      endsAfterWindow: set > t1,
      transits,
      lowerTransits,
      // Without a culmination inside, the altitude is extreme at one of the ends.
      maxAltDeg: transits.length === 0 ? Math.max(altitude(start), altitude(end)) : transitAlt,
    };
  };
  // First time at or after `t0` that the hour angle has a given value.
  const firstTimeAt = (targetHourAngle: number): number =>
    t0 + norm360(targetHourAngle - hourAngleDeg(source, t0, observer.lonDeg)) / SIDEREAL_DEG_PER_DAY;
  const firstTransit = firstTimeAt(0);

  const geometry = fixedGeometry(decDeg, lat, minAltDeg);
  switch (geometry.kind) {
    case 'never':
      return [];
    case 'always': {
      const daily = (first: number, culmination: (jd: number) => Transit): Transit[] => {
        const found: Transit[] = [];
        for (let jd = first; jd <= t1; jd += SIDEREAL_DAY_DAYS) found.push(culmination(jd));
        return found;
      };
      const transits = daily(firstTransit, culminationAt);
      const lowerTransits = daily(firstTimeAt(HALF_TURN_DEG), lowerCulminationAt);
      return [pass(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, transits, lowerTransits)];
    }
    case 'crosses': {
      const halfArcDays = geometry.halfArcDeg / SIDEREAL_DEG_PER_DAY;
      const out: PassInterval[] = [];
      // Start one transit early: the pass around it may still be in progress at `t0`.
      for (let transit = firstTransit - SIDEREAL_DAY_DAYS; transit - halfArcDays < t1; transit += SIDEREAL_DAY_DAYS) {
        const rise = transit - halfArcDays;
        const set = transit + halfArcDays;
        if (set > t0) {
          const inside = transit >= t0 && transit <= t1;
          out.push(pass(rise, set, inside ? [culminationAt(transit)] : [], []));
        }
      }
      return out;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Numerical scan (any target)
// ---------------------------------------------------------------------------------------------

/** A meridian passage found by the scan. */
export interface Culmination {
  readonly jd: number;
  /** `true` for upper culmination (hour angle 0), `false` for lower (hour angle ±180). */
  readonly upper: boolean;
}

/** A crossing of the minimum altitude found by the scan. */
export interface Crossing {
  readonly jd: number;
  /** `true` when the target climbs through the minimum altitude. */
  readonly rising: boolean;
}

/** The position of a target at one instant of a scan. */
export interface TimedSample {
  readonly jd: number;
  readonly sample: Sample;
}

/** Result of scanning a time window. */
export interface Scan {
  /** Time-ordered samples: the regular grid plus every culmination instant. */
  readonly samples: readonly TimedSample[];
  readonly culminations: readonly Culmination[];
  readonly crossings: readonly Crossing[];
}

/** The first crossing of a scan in the given direction. */
function firstCrossing(scanned: Scan, rising: boolean): number | null {
  return scanned.crossings.find((crossing) => crossing.rising === rising)?.jd ?? null;
}

/**
 * Find the instant in (lo, hi] where `after` switches from false to true.
 * Requires `after(lo) === false` and `after(hi) === true`.
 */
function bisect(after: (jd: number) => boolean, lo: number, hi: number): number {
  let low = lo;
  let high = hi;
  while (high - low > BISECT_TOLERANCE_DAYS) {
    const mid = midpoint(low, high);
    if (after(mid)) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return midpoint(low, high);
}

/** Regular grid from `t0` to `t1`, both included. */
function grid(t0: number, t1: number): number[] {
  const times = [t0];
  for (let index = 1; ; index += 1) {
    const t = t0 + index * SCAN_STEP_DAYS;
    if (t >= t1) break;
    times.push(t);
  }
  if (t1 > t0) times.push(t1);
  return times;
}

/**
 * The two kinds of meridian passage: the hour angle passes through 0 (upper) or through ±180
 * (lower). `shiftDeg` moves the angle of interest to zero so both cases look the same.
 */
const MERIDIAN_PASSAGES = [
  { upper: true, shiftDeg: 0 },
  { upper: false, shiftDeg: HALF_TURN_DEG },
] as const;

/**
 * Scan `[t0, t1]` for culminations and crossings of `minAltDeg`.
 * `sample` evaluates the target's position at a Julian date.
 */
export function scan(sample: SampleAt, minAltDeg: number, t0: number, t1: number): Scan {
  const gridSamples: TimedSample[] = grid(t0, t1).map((jd) => ({ jd, sample: sample(jd) }));

  const culminations: Culmination[] = [];
  for (const [a, b] of pairwise(gridSamples)) {
    for (const { upper, shiftDeg } of MERIDIAN_PASSAGES) {
      const before = norm180(a.sample.hourAngleDeg + shiftDeg);
      const after = norm180(b.sample.hourAngleDeg + shiftDeg);
      if (before <= 0 && after > 0 && after - before < HALF_TURN_DEG) {
        const jd =
          before === 0 ? a.jd : bisect((t) => norm180(sample(t).hourAngleDeg + shiftDeg) > 0, a.jd, b.jd);
        culminations.push({ jd, upper });
      }
    }
  }
  culminations.sort((a, b) => totalCompare(a.jd, b.jd));

  // Extremes of altitude lie at the culminations: sampling them guarantees that a short
  // pass (or a short dip below the limit) between two grid points is not missed.
  const ordered = [...gridSamples, ...culminations.map(({ jd }) => ({ jd, sample: sample(jd) }))].sort((a, b) =>
    totalCompare(a.jd, b.jd),
  );
  // Of several samples at the same instant the first is kept.
  const samples: TimedSample[] = [];
  let previousJd: number | undefined;
  for (const timed of ordered) {
    if (previousJd === undefined || totalCompare(previousJd, timed.jd) !== 0) samples.push(timed);
    previousJd = timed.jd;
  }

  const crossings: Crossing[] = [];
  for (const [a, b] of pairwise(samples)) {
    const upA = a.sample.altDeg >= minAltDeg;
    const upB = b.sample.altDeg >= minAltDeg;
    if (upA !== upB) {
      const jd = bisect((t) => (sample(t).altDeg >= minAltDeg) === upB, a.jd, b.jd);
      crossings.push({ jd, rising: upB });
    }
  }

  return { samples, culminations, crossings };
}

/**
 * The first crossing of `minAltDeg` in the given direction between `from` and `until`, scanned
 * in consecutive spans of {@link MOVING_SEARCH_DAYS}.
 */
function crossingBetween(
  sample: SampleAt,
  minAltDeg: number,
  rising: boolean,
  from: number,
  until: number,
): number | null {
  let start = from;
  while (start < until) {
    const end = Math.min(start + MOVING_SEARCH_DAYS, until);
    const jd = firstCrossing(scan(sample, minAltDeg, start, end), rising);
    if (jd !== null) return jd;
    start = end;
  }
  return null;
}

/**
 * Events for a moving body, by numerical scan from `jd`.
 *
 * The body is `rises_and_sets` if it crosses `minAltDeg` within {@link MOVING_SEARCH_DAYS},
 * otherwise `always` or `never` according to where it is now. A rise or set that does not fall
 * inside that span is searched for up to {@link EXTENDED_SEARCH_DAYS} ahead.
 * `transitAltDeg` is the altitude at `nextTransit`.
 *
 * @throws {NoCulminationFoundError} if the scan finds no upper culmination, which no real body
 *   allows.
 */
export function scannedEvents(sample: SampleAt, minAltDeg: number, jd: number): Events {
  const near = scan(sample, minAltDeg, jd, jd + MOVING_SEARCH_DAYS);
  const nextTransit = near.culminations.find((culmination) => culmination.upper)?.jd;
  if (nextTransit === undefined) throw new NoCulminationFoundError(jd);
  const nextLowerTransit = near.culminations.find((culmination) => !culmination.upper)?.jd;
  if (nextLowerTransit === undefined) throw new NoCulminationFoundError(jd, 'lower');
  let visibility: Visibility;
  if (near.crossings.length > 0) {
    visibility = 'rises_and_sets';
  } else if (sample(jd).altDeg >= minAltDeg) {
    visibility = 'always';
  } else {
    visibility = 'never';
  }
  const nextCrossing = (rising: boolean): number | null => {
    if (visibility !== 'rises_and_sets') return null;
    return (
      firstCrossing(near, rising) ??
      crossingBetween(sample, minAltDeg, rising, jd + MOVING_SEARCH_DAYS, jd + EXTENDED_SEARCH_DAYS)
    );
  };
  return {
    visibility,
    transitAltDeg: sample(nextTransit).altDeg,
    nextTransit,
    lowerTransitAltDeg: sample(nextLowerTransit).altDeg,
    nextLowerTransit,
    nextRise: nextCrossing(true),
    nextSet: nextCrossing(false),
  };
}

/**
 * Events for any target starting at `jd`: analytic for fixed sources, numerical for moving
 * bodies (see {@link scannedEvents}).
 *
 * @throws {NoCulminationFoundError} if the numerical scan finds no upper culmination of a
 *   moving body.
 */
export function events(target: Target, observer: Observer, minAltDeg: number, jd: number): Events {
  return target.kind === 'fixed'
    ? fixedEvents(target.ofDate, observer, minAltDeg, jd)
    : scannedEvents(createSampler(target, observer), minAltDeg, jd);
}

/**
 * All passes of a target above `minAltDeg` within `[t0, t1]`: analytic for fixed sources,
 * numerical for moving bodies.
 */
export function passes(target: Target, observer: Observer, minAltDeg: number, t0: number, t1: number): PassInterval[] {
  return target.kind === 'fixed'
    ? fixedPasses(target.ofDate, observer, minAltDeg, t0, t1)
    : scannedPasses(createSampler(target, observer), minAltDeg, t0, t1);
}

/** Passes found by the numerical scan; works for any position function. */
export function scannedPasses(sample: SampleAt, minAltDeg: number, t0: number, t1: number): PassInterval[] {
  const result = scan(sample, minAltDeg, t0, t1);

  const build = (start: number, end: number, startsBeforeWindow: boolean, endsAfterWindow: boolean): PassInterval => {
    const culminationsInside = (upper: boolean): Transit[] =>
      result.culminations
        .filter((culmination) => culmination.upper === upper && culmination.jd >= start && culmination.jd <= end)
        .map(({ jd }) => {
          const atTransit = sample(jd);
          // At culmination the azimuth is (numerically almost) due south or north.
          const south = atTransit.azDeg > AZIMUTH_EAST_DEG && atTransit.azDeg < AZIMUTH_WEST_DEG;
          return { jd, altDeg: atTransit.altDeg, azDeg: south ? AZIMUTH_SOUTH_DEG : AZIMUTH_NORTH_DEG };
        });
    const altitudes = [
      ...result.samples.filter(({ jd }) => jd >= start && jd <= end).map((timed) => timed.sample.altDeg),
      sample(start).altDeg,
      sample(end).altDeg,
    ];
    const maxAltDeg = altitudes.reduce((highest, altDeg) => Math.max(highest, altDeg), Number.NEGATIVE_INFINITY);
    return {
      start,
      end,
      startsBeforeWindow,
      endsAfterWindow,
      transits: culminationsInside(true),
      lowerTransits: culminationsInside(false),
      maxAltDeg,
    };
  };

  const upAtStart = result.samples.at(0)?.sample.altDeg;
  let open: { readonly start: number; readonly before: boolean } | null =
    upAtStart !== undefined && upAtStart >= minAltDeg ? { start: t0, before: true } : null;
  const out: PassInterval[] = [];
  for (const crossing of result.crossings) {
    if (crossing.rising) {
      open = { start: crossing.jd, before: false };
    } else if (open !== null) {
      out.push(build(open.start, crossing.jd, open.before, false));
      open = null;
    }
  }
  if (open !== null) out.push(build(open.start, t1, open.before, true));
  return out;
}

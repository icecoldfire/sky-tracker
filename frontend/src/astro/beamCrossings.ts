// When a target is in the beam of the fixed dishes.
//
// The dishes point at one place on the meridian, so the sky's rotation carries a target through the
// beam around one kind of culmination: the upper one, or the lower one when the dishes point below
// the celestial pole. The target is in the beam while the angle between its apparent (topocentric)
// direction and the axis of the beam is at most the beam's radius.
//
// Fixed sources are solved in closed form. A moving body has another hour angle and declination by
// the time it enters or leaves than the sidereal rate alone would give it, so its entry and exit are
// searched for in its computed positions, like its rise and set (`events.ts`).
//
// A crossing counts when the target is above the horizon at some moment of it. The minimum altitude
// plays no part in that: a crossing below it is still a crossing, and is marked as being below.

import { clampUnit, HALF_TURN_DEG, norm360, toDegrees, toRadians } from './angles';
import { horizontal, hourAngleDeg } from './coords';
import type { OfDate } from './coords';
import {
  bisect,
  fixedCulminations,
  NoCulminationFoundError,
  SCAN_STEP_DAYS,
  scannedCulminations,
  transitAt,
} from './events';
import { MOVING_SEARCH_DAYS } from './limits';
import type { CulminationKind, CulminationSearch, Transit } from './events';
import { totalCompare } from './numeric';
import { isBelowPole, pointedDeclination, pointingTarget, separationFromBeam } from './pointing';
import type { Pointing } from './pointing';
import { createSampler } from './target';
import type { Observer, SampleAt, Target } from './target';
import { HOURS_PER_DAY, SECONDS_PER_DAY, SIDEREAL_DAY_DAYS, SIDEREAL_DEG_PER_DAY } from './time';

/** What a target does around one of its culminations, seen from the beam. */
export type BeamCrossing =
  /** It passes outside the beam, or is below the horizon all the time it is inside. */
  | { readonly kind: 'miss' }
  /** It drifts through the beam between `entry` and `exit` (JD). */
  | { readonly kind: 'crossing'; readonly entry: number; readonly exit: number }
  /** So close to the pole that it circles inside the beam and never leaves it. */
  | { readonly kind: 'stays' };

const MISS: BeamCrossing = { kind: 'miss' };
const STAYS: BeamCrossing = { kind: 'stays' };

interface KindOfTransit {
  readonly culmination: CulminationKind;
  readonly transit: Transit;
}

/** A culmination and what the target does around it. */
export interface BeamCulmination extends KindOfTransit {
  readonly crossing: BeamCrossing;
}

/** A target as the search for its crossings sees it. */
export interface BeamTrack {
  /** The kind of culmination around which the target can be in the beam. */
  readonly facing: CulminationKind;
  /** Every culmination in and around a window, in time order, each of them once. */
  readonly culminations: (search: CulminationSearch) => readonly KindOfTransit[];
  /** The crossing around a culmination of the kind the dishes face. */
  readonly crossingAround: (transit: Transit) => BeamCrossing;
}

/**
 * A little more than half the longest time between two upper culminations (the Moon's, 25.2 h),
 * days. A target that has not left the beam that long after a culmination is at the opposite one, as
 * far from the beam as it gets: it never leaves.
 */
const HALF_TURN_DAYS = 0.55;

/** The kind of culmination the dishes face. */
function facingOf(pointing: Pointing, latDeg: number): CulminationKind {
  return isBelowPole(pointingTarget(pointing), latDeg) ? 'lower' : 'upper';
}

// ---------------------------------------------------------------------------------------------
// Fixed sources: closed form
// ---------------------------------------------------------------------------------------------

/**
 * How far from the hour angle of the beam a source is still inside it: up to `halfArcDeg` on either
 * side, not even at that hour angle (`outside`), or all the way round (`inside`).
 */
type BeamArc =
  | { readonly kind: 'outside' }
  | { readonly kind: 'inside' }
  | { readonly kind: 'crosses'; readonly halfArcDeg: number };

/**
 * Solves the cosine rule `cos radius = sin δ · sin δ₀ + cos δ · cos δ₀ · cos H` for the hour angle H
 * from the beam, δ₀ being the declination the dishes point at.
 */
function beamArc(decDeg: number, beamDecDeg: number, radiusDeg: number): BeamArc {
  // Nearest at the hour angle of the beam, furthest across the pole from it.
  if (Math.abs(decDeg - beamDecDeg) > radiusDeg) return { kind: 'outside' };
  if (HALF_TURN_DEG - Math.abs(decDeg + beamDecDeg) <= radiusDeg) return { kind: 'inside' };
  const dec = toRadians(decDeg);
  const beamDec = toRadians(beamDecDeg);
  const cosH =
    (Math.cos(toRadians(radiusDeg)) - Math.sin(dec) * Math.sin(beamDec)) / (Math.cos(dec) * Math.cos(beamDec));
  return { kind: 'crosses', halfArcDeg: toDegrees(Math.acos(clampUnit(cosH))) };
}

function fixedTrack(source: OfDate, observer: Observer, pointing: Pointing): BeamTrack {
  const { latDeg, lonDeg } = observer;
  const { decDeg } = source.position;
  const facing = facingOf(pointing, latDeg);
  const beamHourAngle = facing === 'upper' ? 0 : HALF_TURN_DEG;
  const altitudeAt = (hourAngle: number): number => horizontal(hourAngle, decDeg, latDeg).altDeg;

  const crossingOf = (arc: BeamArc): ((transit: Transit) => BeamCrossing) => {
    switch (arc.kind) {
      case 'outside':
        return () => MISS;
      case 'inside':
        return () => (altitudeAt(0) > 0 ? STAYS : MISS);
      case 'crosses': {
        // The highest point is the upper culmination, or either end of a crossing around the lower one.
        if (Math.max(altitudeAt(beamHourAngle), altitudeAt(beamHourAngle + arc.halfArcDeg)) <= 0) return () => MISS;
        const halfDays = arc.halfArcDeg / SIDEREAL_DEG_PER_DAY;
        return ({ jd }) => ({ kind: 'crossing', entry: jd - halfDays, exit: jd + halfDays });
      }
    }
  };

  const { upperAt, lowerAt } = fixedCulminations(decDeg, latDeg);
  // All of them are counted, a sidereal day apart, from the first one in the window.
  const daily = (culmination: CulminationKind, search: CulminationSearch): KindOfTransit[] => {
    const { from, to, before, after } = search;
    const [hourAngle, at] = culmination === 'upper' ? [0, upperAt] : [HALF_TURN_DEG, lowerAt];
    const first = from + norm360(hourAngle - hourAngleDeg(source, from, lonDeg)) / SIDEREAL_DEG_PER_DAY;
    const instants: number[] = [];
    for (let jd = first - SIDEREAL_DAY_DAYS; jd >= from - before; jd -= SIDEREAL_DAY_DAYS) instants.unshift(jd);
    for (let jd = first; jd <= to + after; jd += SIDEREAL_DAY_DAYS) instants.push(jd);
    return instants.map((jd) => ({ culmination, transit: at(jd) }));
  };
  return {
    facing,
    culminations: (search) =>
      [...daily('upper', search), ...daily('lower', search)].sort((a, b) => totalCompare(a.transit.jd, b.transit.jd)),
    crossingAround: crossingOf(beamArc(decDeg, pointedDeclination(pointing, latDeg), pointing.beamWidthDeg / 2)),
  };
}

// ---------------------------------------------------------------------------------------------
// Moving bodies: search in the computed positions
// ---------------------------------------------------------------------------------------------

/**
 * How far from its culmination a moving body can be nearest to the axis of the beam, days (1 h).
 * Its own motion in declination, at most 0.3° an hour for the Moon, moves that moment by a minute or
 * so from the culmination, against 15° an hour of rotation that carry it past the beam.
 */
const NEAREST_WITHIN_DAYS = 1 / HOURS_PER_DAY;
/**
 * How fast a body can move among the stars, degrees an hour. The Moon is the fastest: the series of
 * `moon.ts` gives it at most 15.34° a day between 1800 and 2050, at the perigee of January 1912. The
 * next is Mercury, with 2.2°.
 */
const MAX_ORBITAL_DEG_PER_HOUR = 15.4 / HOURS_PER_DAY;
/**
 * How fast the rotation of the Earth can shift a body by carrying the observer along (diurnal
 * parallax), degrees an hour: the 0.465 km/s of a site on the equator, seen from the Moon at its
 * nearest, 350 000 km from the surface.
 */
const MAX_PARALLACTIC_DEG_PER_HOUR = 0.28;
/** How far the declination of a body can change while the search below is within its span, degrees. */
export const MAX_DECLINATION_SHIFT_DEG =
  (MAX_ORBITAL_DEG_PER_HOUR + MAX_PARALLACTIC_DEG_PER_HOUR) * HOURS_PER_DAY * NEAREST_WITHIN_DAYS;
/** The moment a body is nearest to the axis of the beam is found to within this, days (0.5 s). */
const NEAREST_TOLERANCE_DAYS = 0.5 / SECONDS_PER_DAY;

/** The instant in [lo, hi] where `f`, which has one minimum there, is smallest (ternary search). */
function minimumBetween(f: (jd: number) => number, lo: number, hi: number): number {
  let low = lo;
  let high = hi;
  while (high - low > NEAREST_TOLERANCE_DAYS) {
    const third = (high - low) / 3;
    if (f(low + third) < f(high - third)) high -= third;
    else low += third;
  }
  return (low + high) / 2;
}

/**
 * Whether a body is too far from the beam to enter it within {@link NEAREST_WITHIN_DAYS} of an instant
 * at which it has declination `decDeg`. Two directions are at least as far apart as their
 * declinations, whatever the hour angle, so the rotation of the sky does not come into it: only a
 * change of the declination itself can bring the body nearer than that.
 */
export function isOutOfReach(decDeg: number, observer: Observer, pointing: Pointing): boolean {
  const distanceDeg = Math.abs(decDeg - pointedDeclination(pointing, observer.latDeg));
  return distanceDeg > pointing.beamWidthDeg / 2 + MAX_DECLINATION_SHIFT_DEG;
}

/** Searches the positions around a culmination for the crossing of the beam. */
export function searchCrossing(sample: SampleAt, pointing: Pointing, { jd }: Transit): BeamCrossing {
  const radiusDeg = pointing.beamWidthDeg / 2;
  const separation = (jd: number): number => {
    const { altDeg, azDeg } = sample(jd);
    return separationFromBeam(altDeg, azDeg, pointing);
  };
  const inside = (jd: number): boolean => separation(jd) <= radiusDeg;

  /** The end of the stretch in the beam on one side of `from`, which is in it; null when there is none. */
  const edge = (from: number, step: number): number | null => {
    for (let last = from; Math.abs(last - from) < HALF_TURN_DAYS; last += step) {
      const next = last + step;
      if (!inside(next)) {
        return step > 0 ? bisect((jd) => !inside(jd), last, next) : bisect(inside, next, last);
      }
    }
    return null;
  };

  const nearest = inside(jd) ? jd : minimumBetween(separation, jd - NEAREST_WITHIN_DAYS, jd + NEAREST_WITHIN_DAYS);
  if (!inside(nearest)) return MISS;
  const entry = edge(nearest, -SCAN_STEP_DAYS);
  const exit = edge(nearest, SCAN_STEP_DAYS);
  const isUp = (instant: number): boolean => sample(instant).altDeg > 0;
  // One that never leaves is highest at this culmination or at the opposite one.
  if (entry === null || exit === null) return [jd, jd + SIDEREAL_DAY_DAYS / 2].some(isUp) ? STAYS : MISS;
  return [entry, jd, exit].some(isUp) ? { kind: 'crossing', entry, exit } : MISS;
}

/**
 * The track of a target given by its position function, which may be any whose declination changes no
 * faster than that of a real body.
 */
export function scannedTrack(sample: SampleAt, observer: Observer, pointing: Pointing): BeamTrack {
  return {
    facing: facingOf(pointing, observer.latDeg),
    culminations: (search) =>
      scannedCulminations(sample, search).map(({ jd, upper }) => ({
        culmination: upper ? 'upper' : 'lower',
        transit: transitAt(sample, jd),
      })),
    crossingAround: (transit) =>
      isOutOfReach(sample(transit.jd).decDeg, observer, pointing) ? MISS : searchCrossing(sample, pointing, transit),
  };
}

// ---------------------------------------------------------------------------------------------
// Any target
// ---------------------------------------------------------------------------------------------

/** The track of a target. `sample` is as for the searches of `events.ts`. */
export function beamTrack(
  target: Target,
  observer: Observer,
  pointing: Pointing,
  sample: SampleAt = createSampler(target, observer),
): BeamTrack {
  return target.kind === 'fixed'
    ? fixedTrack(target.ofDate, observer, pointing)
    : scannedTrack(sample, observer, pointing);
}

/** A target that is not in the beam around the other kind of culmination, unless it never leaves it. */
function crossingOf({ culmination, transit }: KindOfTransit, track: BeamTrack): BeamCrossing {
  const crossing = track.crossingAround(transit);
  return culmination === track.facing || crossing.kind === 'stays' ? crossing : MISS;
}

/**
 * The culminations in `[t0, t1]` that matter for the beam, by time:
 *
 * - every crossing of the beam that is under way at some moment of the window, also when its
 *   culmination comes before or after it, and whatever the altitude;
 * - the culminations inside the window that miss the beam, as far as they reach `minAltDeg`: the
 *   upper ones, and the lower ones when the dishes point below the pole;
 * - of a target that never leaves the beam a single entry, its first culmination from `t0` on.
 */
export function beamCulminations(track: BeamTrack, minAltDeg: number, t0: number, t1: number): BeamCulmination[] {
  const around = track
    .culminations({ from: t0, to: t1, before: HALF_TURN_DAYS, after: HALF_TURN_DAYS })
    .filter(({ culmination }) => culmination === 'upper' || culmination === track.facing)
    .map((entry): BeamCulmination => ({
      ...entry,
      crossing: entry.culmination === track.facing ? track.crossingAround(entry.transit) : MISS,
    }));

  const staying = around.filter(({ crossing }) => crossing.kind === 'stays');
  const shown = staying.find(({ transit }) => transit.jd >= t0) ?? staying.at(-1);
  if (shown !== undefined) return [shown];

  return around.flatMap((entry): BeamCulmination[] => {
    const { transit, crossing } = entry;
    if (crossing.kind === 'crossing' && crossing.entry <= t1 && crossing.exit >= t0) return [entry];
    const isListed = transit.jd >= t0 && transit.jd <= t1 && transit.altDeg >= minAltDeg;
    return isListed ? [{ ...entry, crossing: MISS }] : [];
  });
}

/** How a target relates to the beam at one instant. */
export interface BeamAround {
  /** What it does at its next upper culmination. */
  readonly nextTransit: BeamCrossing;
  /**
   * The culmination to compare with the beam: of the kind the dishes face, the one the target is in
   * the beam from, or else the next. A target that is not up around its lower culmination is
   * compared by its next upper one.
   */
  readonly culmination: BeamCulmination;
}

/** @throws {NoCulminationFoundError} if a culmination is missing, which no real target allows. */
export function beamAround(track: BeamTrack, jd: number): BeamAround {
  const around = track.culminations({ from: jd, to: jd + MOVING_SEARCH_DAYS, before: HALF_TURN_DAYS, after: 0 });
  const ahead = around.filter(({ transit }) => transit.jd >= jd);
  const next = (kind: CulminationKind): BeamCulmination => {
    const found = ahead.find(({ culmination }) => culmination === kind);
    if (found === undefined) throw new NoCulminationFoundError(jd, kind);
    return { ...found, crossing: crossingOf(found, track) };
  };
  const nextUpper = next('upper');
  const nextFacing = track.facing === 'upper' ? nextUpper : next('lower');
  const last = around.filter(({ culmination, transit }) => culmination === track.facing && transit.jd <= jd).at(-1);
  const crossing = last && track.crossingAround(last.transit);
  if (last && crossing?.kind === 'crossing' && crossing.exit >= jd) {
    return { nextTransit: nextUpper.crossing, culmination: { ...last, crossing } };
  }
  const isUp = nextFacing.transit.altDeg > 0 || nextFacing.crossing.kind !== 'miss';
  return { nextTransit: nextUpper.crossing, culmination: isUp ? nextFacing : nextUpper };
}

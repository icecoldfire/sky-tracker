// Observers, targets and their positions in the sky.
//
// Conventions of the whole library: angles in decimal degrees, longitude positive east, azimuth
// from north through east, times as Julian dates in UT unless a parameter is called `jde`
// (TT = UT + ΔT, see `deltaTSeconds`). Altitudes are geometric (no refraction).
//
// Reference frames: every position of date carries the equinox it refers to (`OfDate`), and
// hour angles are only ever formed through `hourAngleDeg`, which pairs mean-equinox positions
// with mean sidereal time and true-equinox positions with apparent sidereal time. Every body
// is reduced to its apparent place (true equator and equinox of date).
//
// What is computed, and how well:
// * fixed sources: J2000 catalogue positions reduced to their apparent place of date —
//   rigorous precession (Meeus ch. 21), annual aberration (ch. 23) and the IAU 1980 nutation
//   (ch. 22), see `apparent.ts`;
// * Sun and planets Mercury–Neptune: the VSOP87D theory (series truncated in `vsop87Data.ts`,
//   within 0.4″ (worst measured 0.37″, Venus) of the full theory, 1800–2050), reduced to the
//   apparent geocentric place with light-time, the FK5 correction, aberration and nutation
//   (Meeus ch. 25 and 33): within 0.0001° of JPL Horizons for the Sun, Mercury, Venus and
//   Mars, 0.0002° for Jupiter and Saturn, 0.0007° for Uranus and Neptune;
// * Moon: the complete series of Meeus ch. 47 (60 + 60 periodic terms and the additive terms),
//   within 0.002° of JPL Horizons;
// * every solar-system body gets the topocentric (diurnal parallax) correction of Meeus ch. 40
//   for the observer;
// * rise/transit/set and passes: analytic for fixed sources, numerical for moving bodies
//   (`events.ts`), which read the Sun and the planets from a per-calculation interpolation table
//   (`ephemeris.ts`).
//
// The accuracies relative to JPL Horizons are those of the geocentric apparent places at ten
// epochs between 1800 and 2049; they are the very tolerances `target.test.ts` asserts.

import { apparentFromMean } from './apparent';
import { geocentric, isTabulated } from './body';
import type { Body, Place } from './body';
import { horizontal, hourAngleDeg, precessFromJ2000, topocentric } from './coords';
import type { Equatorial, OfDate } from './coords';
import { Tabulated } from './ephemeris';
import { jdeFromJd } from './time';

/** A place on Earth. */
export interface Observer {
  readonly latDeg: number;
  /** Longitude, positive east. */
  readonly lonDeg: number;
  readonly elevationM: number;
}

/** Position of a target at one instant for one observer. */
export interface Sample {
  readonly raDeg: number;
  readonly decDeg: number;
  readonly altDeg: number;
  readonly azDeg: number;
  /** −180..180, negative east of the meridian. */
  readonly hourAngleDeg: number;
}

/** Evaluates the position of one target for one observer at a Julian date (UT). */
export type SampleAt = (jdUt: number) => Sample;

/**
 * Something whose position in the sky can be evaluated at any instant: a source at fixed
 * equatorial coordinates of date, or a solar-system body.
 */
export type Target =
  { readonly kind: 'fixed'; readonly ofDate: OfDate } | { readonly kind: 'body'; readonly body: Body };

/**
 * The place of a body as seen from an observer rather than from the centre of the Earth
 * (diurnal parallax, Meeus ch. 40). It does not change the reference equinox.
 */
function topocentricOfDate(observer: Observer, place: Place, jdUt: number): OfDate {
  return {
    position: topocentric(
      place.ofDate.position,
      place.distanceKm,
      observer.latDeg,
      observer.elevationM,
      hourAngleDeg(place.ofDate, jdUt, observer.lonDeg),
    ),
    equinox: place.ofDate.equinox,
  };
}

/** Horizontal position of a place of date at `jdUt` for an observer. */
function sampleOfDate(observer: Observer, ofDate: OfDate, jdUt: number): Sample {
  const hourAngle = hourAngleDeg(ofDate, jdUt, observer.lonDeg);
  const { altDeg, azDeg } = horizontal(hourAngle, ofDate.position.decDeg, observer.latDeg);
  return {
    raDeg: ofDate.position.raDeg,
    decDeg: ofDate.position.decDeg,
    altDeg,
    azDeg,
    hourAngleDeg: hourAngle,
  };
}

/** Topocentric apparent place of a body at `jdUt` for `observer`. */
export function bodyEquatorial(body: Body, jdUt: number, observer: Observer): OfDate {
  return topocentricOfDate(observer, geocentric(body, jdUt), jdUt);
}

/** The target that is a solar-system body. */
export function bodyTarget(body: Body): Target {
  return { kind: 'body', body };
}

/** The target at fixed coordinates of date. */
export function fixedTarget(ofDate: OfDate): Target {
  return { kind: 'fixed', ofDate };
}

/**
 * A fixed source given by J2000 catalogue coordinates, reduced once to its apparent place
 * (precession, annual aberration, nutation) at `jdUt`.
 *
 * That one place serves a whole query window: over a week precession moves a source by 1″, the
 * aberration changes by at most 2.5″ and the nutation by 0.5″, in total about 0.001° or a
 * quarter of a second in the time of transit at the end of the week.
 */
export function fixedJ2000(j2000: Equatorial, jdUt: number): Target {
  const jde = jdeFromJd(jdUt);
  const mean = precessFromJ2000(j2000, jde);
  return fixedTarget(apparentFromMean(mean.position, jde));
}

/** Coordinates of date of a target at `jdUt` as seen by `observer`. */
export function targetEquatorial(target: Target, jdUt: number, observer: Observer): OfDate {
  return target.kind === 'fixed' ? target.ofDate : bodyEquatorial(target.body, jdUt, observer);
}

/**
 * Equatorial and horizontal position of a target at `jdUt` for `observer`, computed directly.
 * For many instants of the same target use {@link createSampler}.
 */
export function sampleTarget(target: Target, jdUt: number, observer: Observer): Sample {
  return sampleOfDate(observer, targetEquatorial(target, jdUt, observer), jdUt);
}

/**
 * A sampler for repeated evaluation of a target for `observer`: the Sun and the planets are
 * interpolated in a table that fills as it is used (see `ephemeris.ts`); fixed sources and the
 * Moon are computed directly.
 */
export function createSampler(target: Target, observer: Observer): SampleAt {
  if (target.kind === 'body' && isTabulated(target.body)) {
    const table = new Tabulated(target.body);
    return (jdUt) => sampleOfDate(observer, topocentricOfDate(observer, table.place(jdUt), jdUt), jdUt);
  }
  return (jdUt) => sampleTarget(target, jdUt, observer);
}

/**
 * A sampler that keeps every sample it has given, so that several searches over the same span, which
 * ask for the same instants, compute each position once. For the length of one calculation.
 */
export function rememberingSampler(sample: SampleAt): SampleAt {
  const known = new Map<number, Sample>();
  return (jdUt) => {
    const before = known.get(jdUt);
    if (before !== undefined) return before;
    const computed = sample(jdUt);
    known.set(jdUt, computed);
    return computed;
  };
}

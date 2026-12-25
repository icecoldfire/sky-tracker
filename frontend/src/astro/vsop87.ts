// Evaluation of the VSOP87 planetary theory (Bretagnon & Francou 1988), version D:
// heliocentric spherical coordinates referred to the mean dynamical ecliptic and equinox of
// the date.
//
// Version D is used rather than version B (J2000) because the reduction to an apparent place
// works in the ecliptic of date (Meeus ch. 25 and 33): no precession step is needed, and the
// conversion to the FK5 system is the small correction of Meeus eq. 32.3.
//
// Each coordinate is a sum over powers of τ (Julian millennia of TDB from J2000.0, here taken
// as TT: the difference is below 2 ms) of series Σ A·cos(B + C·τ). The series themselves, cut
// for use between 1800 and 2050, are in `vsop87Data.ts`.

import { J2000 } from './time';

/** Days in a Julian millennium. */
const DAYS_PER_MILLENNIUM = 365_250;

/** One periodic term: amplitude A, phase B (rad) and frequency C (rad per millennium). */
export type Term = readonly [amplitude: number, phase: number, frequency: number];

/** The series of one coordinate: `powers[α]` is the series multiplied by `τ^α`. */
export type Coordinate = readonly (readonly Term[])[];

/** The three coordinate series of one planet. */
export interface Series {
  /** Heliocentric longitude L, radians. */
  readonly longitude: Coordinate;
  /** Heliocentric latitude B, radians. */
  readonly latitude: Coordinate;
  /** Radius vector R, astronomical units. */
  readonly radius: Coordinate;
}

/** A heliocentric position in the mean dynamical ecliptic and equinox of the date. */
export interface Heliocentric {
  /** Longitude in radians, not reduced to one turn. */
  readonly lonRad: number;
  readonly latRad: number;
  readonly radiusAu: number;
}

/** A rectangular vector. */
export type Vector3 = readonly [x: number, y: number, z: number];

/** Rectangular coordinates of a heliocentric position in astronomical units. */
export function rectangular(position: Heliocentric): Vector3 {
  const cosLat = Math.cos(position.latRad);
  return [
    position.radiusAu * cosLat * Math.cos(position.lonRad),
    position.radiusAu * cosLat * Math.sin(position.lonRad),
    position.radiusAu * Math.sin(position.latRad),
  ];
}

/**
 * The sum over α of `τ^α · Σ A·cos(B + C·τ)`, by Horner's rule over the powers of τ. Each series
 * is summed from its last (smallest) term to its first, which keeps the rounding error of the sum
 * small.
 */
export function evaluate(coordinate: Coordinate, tau: number): number {
  return coordinate.reduceRight(
    (higherPowers, series) =>
      higherPowers * tau + series.reduceRight((sum, term) => sum + term[0] * Math.cos(term[1] + term[2] * tau), 0),
    0,
  );
}

/** Heliocentric position at `jde` (TT) from the series of a planet. */
export function heliocentricPosition(series: Series, jde: number): Heliocentric {
  const tau = (jde - J2000) / DAYS_PER_MILLENNIUM;
  return {
    lonRad: evaluate(series.longitude, tau),
    latRad: evaluate(series.latitude, tau),
    radiusAu: evaluate(series.radius, tau),
  };
}

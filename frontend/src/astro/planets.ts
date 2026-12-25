// Apparent geocentric places of the planets from VSOP87 (Meeus ch. 33).

import { apparentFromGeocentric } from './apparent';
import type { Geocentric } from './apparent';
import { earth } from './earth';
import { heliocentricPosition, rectangular } from './vsop87';
import type { Series, Vector3 } from './vsop87';
import { JUPITER, MARS, MERCURY, NEPTUNE, SATURN, URANUS, VENUS } from './vsop87Data';

/** Light travel time for one astronomical unit, in days (Meeus eq. 33.3). */
const LIGHT_DAYS_PER_AU = 0.005_775_518_3;

/** All planets whose positions are provided, in order of distance from the Sun. */
export const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const;

/** The planets whose positions are provided. */
export type Planet = (typeof PLANETS)[number];

const SERIES: Readonly<Record<Planet, Series>> = {
  mercury: MERCURY,
  venus: VENUS,
  mars: MARS,
  jupiter: JUPITER,
  saturn: SATURN,
  uranus: URANUS,
  neptune: NEPTUNE,
};

function difference(a: Vector3, b: Vector3): Vector3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function length(v: Vector3): number {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

/**
 * Apparent geocentric place of a planet (true equator and equinox of date) at `jde` (TT).
 *
 * The Earth is taken at `jde` and the planet one light-time earlier. The light-time comes from
 * the geometric distance at `jde`; the planet's own motion during the light-time changes it by
 * a relative 1.6·10⁻⁴ at most (Mercury: 0.1 s, or 0.02″ in the place), so one retarded
 * evaluation is enough.
 */
export function planetApparent(planet: Planet, jde: number): Geocentric {
  const series = SERIES[planet];
  const earthPosition = earth(jde);
  const earthVector = rectangular(earthPosition);
  const geometricDistance = length(difference(rectangular(heliocentricPosition(series, jde)), earthVector));
  const lightTime = geometricDistance * LIGHT_DAYS_PER_AU;
  const retarded = rectangular(heliocentricPosition(series, jde - lightTime));
  return apparentFromGeocentric(difference(retarded, earthVector), earthPosition, jde);
}

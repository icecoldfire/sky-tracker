// The Earth's heliocentric position and the Sun's geometric longitude that follows from it.
//
// A module of its own because the reduction to the apparent place (`apparent.ts`) needs the Sun's
// longitude while the Sun's apparent place (`sun.ts`) needs that reduction, and ES modules should
// not import each other in a circle.

import { HALF_TURN_DEG, norm360, toDegrees } from './angles';
import { heliocentricPosition } from './vsop87';
import type { Heliocentric } from './vsop87';
import { EARTH } from './vsop87Data';

/** Heliocentric position of the Earth at `jde` (TT). */
export function earth(jde: number): Heliocentric {
  return heliocentricPosition(EARTH, jde);
}

/**
 * True geometric longitude of the Sun for a heliocentric position of the Earth, degrees,
 * mean dynamical equinox of date.
 */
export function longitudeFromEarthDeg(earthPosition: Heliocentric): number {
  return norm360(toDegrees(earthPosition.lonRad) + HALF_TURN_DEG);
}

/** True geometric longitude of the Sun at `jde` (TT), degrees, mean dynamical equinox of date. */
export function geometricLongitudeDeg(jde: number): number {
  return longitudeFromEarthDeg(earth(jde));
}

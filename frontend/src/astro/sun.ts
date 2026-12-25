// The Sun from the VSOP87 theory of the Earth (Meeus ch. 25, "higher accuracy").
// The Earth's position itself is in `earth.ts`.

import { apparentFromGeocentric } from './apparent';
import type { Geocentric } from './apparent';
import { earth } from './earth';
import { rectangular } from './vsop87';

/**
 * Apparent geocentric place of the Sun (true equator and equinox of date) at `jde` (TT).
 *
 * The Sun sits at the origin of the heliocentric frame, so its geocentric vector is minus the
 * Earth's and needs no light-time iteration; its aberration is the annual aberration of the
 * Earth's motion, which for this direction equals Meeus' −20.4898″/R.
 */
export function sunApparent(jde: number): Geocentric {
  const earthPosition = earth(jde);
  const [x, y, z] = rectangular(earthPosition);
  return apparentFromGeocentric([-x, -y, -z], earthPosition, jde);
}

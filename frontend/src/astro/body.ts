// The solar-system bodies with a computed (moving) position, and their geocentric places.
//
// A module of their own because the interpolation table (`ephemeris.ts`) needs them while the
// targets (`target.ts`) need the table, and ES modules should not import each other in a circle.

import type { Geocentric } from './apparent';
import { AU_KM } from './coords';
import type { OfDate } from './coords';
import { moonPosition } from './moon';
import { PLANETS, planetApparent } from './planets';
import type { Planet } from './planets';
import { sunApparent } from './sun';
import { jdeFromJd } from './time';

/** Solar-system bodies with a computed (moving) position. */
export type Body = 'sun' | 'moon' | Planet;

/** Every body: the Sun, the Moon, then the planets in order of distance from the Sun. */
export const BODIES: readonly Body[] = ['sun', 'moon', ...PLANETS];

/** A geocentric apparent place of date with the distance of the body. */
export interface Place {
  readonly ofDate: OfDate;
  readonly distanceKm: number;
}

function placeFromAu(place: Geocentric): Place {
  return { ofDate: place.ofDate, distanceKm: place.distanceAu * AU_KM };
}

/** Geocentric apparent place (true equator and equinox of date) of a body at `jdUt`. */
export function geocentric(body: Body, jdUt: number): Place {
  const jde = jdeFromJd(jdUt);
  switch (body) {
    case 'sun':
      return placeFromAu(sunApparent(jde));
    case 'moon': {
      const moon = moonPosition(jde);
      return { ofDate: moon.equatorial, distanceKm: moon.distanceKm };
    }
    default:
      return placeFromAu(planetApparent(body, jde));
  }
}

/**
 * Whether the body moves slowly and smoothly enough for the interpolation table of
 * `ephemeris.ts`. The Moon does not: it covers 13° a day, and its series is cheap to evaluate
 * directly.
 */
export function isTabulated(body: Body): boolean {
  return body !== 'moon';
}

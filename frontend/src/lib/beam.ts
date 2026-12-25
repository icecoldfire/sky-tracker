// Geometry of the interferometer's fixed dishes. They point somewhere on the meridian at a chosen
// elevation, and a source is recorded while the sky's rotation carries it through the beam around
// its meridian passage.
//
// Simplifications, both deliberate:
// - The beam is treated as circular, with the half-power beam width as its diameter.
// - Every body drifts at the sidereal rate and keeps the declination it culminates with. The Moon
//   lags the stars and so drifts about 3 % more slowly; its real time in the beam is that much
//   longer than reported here.

import { clampUnit, HALF_TURN_DEG, norm180, toDegrees, toRadians } from '../astro/angles';
import { SIDEREAL_DEG_PER_HOUR } from '../astro/time';
import { MS_PER_HOUR } from './duration';

export type MeridianSide = 'south' | 'north';

/** A direction on the meridian: an altitude on the southern or the northern side of the zenith. */
export interface MeridianPoint {
  altDeg: number;
  side: MeridianSide;
}

export interface Pointing {
  /** Elevation of the dishes above the horizon, 0–90°. */
  elevationDeg: number;
  /** Side of the zenith the dishes lean towards. */
  direction: MeridianSide;
  /** Half-power beam width: the full angular diameter of the beam. */
  beamWidthDeg: number;
}

const ZENITH_DEG = 90;
/** HPBW of a uniformly illuminated-ish dish is about this many degrees times wavelength/diameter. */
const HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER = 70;
/** Wavelength of the 1420.4 MHz hydrogen line the interferometer observes at, in metres. */
export const H_LINE_WAVELENGTH_M = 0.211;

/** Side of the zenith for a transit azimuth: within 90° of north is north, everything else south. */
export function sideFromAzimuth(azDeg: number): MeridianSide {
  return Math.abs(norm180(azDeg)) < ZENITH_DEG ? 'north' : 'south';
}

/**
 * Side of the zenith on which a body of the given declination culminates (upper transit) at the
 * given latitude: north when it passes on the pole side of the zenith.
 */
export function sideFromDeclination(decDeg: number, latDeg: number): MeridianSide {
  return decDeg > latDeg ? 'north' : 'south';
}

/**
 * Meridian angle: position along the meridian measured from the south horizon through the zenith
 * to the north horizon (0 = south horizon, 90 = zenith, 180 = north horizon).
 */
export function meridianAngle(point: MeridianPoint): number {
  return point.side === 'south' ? point.altDeg : HALF_TURN_DEG - point.altDeg;
}

export function pointingTarget(pointing: Pointing): MeridianPoint {
  return { altDeg: pointing.elevationDeg, side: pointing.direction };
}

/**
 * Declination of a point on the meridian seen from latitude `latDeg`: `lat + m − 90`. Beyond the
 * celestial pole (a lower culmination) the result is folded back into −90…+90.
 */
export function declinationOf(point: MeridianPoint, latDeg: number): number {
  const dec = latDeg + meridianAngle(point) - ZENITH_DEG;
  if (dec > ZENITH_DEG) return HALF_TURN_DEG - dec;
  if (dec < -ZENITH_DEG) return -HALF_TURN_DEG - dec;
  return dec;
}

/**
 * Whether a point on the meridian lies below the celestial pole. What passes there is at its lower
 * culmination, half a sidereal day away from its upper transit.
 */
export function isBelowPole(point: MeridianPoint, latDeg: number): boolean {
  return Math.abs(latDeg + meridianAngle(point) - ZENITH_DEG) > ZENITH_DEG;
}

/** Side of the zenith the visible celestial pole is on, and so every lower culmination that is up. */
export function sideOfPole(latDeg: number): MeridianSide {
  return latDeg < 0 ? 'south' : 'north';
}

/** Declination the dishes point at. */
export function pointedDeclination(pointing: Pointing, latDeg: number): number {
  return declinationOf(pointingTarget(pointing), latDeg);
}

/** Signed distance of a transit from the beam centre in degrees; positive = north of the centre. */
export function beamOffset(transit: MeridianPoint, pointing: Pointing): number {
  return meridianAngle(transit) - meridianAngle(pointingTarget(pointing));
}

export function isInBeam(offsetDeg: number, beamWidthDeg: number): boolean {
  return Math.abs(offsetDeg) <= beamWidthDeg / 2;
}

const AZIMUTH_OF_SIDE = { south: HALF_TURN_DEG, north: 0 } as const;

/** Azimuth the dishes face: due south or due north. */
export function pointingAzimuth(pointing: Pointing): number {
  return AZIMUTH_OF_SIDE[pointing.direction];
}

/** Angle on the sky between a direction (altitude, azimuth) and the centre of the beam, 0–180°. */
export function separationFromBeam(altDeg: number, azDeg: number, pointing: Pointing): number {
  const alt = toRadians(altDeg);
  const beamAlt = toRadians(pointing.elevationDeg);
  const azimuthBetween = toRadians(azDeg - pointingAzimuth(pointing));
  const cosine =
    Math.sin(alt) * Math.sin(beamAlt) + Math.cos(alt) * Math.cos(beamAlt) * Math.cos(azimuthBetween);
  return toDegrees(Math.acos(clampUnit(cosine)));
}

/** Whether a direction on the sky is within half the beam width of the beam's centre. */
export function isDirectionInBeam(altDeg: number, azDeg: number, pointing: Pointing): boolean {
  return separationFromBeam(altDeg, azDeg, pointing) <= pointing.beamWidthDeg / 2;
}

export type BeamCrossing =
  /** The transit passes outside the beam. */
  | { kind: 'miss'; offsetDeg: number }
  /** The source drifts through the beam between `entryMs` and `exitMs` (epoch milliseconds). */
  | { kind: 'crossing'; offsetDeg: number; entryMs: number; exitMs: number }
  /** So close to the pole that it circles inside the beam and never leaves it. */
  | { kind: 'stays'; offsetDeg: number };

/**
 * When a source that culminates at `transit` (at `transitMs`) is inside the beam. The culmination
 * may be an upper or a lower one.
 *
 * The source moves around the pole at the sidereal rate, so its hour angle from the culmination
 * says where it is. It is in the beam while its distance to the centre of the beam is at most the
 * radius, which by the cosine rule is the hour angle where
 * `cos radius = sin dec · sin dec₀ + cos dec · cos dec₀ · cos H`, dec₀ being what the dishes point at.
 */
export function beamCrossing(
  transit: MeridianPoint,
  transitMs: number,
  pointing: Pointing,
  latDeg: number,
): BeamCrossing {
  const offsetDeg = beamOffset(transit, pointing);
  if (!isInBeam(offsetDeg, pointing.beamWidthDeg)) return { kind: 'miss', offsetDeg };
  // Across the pole from the centre of the beam the source is as far from it as it ever gets.
  const acrossPole = isBelowPole(transit, latDeg) !== isBelowPole(pointingTarget(pointing), latDeg);
  if (acrossPole) return { kind: 'stays', offsetDeg };

  const dec = toRadians(declinationOf(transit, latDeg));
  const beamDec = toRadians(pointedDeclination(pointing, latDeg));
  const reach = Math.cos(toRadians(pointing.beamWidthDeg / 2)) - Math.sin(dec) * Math.sin(beamDec);
  const swing = Math.cos(dec) * Math.cos(beamDec);
  // Compared as a product, so that the pole itself (no swing at all) needs no division.
  if (reach <= -swing) return { kind: 'stays', offsetDeg };

  const halfCrossingDeg = toDegrees(Math.acos(clampUnit(reach / swing)));
  const halfCrossingMs = (halfCrossingDeg / SIDEREAL_DEG_PER_HOUR) * MS_PER_HOUR;
  return { kind: 'crossing', offsetDeg, entryMs: transitMs - halfCrossingMs, exitMs: transitMs + halfCrossingMs };
}

/** The pointing that puts a transit in the centre of the beam, keeping the given beam width. */
export function pointingFor(transit: MeridianPoint, beamWidthDeg: number): Pointing {
  return { elevationDeg: transit.altDeg, direction: transit.side, beamWidthDeg };
}

/** Approximate half-power beam width of a dish of the given diameter at 21 cm: 70° × λ / D. */
export function beamWidthForDish(diameterM: number): number {
  return (HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER * H_LINE_WAVELENGTH_M) / diameterM;
}

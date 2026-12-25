// Where the fixed dishes point: somewhere on the meridian, at a chosen elevation. The geometry of
// that direction and of the beam around it, which is taken as a circle with the half-power beam
// width as its diameter.

import { FULL_TURN_DEG, HALF_TURN_DEG, MAX_DEC_DEG, norm180 } from './angles';
import { angularSeparationDeg, AZIMUTH_EAST_DEG, AZIMUTH_NORTH_DEG, AZIMUTH_SOUTH_DEG, ZENITH_ALT_DEG } from './coords';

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

/** Elevations the dishes can be set to, degrees. */
export const ELEVATION_RANGE = { min: 0, max: 90 } as const;
/** Beam widths that are accepted, degrees. */
export const BEAM_WIDTH_RANGE = { min: 0.1, max: 30 } as const;

/**
 * Side of the zenith for a transit azimuth: within 90° of north is north, everything else south.
 * A culmination exactly at the zenith has no side of its own; the engine gives it azimuth 180°, so
 * it counts as south.
 */
export function sideFromAzimuth(azDeg: number): MeridianSide {
  return Math.abs(norm180(azDeg)) < AZIMUTH_EAST_DEG ? 'north' : 'south';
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
  const dec = latDeg + meridianAngle(point) - ZENITH_ALT_DEG;
  if (dec > MAX_DEC_DEG) return HALF_TURN_DEG - dec;
  if (dec < -MAX_DEC_DEG) return -HALF_TURN_DEG - dec;
  return dec;
}

/**
 * Whether a point on the meridian lies below the celestial pole. What passes there is at its lower
 * culmination, half a sidereal day away from its upper transit.
 */
export function isBelowPole(point: MeridianPoint, latDeg: number): boolean {
  return Math.abs(latDeg + meridianAngle(point) - ZENITH_ALT_DEG) > MAX_DEC_DEG;
}

/** Declination the dishes point at. */
export function pointedDeclination(pointing: Pointing, latDeg: number): number {
  return declinationOf(pointingTarget(pointing), latDeg);
}

/** Where a culmination lies as seen from the centre of the beam. */
export type OffsetDirection =
  /** On the same side of the zenith, at a greater or a smaller altitude. */
  | 'higher'
  | 'lower'
  /** On the other side of the zenith from where the dishes point. */
  | 'across_zenith';

export interface BeamOffset {
  /**
   * Angle on the sky from the centre of the beam, 0–180°: the shorter way round the meridian, which
   * goes under the horizon for a point further below the opposite horizon than the beam is above its own.
   */
  distanceDeg: number;
  direction: OffsetDirection;
}

/** How far a point on the meridian is from the centre of the beam, and which way. */
export function beamOffset(point: MeridianPoint, pointing: Pointing): BeamOffset {
  const target = pointingTarget(pointing);
  const aroundDeg = Math.abs(meridianAngle(point) - meridianAngle(target));
  const distanceDeg = Math.min(aroundDeg, FULL_TURN_DEG - aroundDeg);
  // The zenith itself is on neither side: from there everything is lower, and it is higher than all.
  const sidesDiffer = point.side !== target.side && point.altDeg < ZENITH_ALT_DEG && target.altDeg < ZENITH_ALT_DEG;
  if (sidesDiffer) return { distanceDeg, direction: 'across_zenith' };
  return { distanceDeg, direction: point.altDeg >= target.altDeg ? 'higher' : 'lower' };
}

const AZIMUTH_OF_SIDE = { south: AZIMUTH_SOUTH_DEG, north: AZIMUTH_NORTH_DEG } as const;

/** Azimuth the dishes face: due south or due north. */
export function pointingAzimuth(pointing: Pointing): number {
  return AZIMUTH_OF_SIDE[pointing.direction];
}

/** Angle on the sky between a direction (altitude, azimuth) and the centre of the beam, 0–180°. */
export function separationFromBeam(altDeg: number, azDeg: number, pointing: Pointing): number {
  // Azimuth and altitude are a longitude and a latitude on the sphere, as right ascension and
  // declination are.
  return angularSeparationDeg(
    { raDeg: azDeg, decDeg: altDeg },
    { raDeg: pointingAzimuth(pointing), decDeg: pointing.elevationDeg },
  );
}

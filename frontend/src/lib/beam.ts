// The beam of the interferometer's fixed dishes as the user interface needs it: what is inside it
// at a given moment, how to aim it, and how wide it is for a dish. When a source crosses it is
// worked out by the engine (`astro/beamCrossings`).

import { isBelowPole, pointingTarget, separationFromBeam } from '../astro/pointing';
import type { MeridianPoint, Pointing } from '../astro/pointing';

/** HPBW of a uniformly illuminated-ish dish is about this many degrees times wavelength/diameter. */
export const HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER = 70;
/** Wavelength of the 1420.4 MHz hydrogen line the interferometer observes at, in metres. */
export const H_LINE_WAVELENGTH_M = 0.211;

export function samePointing(a: Pointing, b: Pointing): boolean {
  return a.elevationDeg === b.elevationDeg && a.direction === b.direction && a.beamWidthDeg === b.beamWidthDeg;
}

/** Whether a direction on the sky is within half the beam width of the beam's centre. */
export function isDirectionInBeam(altDeg: number, azDeg: number, pointing: Pointing): boolean {
  return separationFromBeam(altDeg, azDeg, pointing) <= pointing.beamWidthDeg / 2;
}

/** Whether the dishes point below the celestial pole, where sources are at their lower culmination. */
export function pointsBelowPole(pointing: Pointing, latDeg: number): boolean {
  return isBelowPole(pointingTarget(pointing), latDeg);
}

/** The pointing that puts a transit in the centre of the beam, keeping the given beam width. */
export function pointingFor(transit: MeridianPoint, beamWidthDeg: number): Pointing {
  return { elevationDeg: transit.altDeg, direction: transit.side, beamWidthDeg };
}

/** Approximate half-power beam width of a dish of the given diameter at 21 cm: 70° × λ / D. */
export function beamWidthForDish(diameterM: number): number {
  return (HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER * H_LINE_WAVELENGTH_M) / diameterM;
}

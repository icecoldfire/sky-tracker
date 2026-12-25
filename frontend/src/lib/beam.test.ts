import { describe, expect, it } from 'vitest';
import { SIDEREAL_DEG_PER_HOUR } from '../astro/time';
import {
  beamCrossing,
  beamOffset,
  beamWidthForDish,
  declinationOf,
  isBelowPole,
  isDirectionInBeam,
  isInBeam,
  meridianAngle,
  pointedDeclination,
  pointingAzimuth,
  pointingFor,
  pointingTarget,
  separationFromBeam,
  sideFromAzimuth,
  sideFromDeclination,
  sideOfPole,
} from './beam';
import type { MeridianPoint, Pointing } from './beam';

const STATION_LAT = 51.190437;
const TRANSIT_MS = Date.parse('2026-12-24T21:00:00Z');
const HOUR_MS = 3_600_000;

const south = (altDeg: number): MeridianPoint => ({ altDeg, side: 'south' });
const north = (altDeg: number): MeridianPoint => ({ altDeg, side: 'north' });
const pointing = (elevationDeg: number, direction: 'south' | 'north' = 'south', beamWidthDeg = 5): Pointing => ({
  elevationDeg,
  direction,
  beamWidthDeg,
});

describe('sideFromAzimuth', () => {
  it('treats azimuths within 90° of north as north, the rest as south', () => {
    expect(sideFromAzimuth(0)).toBe('north');
    expect(sideFromAzimuth(360)).toBe('north');
    expect(sideFromAzimuth(0.0003)).toBe('north');
    expect(sideFromAzimuth(359.9)).toBe('north');
    expect(sideFromAzimuth(-10)).toBe('north');
    expect(sideFromAzimuth(89.9)).toBe('north');
    expect(sideFromAzimuth(270.1)).toBe('north');
    expect(sideFromAzimuth(180)).toBe('south');
    expect(sideFromAzimuth(179.9997)).toBe('south');
    expect(sideFromAzimuth(90)).toBe('south');
    expect(sideFromAzimuth(540)).toBe('south');
  });
});

describe('sideFromDeclination', () => {
  it('puts bodies north of the zenith when their declination exceeds the latitude', () => {
    expect(sideFromDeclination(58.8, STATION_LAT)).toBe('north');
    expect(sideFromDeclination(40.7, STATION_LAT)).toBe('south');
    expect(sideFromDeclination(-29, STATION_LAT)).toBe('south');
  });
});

describe('meridianAngle', () => {
  it('runs from 0 at the south horizon through 90 at the zenith to 180 at the north horizon', () => {
    expect(meridianAngle(south(0))).toBe(0);
    expect(meridianAngle(south(60))).toBe(60);
    expect(meridianAngle(south(90))).toBe(90);
    expect(meridianAngle(north(90))).toBe(90);
    expect(meridianAngle(north(82.2))).toBeCloseTo(97.8, 9);
    expect(meridianAngle(north(0))).toBe(180);
  });
});

describe('declination', () => {
  it('gives Cas A its declination from its transit at Broechem (alt 82.2° on the north side)', () => {
    expect(declinationOf(north(82.2), STATION_LAT)).toBeCloseTo(58.99, 2);
  });

  it('is the latitude at the zenith and lat − 90 on the south horizon', () => {
    expect(declinationOf(south(90), STATION_LAT)).toBeCloseTo(STATION_LAT, 9);
    expect(declinationOf(north(90), STATION_LAT)).toBeCloseTo(STATION_LAT, 9);
    expect(declinationOf(south(0), STATION_LAT)).toBeCloseTo(STATION_LAT - 90, 9);
  });

  it('reaches +90 at the pole and folds back beyond it (lower culmination)', () => {
    expect(declinationOf(north(STATION_LAT), STATION_LAT)).toBeCloseTo(90, 9);
    expect(declinationOf(north(STATION_LAT - 10), STATION_LAT)).toBeCloseTo(80, 9);
    expect(declinationOf(north(0), STATION_LAT)).toBeCloseTo(90 - STATION_LAT, 9);
  });

  it('folds at the south pole for a southern observer', () => {
    expect(declinationOf(south(20), -40)).toBeCloseTo(-70, 9);
  });

  it('is what the dishes point at', () => {
    expect(pointedDeclination(pointing(60), STATION_LAT)).toBeCloseTo(21.19, 2);
    expect(pointedDeclination(pointing(82.2, 'north'), STATION_LAT)).toBeCloseTo(58.99, 2);
    expect(pointingTarget(pointing(60, 'north'))).toEqual({ altDeg: 60, side: 'north' });
  });
});

describe('beamOffset and isInBeam', () => {
  it('is zero on the centre and signed positive towards the north', () => {
    expect(beamOffset(south(60), pointing(60))).toBe(0);
    expect(beamOffset(south(62), pointing(60))).toBe(2);
    expect(beamOffset(south(57), pointing(60))).toBe(-3);
  });

  it('measures across the zenith', () => {
    // Dishes 88° south, source 88° on the north side: 4° apart, the source being further north.
    expect(beamOffset(north(88), pointing(88))).toBeCloseTo(4, 9);
    expect(beamOffset(south(88), pointing(88, 'north'))).toBeCloseTo(-4, 9);
  });

  it('counts the edge as inside and anything beyond as outside', () => {
    expect(isInBeam(0, 5)).toBe(true);
    expect(isInBeam(2.5, 5)).toBe(true);
    expect(isInBeam(-2.5, 5)).toBe(true);
    expect(isInBeam(2.5001, 5)).toBe(false);
    expect(isInBeam(-2.6, 5)).toBe(false);
  });
});

describe('beamCrossing', () => {
  it('takes 5 / 15.041067 h (19 min 57 s) to cross a 5° beam through its centre at declination 0', () => {
    // At the equator the celestial equator passes through the zenith.
    const crossing = beamCrossing(south(90), TRANSIT_MS, pointing(90), 0);
    if (crossing.kind !== 'crossing') throw new Error(`expected a crossing, got ${crossing.kind}`);
    const totalSeconds = (crossing.exitMs - crossing.entryMs) / 1000;
    expect(totalSeconds).toBeCloseTo((5 / SIDEREAL_DEG_PER_HOUR) * 3600, 6);
    expect(Math.round(totalSeconds)).toBe(19 * 60 + 57);
    expect(crossing.offsetDeg).toBe(0);
    // Symmetric about the transit.
    expect(TRANSIT_MS - crossing.entryMs).toBeCloseTo(crossing.exitMs - TRANSIT_MS, 6);
  });

  it('takes longer at high declination, by 1 / cos(dec)', () => {
    const equator = beamCrossing(south(90 - STATION_LAT), TRANSIT_MS, pointing(90 - STATION_LAT), STATION_LAT);
    const casA = beamCrossing(north(82.2), TRANSIT_MS, pointing(82.2, 'north'), STATION_LAT);
    if (equator.kind !== 'crossing' || casA.kind !== 'crossing') throw new Error('expected crossings');
    const ratio = (casA.exitMs - casA.entryMs) / (equator.exitMs - equator.entryMs);
    expect(ratio).toBeCloseTo(1 / Math.cos((58.99 * Math.PI) / 180), 2);
  });

  it('shortens off-centre along the chord and shrinks to an instant on the edge', () => {
    const centred = beamCrossing(south(60), TRANSIT_MS, pointing(60), STATION_LAT);
    const offCentre = beamCrossing(south(61.5), TRANSIT_MS, pointing(60), STATION_LAT);
    const onEdge = beamCrossing(south(62.5), TRANSIT_MS, pointing(60), STATION_LAT);
    if (centred.kind !== 'crossing' || offCentre.kind !== 'crossing' || onEdge.kind !== 'crossing') {
      throw new Error('expected crossings');
    }
    // Half-chord sqrt(2.5² − 1.5²) = 2 of 2.5, at nearly the same declination.
    const ratio = (offCentre.exitMs - offCentre.entryMs) / (centred.exitMs - centred.entryMs);
    expect(ratio).toBeGreaterThan(0.79);
    expect(ratio).toBeLessThan(0.83);
    expect(offCentre.offsetDeg).toBeCloseTo(1.5, 9);
    expect(onEdge.exitMs - onEdge.entryMs).toBe(0);
    expect(onEdge.offsetDeg).toBeCloseTo(2.5, 9);
  });

  it('misses just outside the edge, on either side', () => {
    const above = beamCrossing(south(62.6), TRANSIT_MS, pointing(60), STATION_LAT);
    expect(above.kind).toBe('miss');
    expect(above.offsetDeg).toBeCloseTo(2.6, 9);
    expect(beamCrossing(south(57.3), TRANSIT_MS, pointing(60), STATION_LAT).kind).toBe('miss');
  });

  it('handles a source north of the zenith with the dishes on the same side', () => {
    const crossing = beamCrossing(north(82.2), TRANSIT_MS, pointing(81, 'north'), STATION_LAT);
    expect(crossing.kind).toBe('crossing');
    // Lower altitude on the north side is further north.
    expect(crossing.offsetDeg).toBeCloseTo(-1.2, 9);
  });

  it('catches sources on both sides of the zenith when pointing straight up', () => {
    const northSide = beamCrossing(north(88.5), TRANSIT_MS, pointing(90), STATION_LAT);
    expect(northSide.kind).toBe('crossing');
    expect(northSide.offsetDeg).toBeCloseTo(1.5, 9);
    const southSide = beamCrossing(south(88.5), TRANSIT_MS, pointing(90, 'north'), STATION_LAT);
    expect(southSide.kind).toBe('crossing');
    expect(southSide.offsetDeg).toBeCloseTo(-1.5, 9);
    expect(beamCrossing(south(87), TRANSIT_MS, pointing(90), STATION_LAT).kind).toBe('miss');
  });

  it('reports a source next to the pole as staying in the beam instead of a huge duration', () => {
    const nearPole = north(STATION_LAT + 0.2);
    const polar = beamCrossing(nearPole, TRANSIT_MS, pointing(STATION_LAT, 'north'), STATION_LAT);
    expect(polar.kind).toBe('stays');
    expect(polar.offsetDeg).toBeCloseTo(-0.2, 9);
    // Exactly at the pole the drift rate is zero.
    expect(beamCrossing(north(STATION_LAT), TRANSIT_MS, pointing(STATION_LAT, 'north'), STATION_LAT).kind).toBe('stays');
  });

  it('takes longer close to the pole than the straight line through the beam suggests', () => {
    // Polar distance 10°, a 5° beam: sin(H/2) = sin(2.5°/2) / sin(10°) for the hour angle at the edge.
    const crossing = beamCrossing(north(STATION_LAT + 10), TRANSIT_MS, pointing(STATION_LAT + 10, 'north'), STATION_LAT);
    if (crossing.kind !== 'crossing') throw new Error('expected a crossing');
    const sine = Math.sin((1.25 * Math.PI) / 180) / Math.sin((10 * Math.PI) / 180);
    const hours = (4 * Math.asin(sine) * (180 / Math.PI)) / SIDEREAL_DEG_PER_HOUR;
    expect((crossing.exitMs - crossing.entryMs) / HOUR_MS).toBeCloseTo(hours, 6);
  });

  it('gives a source below the pole the same time in the beam as one as far above it', () => {
    const above = beamCrossing(north(STATION_LAT + 8), TRANSIT_MS, pointing(STATION_LAT + 7, 'north'), STATION_LAT);
    const below = beamCrossing(north(STATION_LAT - 8), TRANSIT_MS, pointing(STATION_LAT - 7, 'north'), STATION_LAT);
    if (above.kind !== 'crossing' || below.kind !== 'crossing') throw new Error('expected crossings');
    expect(below.exitMs - below.entryMs).toBeCloseTo(above.exitMs - above.entryMs, 3);
    // Lower on the northern side is further north; higher is further south.
    expect(below.offsetDeg).toBeCloseTo(1, 9);
    expect(above.offsetDeg).toBeCloseTo(-1, 9);
  });

  it('never lets a source leave whose far side of the pole is still in the beam', () => {
    // The dishes point 1° below the pole; the source passes 1° above it, at 2° from the centre.
    const farSide = beamCrossing(north(STATION_LAT + 1), TRANSIT_MS, pointing(STATION_LAT - 1, 'north'), STATION_LAT);
    expect(farSide.kind).toBe('stays');
    // At 2° from the pole it is 1° away below the pole but 3° away above it.
    const leaves = beamCrossing(north(STATION_LAT - 2), TRANSIT_MS, pointing(STATION_LAT - 1, 'north'), STATION_LAT);
    expect(leaves.kind).toBe('crossing');
  });

  it('works around the southern pole for a southern observer', () => {
    const lat = -30;
    // The pole is 30° up in the south; 20° up lies below it, at declination −80°.
    expect(isBelowPole(south(20), lat)).toBe(true);
    const crossing = beamCrossing(south(21), TRANSIT_MS, pointing(20, 'south'), lat);
    const mirrored = beamCrossing(north(21), TRANSIT_MS, pointing(20, 'north'), -lat);
    if (crossing.kind !== 'crossing' || mirrored.kind !== 'crossing') throw new Error('expected crossings');
    expect(crossing.exitMs - crossing.entryMs).toBeCloseTo(mirrored.exitMs - mirrored.entryMs, 3);
    expect(crossing.offsetDeg).toBeCloseTo(1, 9);
    expect(mirrored.offsetDeg).toBeCloseTo(-1, 9);
  });
});

describe('isBelowPole and sideOfPole', () => {
  it('knows which part of the meridian lies between the pole and the horizon under it', () => {
    expect(isBelowPole(north(STATION_LAT - 0.1), STATION_LAT)).toBe(true);
    expect(isBelowPole(north(STATION_LAT + 0.1), STATION_LAT)).toBe(false);
    expect(isBelowPole(south(10), STATION_LAT)).toBe(false);
    expect(isBelowPole(south(39.9), -40)).toBe(true);
    expect(isBelowPole(south(40.1), -40)).toBe(false);
    expect(isBelowPole(north(10), -40)).toBe(false);
  });

  it('puts the visible pole in the north for a northern observer and in the south for a southern one', () => {
    expect(sideOfPole(STATION_LAT)).toBe('north');
    expect(sideOfPole(-40)).toBe('south');
  });
});

describe('pointingFor', () => {
  it('centres the given transit and keeps the beam width', () => {
    const target = pointingFor(north(82.2), 4.9);
    expect(target).toEqual({ elevationDeg: 82.2, direction: 'north', beamWidthDeg: 4.9 });
    expect(beamOffset(north(82.2), target)).toBe(0);
  });
});

describe('beamWidthForDish', () => {
  it('is about 70° × 0.211 m / D', () => {
    expect(beamWidthForDish(3)).toBeCloseTo(4.92, 2);
    expect(beamWidthForDish(1.5)).toBeCloseTo(9.85, 2);
    expect(beamWidthForDish(6)).toBeCloseTo(beamWidthForDish(3) / 2, 9);
  });
});

describe('separationFromBeam and isDirectionInBeam', () => {
  it('faces due south or due north', () => {
    expect(pointingAzimuth(pointing(60))).toBe(180);
    expect(pointingAzimuth(pointing(60, 'north'))).toBe(0);
  });

  it('is zero at the centre of the beam and the altitude difference on the meridian', () => {
    expect(separationFromBeam(60, 180, pointing(60))).toBeCloseTo(0, 6);
    expect(separationFromBeam(63, 180, pointing(60))).toBeCloseTo(3, 9);
    // Across the zenith: 88° south to 88° north is 4°.
    expect(separationFromBeam(88, 0, pointing(88))).toBeCloseTo(4, 9);
  });

  it('shrinks sideways with the cosine of the altitude', () => {
    // 10° of azimuth at 60° altitude is about 5° on the sky.
    expect(separationFromBeam(60, 190, pointing(60))).toBeCloseTo(4.997, 2);
    expect(separationFromBeam(0, 190, pointing(0))).toBeCloseTo(10, 9);
  });

  it('counts a source inside half the beam width as in the beam', () => {
    expect(isDirectionInBeam(60, 180, pointing(60))).toBe(true);
    expect(isDirectionInBeam(62.4, 180, pointing(60))).toBe(true);
    expect(isDirectionInBeam(62.6, 180, pointing(60))).toBe(false);
    expect(isDirectionInBeam(60, 186, pointing(60))).toBe(false);
    expect(isDirectionInBeam(60, 0, pointing(60))).toBe(false);
  });
});

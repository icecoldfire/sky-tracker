import { describe, expect, it } from 'vitest';
import {
  beamOffset,
  declinationOf,
  isBelowPole,
  meridianAngle,
  pointedDeclination,
  pointingAzimuth,
  pointingTarget,
  separationFromBeam,
  sideFromAzimuth,
} from './pointing';
import type { MeridianPoint, MeridianSide, Pointing } from './pointing';

const STATION_LAT = 51.190437;

const south = (altDeg: number): MeridianPoint => ({ altDeg, side: 'south' });
const north = (altDeg: number): MeridianPoint => ({ altDeg, side: 'north' });
const pointing = (elevationDeg: number, direction: MeridianSide = 'south', beamWidthDeg = 5): Pointing => ({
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

describe('beamOffset', () => {
  it('is zero on the centre and higher or lower on the side the dishes lean to', () => {
    expect(beamOffset(south(60), pointing(60)).distanceDeg).toBe(0);
    expect(beamOffset(south(62), pointing(60))).toEqual({ distanceDeg: 2, direction: 'higher' });
    expect(beamOffset(south(57), pointing(60))).toEqual({ distanceDeg: 3, direction: 'lower' });
    expect(beamOffset(north(62), pointing(60, 'north'))).toEqual({ distanceDeg: 2, direction: 'higher' });
    expect(beamOffset(north(57), pointing(60, 'north'))).toEqual({ distanceDeg: 3, direction: 'lower' });
  });

  it('says so when the zenith lies in between', () => {
    expect(beamOffset(north(88), pointing(88))).toEqual({ distanceDeg: 4, direction: 'across_zenith' });
    expect(beamOffset(south(88), pointing(87, 'north'))).toEqual({ distanceDeg: 5, direction: 'across_zenith' });
  });

  it('is the angle on the sky also for a culmination deep below the opposite horizon', () => {
    // Pictor A seen from 78° north, 34° under the southern horizon, with the dishes low in the north:
    // 203.3° over the zenith, 156.7° the other way.
    const { distanceDeg, direction } = beamOffset(south(-34.0849), pointing(10.8, 'north'));
    expect(distanceDeg).toBeCloseTo(156.7151, 9);
    expect(direction).toBe('across_zenith');
    for (const elevation of [0, 10.8, 45, 90]) {
      for (const side of ['south', 'north'] as const) {
        const dishes = pointing(elevation, side);
        for (let altDeg = -90; altDeg <= 90; altDeg += 5) {
          for (const point of [south(altDeg), north(altDeg)]) {
            const separation = separationFromBeam(altDeg, point.side === 'south' ? 180 : 0, dishes);
            expect(beamOffset(point, dishes).distanceDeg).toBeCloseTo(separation, 5);
          }
        }
      }
    }
  });

  it('has everything lower than dishes that point straight up, and the zenith higher than any others', () => {
    for (const direction of ['south', 'north'] as const) {
      expect(beamOffset(north(88.5), pointing(90, direction))).toEqual({ distanceDeg: 1.5, direction: 'lower' });
      expect(beamOffset(south(88.5), pointing(90, direction))).toEqual({ distanceDeg: 1.5, direction: 'lower' });
      expect(beamOffset(south(90), pointing(89, direction))).toEqual({ distanceDeg: 1, direction: 'higher' });
    }
  });
});

describe('isBelowPole', () => {
  it('knows which part of the meridian lies between the pole and the horizon under it', () => {
    expect(isBelowPole(north(STATION_LAT - 0.1), STATION_LAT)).toBe(true);
    expect(isBelowPole(north(STATION_LAT + 0.1), STATION_LAT)).toBe(false);
    expect(isBelowPole(south(10), STATION_LAT)).toBe(false);
    expect(isBelowPole(south(39.9), -40)).toBe(true);
    expect(isBelowPole(south(40.1), -40)).toBe(false);
    expect(isBelowPole(north(10), -40)).toBe(false);
  });
});

describe('separationFromBeam', () => {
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
});

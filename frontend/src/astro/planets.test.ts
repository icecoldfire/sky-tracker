import { describe, expect, it } from 'vitest';
import { ARCSEC_PER_DEG } from './angles';
import { angularSeparationDeg } from './coords';
import type { Equatorial } from './coords';
import { PLANETS, planetApparent } from './planets';
import type { Planet } from './planets';
import { sunApparent } from './sun';
import { julianDay } from './testUtil';
import { jdeFromJd } from './time';

function place(planet: Planet, jde: number): Equatorial {
  return planetApparent(planet, jde).ofDate.position;
}

describe('planetApparent', () => {
  it('lists the seven planets in order of distance from the Sun', () => {
    expect(PLANETS).toEqual(['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
  });

  it('Meeus 33.a: Venus', () => {
    // Venus 1992-12-20 0h TD (JDE 2448976.5): apparent alpha = 21h04m41.454s,
    // delta = -18°53'16.84", true distance 0.910947 au.
    // Tolerance 0.5": Meeus uses a shorter truncation of VSOP87.
    const venus = planetApparent('venus', 2_448_976.5);
    const expected = {
      raDeg: (21.0 + 4.0 / 60.0 + 41.454 / 3600.0) * 15.0,
      decDeg: -(18.0 + 53.0 / 60.0 + 16.84 / 3600.0),
    };
    const separation = angularSeparationDeg(venus.ofDate.position, expected);
    expect(separation).toBeLessThan(0.5 / ARCSEC_PER_DEG);
    expect(Math.abs(venus.distanceAu - 0.910_947)).toBeLessThan(2e-5);
  });

  it('transit of Mercury in 2019', () => {
    // Transit of Mercury, greatest transit 2019-11-11 15:19:48 UT, minimum geocentric
    // separation from the Sun's centre 75.9" (Espenak, NASA transit catalogue).
    const jde = jdeFromJd(julianDay(2019, 11, 11.0 + (15.0 + 19.8 / 60.0) / 24.0));
    const separation = angularSeparationDeg(place('mercury', jde), sunApparent(jde).ofDate.position) * ARCSEC_PER_DEG;
    expect(Math.abs(separation - 75.9)).toBeLessThan(1.0);
  });

  it('transit of Venus in 2012', () => {
    // Transit of Venus, greatest transit 2012-06-06 01:29:36 UT, minimum separation
    // 554.4" (Espenak, NASA transit catalogue).
    const jde = jdeFromJd(julianDay(2012, 6, 6.0 + (1.0 + 29.6 / 60.0) / 24.0));
    const separation = angularSeparationDeg(place('venus', jde), sunApparent(jde).ofDate.position) * ARCSEC_PER_DEG;
    expect(Math.abs(separation - 554.4)).toBeLessThan(1.0);
  });

  it('great conjunction of 2020', () => {
    // Jupiter–Saturn great conjunction of 2020-12-21, about 18:20 UT: minimum separation
    // 6.1' (0.102°).
    const jde = jdeFromJd(julianDay(2020, 12, 21.0 + (18.0 + 20.0 / 60.0) / 24.0));
    const separation = angularSeparationDeg(place('jupiter', jde), place('saturn', jde));
    expect(Math.abs(separation - 0.102)).toBeLessThan(0.002);
  });
});

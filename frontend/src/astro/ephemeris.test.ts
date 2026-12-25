import { describe, expect, it } from 'vitest';
import { ARCSEC_PER_DEG } from './angles';
import { BODIES, geocentric, isTabulated } from './body';
import { angularSeparationDeg, hourAngleDeg } from './coords';
import { Tabulated, lagrangeWeights } from './ephemeris';

describe('lagrangeWeights', () => {
  it('reproduce cubics exactly', () => {
    const cubic = (x: number): number => 2.0 - x + 0.5 * x * x + 0.25 * x * x * x;
    for (const p of [0.0, 0.3, 0.5, 0.999]) {
      const [before, at0, at1, after] = lagrangeWeights(p);
      const interpolated = before * cubic(-1.0) + at0 * cubic(0.0) + at1 * cubic(1.0) + after * cubic(2.0);
      expect(Math.abs(interpolated - cubic(p))).toBeLessThan(1e-14);
    }
  });
});

describe('Tabulated', () => {
  it('tabulates every body but the Moon', () => {
    expect(BODIES.filter(isTabulated)).toEqual([
      'sun',
      'mercury',
      'venus',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
    ]);
  });

  it('interpolation matches the direct computation', { timeout: 60_000 }, () => {
    // Every tabulated body, every 1.7 h over 60 days in three different years — Mercury
    // near inferior conjunction included (2019-11-11, where it moves fastest).
    const toleranceArcsec = 0.01;
    for (const body of BODIES.filter(isTabulated)) {
      const table = new Tabulated(body);
      let worst = 0;
      let worstHourAngle = 0;
      let worstDistance = 0;
      for (const start of [2_378_600.3, 2_458_780.1, 2_469_700.7]) {
        for (let step = 0; step < 850; step += 1) {
          const jdUt = start + step * 0.0711;
          const direct = geocentric(body, jdUt);
          const interpolated = table.place(jdUt);
          const separation =
            angularSeparationDeg(direct.ofDate.position, interpolated.ofDate.position) * ARCSEC_PER_DEG;
          worst = Math.max(worst, separation);
          const hourAngleDifference =
            hourAngleDeg(interpolated.ofDate, jdUt, 0.0) - hourAngleDeg(direct.ofDate, jdUt, 0.0);
          worstHourAngle = Math.max(worstHourAngle, Math.abs(hourAngleDifference) * ARCSEC_PER_DEG);
          worstDistance = Math.max(worstDistance, Math.abs(interpolated.distanceKm / direct.distanceKm - 1.0));
        }
      }
      expect(worstHourAngle, body).toBeLessThan(toleranceArcsec);
      expect(worstDistance, body).toBeLessThan(1e-8);
      expect(worst, body).toBeLessThan(toleranceArcsec);
    }
  });

  it('computes grid points once', () => {
    const table = new Tabulated('sun');
    expect(table.computedNodeCount).toBe(0);
    for (let step = 0; step < 100; step += 1) {
      table.place(2_461_398.5 + step * 0.001);
    }
    // 0.1 day lies within one grid interval or straddles two: four or five grid points.
    expect(table.computedNodeCount).toBeGreaterThanOrEqual(4);
    expect(table.computedNodeCount).toBeLessThanOrEqual(5);
  });

  it('returns a grid point itself at a grid instant', () => {
    // 2461398.5 is a multiple of the three-hour spacing: the weights are 0, 1, 0, 0.
    const jdUt = 2_461_398.5;
    const direct = geocentric('jupiter', jdUt);
    const tabulated = new Tabulated('jupiter').place(jdUt);
    expect(angularSeparationDeg(direct.ofDate.position, tabulated.ofDate.position)).toBeLessThan(1e-12);
    expect(tabulated.distanceKm).toBe(direct.distanceKm);
    expect(tabulated.ofDate.equinox).toEqual(direct.ofDate.equinox);
  });
});

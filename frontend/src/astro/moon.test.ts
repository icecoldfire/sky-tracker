import { describe, expect, it } from 'vitest';
import { moonPosition } from './moon';

describe('moonPosition', () => {
  it('Meeus 47.a', () => {
    // 1992-04-12 0h TD (JDE 2448724.5). Published: apparent lambda = 133.167265°,
    // beta = -3.229126°, Delta = 368409.7 km, alpha = 134.688470°, delta = +13.768368°.
    // The full series and the full nutation reproduce all of them to the printed digits.
    const moon = moonPosition(2_448_724.5);
    expect(Math.abs(moon.latDeg + 3.229_126)).toBeLessThan(2e-6);
    expect(Math.abs(moon.distanceKm - 368_409.7)).toBeLessThan(0.1);
    expect(Math.abs(moon.lonDeg - 133.167_265)).toBeLessThan(2e-6);
    expect(Math.abs(moon.equatorial.position.raDeg - 134.688_47)).toBeLessThan(2e-6);
    expect(Math.abs(moon.equatorial.position.decDeg - 13.768_368)).toBeLessThan(2e-6);
    expect(moon.equatorial.equinox.kind).toBe('trueOfDate');
  });
});

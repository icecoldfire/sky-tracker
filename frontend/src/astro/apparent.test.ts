import { describe, expect, it } from 'vitest';
import { ARCSEC_PER_DEG, toRadians } from './angles';
import { ABERRATION_CONSTANT_DEG, annualAberration, apparentFromMean, earthEccentricity } from './apparent';
import { precessFromJ2000 } from './coords';

describe('apparent place of a fixed source', () => {
  it('Meeus 23.a: theta Persei', () => {
    // theta Persei on 2028 Nov 13.19 TD (JDE 2462088.69). Mean place of date (ex. 21.b):
    // alpha = 41.547214°, delta = +49.348483°. Meeus finds +15.843" and +6.218" for the
    // nutation and +30.045" and +6.697" for the aberration in alpha and delta, hence the
    // apparent place alpha = 2h46m14.390s, delta = +49°21'07.45".
    // Tolerance 0.05": Meeus adds the two first-order corrections, while here the
    // aberration is applied before the nutation.
    const toleranceDeg = 0.05 / ARCSEC_PER_DEG;
    const jde = 2_462_088.69;
    const mean = precessFromJ2000({ raDeg: 41.054_063, decDeg: 49.227_75 }, jde);
    const apparent = apparentFromMean(mean.position, jde);
    expect(apparent.equinox.kind).toBe('trueOfDate');
    const raPublished = (2.0 + 46.0 / 60.0 + 14.39 / 3600.0) * 15.0;
    const decPublished = 49.0 + 21.0 / 60.0 + 7.45 / 3600.0;
    const raError = (apparent.position.raDeg - raPublished) * Math.cos(toRadians(decPublished));
    const decError = apparent.position.decDeg - decPublished;
    expect(Math.abs(raError)).toBeLessThan(toleranceDeg);
    expect(Math.abs(decError)).toBeLessThan(toleranceDeg);
  });
});

describe('annual aberration', () => {
  it('has the expected geometry', () => {
    // With the eccentricity terms at most kappa*e, a source in the direction of the Sun is
    // displaced by -kappa in longitude, a source at the Earth's apex (90° behind the Sun)
    // not at all in longitude, and the ecliptic pole by kappa on the sky.
    const t = 0.25;
    const sunLon = 100.0;
    const eccentricPart = ABERRATION_CONSTANT_DEG * earthEccentricity(t);
    const shiftAt = (lonDeg: number): number => {
      const displaced = annualAberration({ lonDeg, latDeg: 0.0 }, sunLon, t);
      expect(Math.abs(displaced.latDeg)).toBeLessThan(1e-12);
      return displaced.lonDeg - lonDeg;
    };
    expect(Math.abs(shiftAt(sunLon) + ABERRATION_CONSTANT_DEG)).toBeLessThanOrEqual(eccentricPart);
    expect(Math.abs(shiftAt(sunLon - 90.0))).toBeLessThanOrEqual(eccentricPart);
    expect(Math.abs(shiftAt(sunLon + 180.0) - ABERRATION_CONSTANT_DEG)).toBeLessThanOrEqual(eccentricPart);

    const nearPole = { lonDeg: sunLon - 90.0, latDeg: 89.0 };
    const displaced = annualAberration(nearPole, sunLon, t);
    const latitudeShift = displaced.latDeg - nearPole.latDeg;
    expect(Math.abs(Math.abs(latitudeShift) - ABERRATION_CONSTANT_DEG)).toBeLessThanOrEqual(2.0 * eccentricPart);
  });
});

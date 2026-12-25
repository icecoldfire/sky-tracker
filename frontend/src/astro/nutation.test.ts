import { describe, expect, it } from 'vitest';
import { ARCSEC_PER_DEG } from './angles';
import { TERMS, nutationAt } from './nutation';
import { pairwise } from './numeric';
import { centuriesSinceJ2000 } from './time';

describe('nutation', () => {
  it('Meeus 22.a', () => {
    // 1987-04-10 0h TD (JDE 2446895.5). Published: delta-psi = -3.788", delta-epsilon =
    // +9.443", epsilon = 23°26'36.850". Tolerance: half a unit of the last printed digit.
    const nutation = nutationAt(centuriesSinceJ2000(2_446_895.5));
    const dpsiArcsec = nutation.dpsiDeg * ARCSEC_PER_DEG;
    const depsArcsec = nutation.depsDeg * ARCSEC_PER_DEG;
    expect(Math.abs(dpsiArcsec + 3.788)).toBeLessThan(0.0005);
    expect(Math.abs(depsArcsec - 9.443)).toBeLessThan(0.0005);
    const obliquityArcsec = (nutation.trueObliquityDeg - 23.0) * ARCSEC_PER_DEG;
    const published = 26.0 * 60.0 + 36.85;
    expect(Math.abs(obliquityArcsec - published)).toBeLessThan(0.0005);
  });

  it('has the 63 terms in the order of the printed table', () => {
    expect(TERMS).toHaveLength(63);
    // Table 22.A lists its terms by decreasing size of the sine coefficient, so a
    // transposed row would show up here.
    for (const [larger, smaller] of pairwise(TERMS)) {
      expect(Math.abs(larger.sine[0])).toBeGreaterThanOrEqual(Math.abs(smaller.sine[0]));
    }
  });
});

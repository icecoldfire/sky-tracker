import { describe, expect, it } from 'vitest';
import { remEuclid, toDegrees } from './angles';
import { evaluate, heliocentricPosition, rectangular } from './vsop87';
import type { Coordinate, Series } from './vsop87';
import { EARTH, JUPITER, MARS, MERCURY, NEPTUNE, SATURN, URANUS, VENUS } from './vsop87Data';

const TAU = 2 * Math.PI;

/**
 * JD 2451545.0 (2000-01-01 12h) and JD 2415020.0 (1899-12-31 12h), the two epochs of the
 * check file that fall inside the supported range.
 */
const EPOCHS = [2_451_545.0, 2_415_020.0] as const;

type Lbr = readonly [lonRad: number, latRad: number, radiusAu: number];

/**
 * The VSOP87D entries (l in rad, b in rad, r in au) of the official check file `vsop87.chk`
 * (<https://ftp.imcce.fr/pub/ephem/planets/vsop87/>) at {@link EPOCHS}.
 */
const CHECK: readonly { readonly series: Series; readonly expected: readonly [Lbr, Lbr] }[] = [
  {
    series: MERCURY,
    expected: [
      [4.4293481036, -0.0527573409, 0.4664714751],
      [3.4851161911, 0.0565906173, 0.4183426275],
    ],
  },
  {
    series: VENUS,
    expected: [
      [3.1870221833, 0.0569782849, 0.7202129253],
      [5.9749622238, -0.0591260014, 0.7274719359],
    ],
  },
  {
    series: EARTH,
    expected: [
      [1.7519238681, -0.0000039656, 0.9833276819],
      [1.7391225563, -0.0000005679, 0.9832689778],
    ],
  },
  {
    series: MARS,
    expected: [
      [6.2735389983, -0.0247779824, 1.3912076925],
      [4.9942005211, -0.0271965869, 1.4218777705],
    ],
  },
  {
    series: JUPITER,
    expected: [
      [0.6334614186, -0.0205001039, 4.9653813154],
      [4.0927527024, 0.0161446618, 5.3850276671],
    ],
  },
  {
    series: SATURN,
    expected: [
      [0.7980038761, -0.0401984149, 9.1838483715],
      [4.6512836347, 0.0192701409, 10.0668531997],
    ],
  },
  {
    series: URANUS,
    expected: [
      [5.5225485803, -0.0119527838, 19.9240482667],
      [4.3397761173, 0.0011570307, 18.992716362],
    ],
  },
  {
    series: NEPTUNE,
    expected: [
      [5.3045629252, 0.0042236789, 30.1205328392],
      [1.4956195225, -0.021961003, 29.8710345051],
    ],
  },
];

describe('VSOP87', () => {
  it('truncated series match the official check values', () => {
    // The embedded series are truncated so that a geocentric place stays within 0.4" (worst
    // measured 0.37", Venus) of the full theory, 1800–2050 (see the header of `vsop87Data.ts`),
    // so they reproduce the check values of the full theory to that level: 2e-6 rad is 0.41",
    // and 2e-6 of the distance.
    const tolerance = 2e-6;
    for (const { series, expected } of CHECK) {
      EPOCHS.forEach((jde, index) => {
        const [lon, lat, radius] = expected[index === 0 ? 0 : 1];
        const got = heliocentricPosition(series, jde);
        const lonError = remEuclid(got.lonRad - lon + TAU / 2, TAU) - TAU / 2;
        expect(Math.abs(lonError)).toBeLessThan(tolerance);
        expect(Math.abs(got.latRad - lat)).toBeLessThan(tolerance);
        expect(Math.abs(got.radiusAu / radius - 1)).toBeLessThan(tolerance);
      });
    }
  });

  it('Venus in 1992 matches the full theory', () => {
    // Venus on 1992-12-20 0h TD (JDE 2448976.5), the instant of Meeus ex. 32.a. Expected
    // values are the sum of the complete VSOP87D.ven series: L = 26.114120°,
    // B = -2.620603°, R = 0.7246017 au. Meeus prints L = 26.11428°, B = -2.62070°,
    // R = 0.724603 from his own shorter truncation, 0.6" away from the full theory.
    const toleranceDeg = 0.3 / 3600.0;
    const venus = heliocentricPosition(VENUS, 2_448_976.5);
    const lonDeg = remEuclid(toDegrees(venus.lonRad), 360.0);
    expect(Math.abs(lonDeg - 26.114_12)).toBeLessThan(toleranceDeg);
    expect(Math.abs(toDegrees(venus.latRad) + 2.620_603)).toBeLessThan(toleranceDeg);
    expect(Math.abs(venus.radiusAu - 0.724_601_7)).toBeLessThan(1e-6);
  });

  it('evaluates the powers by Horner', () => {
    // 1 + 2τ + 3τ² at τ = 0.5 with constant (zero-frequency) terms.
    const polynomial: Coordinate = [[[1.0, 0.0, 0.0]], [[2.0, 0.0, 0.0]], [[3.0, 0.0, 0.0]]];
    // A single periodic term: 2·cos(π/3 + 4τ) at τ = 0.
    const periodic: Coordinate = [[[2.0, Math.PI / 3, 4.0]]];
    expect(Math.abs(evaluate(polynomial, 0.5) - 2.75)).toBeLessThan(1e-15);
    expect(Math.abs(evaluate(periodic, 0.0) - 1.0)).toBeLessThan(1e-15);
    // A power without terms contributes nothing, and neither does an empty coordinate.
    expect(evaluate([[[1.0, 0.0, 0.0]], [], [[3.0, 0.0, 0.0]]], 0.5)).toBe(1.75);
    expect(evaluate([], 0.5)).toBe(0);
  });

  it('converts to rectangular coordinates', () => {
    const [x, y, z] = rectangular({ lonRad: TAU / 4.0, latRad: 0.0, radiusAu: 2.0 });
    expect(Math.abs(x)).toBeLessThan(1e-15);
    expect(Math.abs(y - 2.0)).toBeLessThan(1e-15);
    expect(Math.abs(z)).toBeLessThan(1e-15);
  });
});

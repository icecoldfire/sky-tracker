// Nutation in longitude and obliquity: the IAU 1980 theory as tabulated by Meeus (ch. 22,
// table 22.A, the 63 terms of at least 0.0003″), good to about 0.001″ in both components
// relative to the full 106-term series.
//
// Source of the table: the published machine-readable copy of table 22.A in Sonia Keys' `meeus`
// library (`v3/nutation/nutation.go`, <https://github.com/soniakeys/meeus>, read 2026-12-24),
// checked against the worked example 22.a of the book.

import { ARCSEC_PER_DEG, toRadians } from './angles';
import { meanObliquityDeg } from './coords';

/** Unit of the tabulated coefficients: 0.0001″, expressed in degrees. */
const COEFFICIENT_UNIT_DEG = 0.0001 / ARCSEC_PER_DEG;

/** Multiples of the fundamental arguments D, M, M′, F and Ω. */
type Multiples = readonly [d: number, m: number, mPrime: number, f: number, omega: number];
/** The values of the fundamental arguments, in the order of {@link Multiples}, degrees. */
type FundamentalArguments = readonly [d: number, m: number, mPrime: number, f: number, omega: number];
/** A coefficient as a constant and a rate per Julian century, in units of 0.0001″. */
type Coefficient = readonly [constant: number, ratePerCentury: number];

/**
 * One periodic term of table 22.A: multiples of the fundamental arguments, then the
 * coefficients of the sine (Δψ) and of the cosine (Δε).
 */
interface Term {
  readonly multiples: Multiples;
  readonly sine: Coefficient;
  readonly cosine: Coefficient;
}

function term(multiples: Multiples, sine: Coefficient, cosine: Coefficient): Term {
  return { multiples, sine, cosine };
}

/** Meeus table 22.A. */
export const TERMS: readonly Term[] = [
  term([0, 0, 0, 0, 1], [-171_996, -174.2], [92_025, 8.9]),
  term([-2, 0, 0, 2, 2], [-13_187, -1.6], [5_736, -3.1]),
  term([0, 0, 0, 2, 2], [-2_274, -0.2], [977, -0.5]),
  term([0, 0, 0, 0, 2], [2_062, 0.2], [-895, 0.5]),
  term([0, 1, 0, 0, 0], [1_426, -3.4], [54, -0.1]),
  term([0, 0, 1, 0, 0], [712, 0.1], [-7, 0]),
  term([-2, 1, 0, 2, 2], [-517, 1.2], [224, -0.6]),
  term([0, 0, 0, 2, 1], [-386, -0.4], [200, 0]),
  term([0, 0, 1, 2, 2], [-301, 0], [129, -0.1]),
  term([-2, -1, 0, 2, 2], [217, -0.5], [-95, 0.3]),
  term([-2, 0, 1, 0, 0], [-158, 0], [0, 0]),
  term([-2, 0, 0, 2, 1], [129, 0.1], [-70, 0]),
  term([0, 0, -1, 2, 2], [123, 0], [-53, 0]),
  term([2, 0, 0, 0, 0], [63, 0], [0, 0]),
  term([0, 0, 1, 0, 1], [63, 0.1], [-33, 0]),
  term([2, 0, -1, 2, 2], [-59, 0], [26, 0]),
  term([0, 0, -1, 0, 1], [-58, -0.1], [32, 0]),
  term([0, 0, 1, 2, 1], [-51, 0], [27, 0]),
  term([-2, 0, 2, 0, 0], [48, 0], [0, 0]),
  term([0, 0, -2, 2, 1], [46, 0], [-24, 0]),
  term([2, 0, 0, 2, 2], [-38, 0], [16, 0]),
  term([0, 0, 2, 2, 2], [-31, 0], [13, 0]),
  term([0, 0, 2, 0, 0], [29, 0], [0, 0]),
  term([-2, 0, 1, 2, 2], [29, 0], [-12, 0]),
  term([0, 0, 0, 2, 0], [26, 0], [0, 0]),
  term([-2, 0, 0, 2, 0], [-22, 0], [0, 0]),
  term([0, 0, -1, 2, 1], [21, 0], [-10, 0]),
  term([0, 2, 0, 0, 0], [17, -0.1], [0, 0]),
  term([2, 0, -1, 0, 1], [16, 0], [-8, 0]),
  term([-2, 2, 0, 2, 2], [-16, 0.1], [7, 0]),
  term([0, 1, 0, 0, 1], [-15, 0], [9, 0]),
  term([-2, 0, 1, 0, 1], [-13, 0], [7, 0]),
  term([0, -1, 0, 0, 1], [-12, 0], [6, 0]),
  term([0, 0, 2, -2, 0], [11, 0], [0, 0]),
  term([2, 0, -1, 2, 1], [-10, 0], [5, 0]),
  term([2, 0, 1, 2, 2], [-8, 0], [3, 0]),
  term([0, 1, 0, 2, 2], [7, 0], [-3, 0]),
  term([-2, 1, 1, 0, 0], [-7, 0], [0, 0]),
  term([0, -1, 0, 2, 2], [-7, 0], [3, 0]),
  term([2, 0, 0, 2, 1], [-7, 0], [3, 0]),
  term([2, 0, 1, 0, 0], [6, 0], [0, 0]),
  term([-2, 0, 2, 2, 2], [6, 0], [-3, 0]),
  term([-2, 0, 1, 2, 1], [6, 0], [-3, 0]),
  term([2, 0, -2, 0, 1], [-6, 0], [3, 0]),
  term([2, 0, 0, 0, 1], [-6, 0], [3, 0]),
  term([0, -1, 1, 0, 0], [5, 0], [0, 0]),
  term([-2, -1, 0, 2, 1], [-5, 0], [3, 0]),
  term([-2, 0, 0, 0, 1], [-5, 0], [3, 0]),
  term([0, 0, 2, 2, 1], [-5, 0], [3, 0]),
  term([-2, 0, 2, 0, 1], [4, 0], [0, 0]),
  term([-2, 1, 0, 2, 1], [4, 0], [0, 0]),
  term([0, 0, 1, -2, 0], [4, 0], [0, 0]),
  term([-1, 0, 1, 0, 0], [-4, 0], [0, 0]),
  term([-2, 1, 0, 0, 0], [-4, 0], [0, 0]),
  term([1, 0, 0, 0, 0], [-4, 0], [0, 0]),
  term([0, 0, 1, 2, 0], [3, 0], [0, 0]),
  term([0, 0, -2, 2, 2], [-3, 0], [0, 0]),
  term([-1, -1, 1, 0, 0], [-3, 0], [0, 0]),
  term([0, 1, 1, 0, 0], [-3, 0], [0, 0]),
  term([0, -1, 1, 2, 2], [-3, 0], [0, 0]),
  term([2, -1, -1, 2, 2], [-3, 0], [0, 0]),
  term([0, 0, 3, 2, 2], [-3, 0], [0, 0]),
  term([2, -1, 0, 2, 2], [-3, 0], [0, 0]),
];

/** The terms from the smallest up: the order in which they are summed. */
const TERMS_SMALLEST_FIRST: readonly Term[] = [...TERMS].reverse();

/** `c0 + c1·t + c2·t² + t³/inverseC3`, the form in which Meeus gives the arguments. */
function cubic(t: number, c0: number, c1: number, c2: number, inverseC3: number): number {
  return c0 + (c1 + (c2 + t / inverseC3) * t) * t;
}

/**
 * The fundamental arguments of Meeus ch. 22 in degrees, in the order of {@link Multiples}:
 * mean elongation of the Moon D, mean anomaly of the Sun M and of the Moon M′, the Moon's
 * argument of latitude F and the longitude of the ascending node of its orbit Ω.
 *
 * The cubic coefficient of M′ is T³/56250 as printed by Meeus (the IAU 1980 value of
 * 0.064″ per century cubed); the transcription named in the module documentation misprints
 * it as 1/5620.
 */
function fundamentalArgumentsDeg(t: number): FundamentalArguments {
  return [
    cubic(t, 297.850_36, 445_267.111_48, -0.001_914_2, 189_474),
    cubic(t, 357.527_72, 35_999.050_34, -0.000_160_3, -300_000),
    cubic(t, 134.962_98, 477_198.867_398, 0.008_697_2, 56_250),
    cubic(t, 93.271_91, 483_202.017_538, -0.003_682_5, 327_270),
    cubic(t, 125.044_52, -1_934.136_261, 0.002_070_8, 450_000),
  ];
}

/** The nutation at one instant. */
export interface Nutation {
  /** Nutation in longitude Δψ, degrees. */
  readonly dpsiDeg: number;
  /** Nutation in obliquity Δε, degrees. */
  readonly depsDeg: number;
  /** True obliquity of the ecliptic ε = ε₀ + Δε, degrees. */
  readonly trueObliquityDeg: number;
  /**
   * Equation of the equinoxes Δψ·cos ε in degrees: the right ascension of the mean equinox
   * counted from the true one, i.e. apparent minus mean sidereal time (Meeus ch. 12).
   */
  readonly equationOfEquinoxesDeg: number;
}

/** Nutation at `t` Julian centuries (TT) from J2000.0. */
export function nutationAt(t: number): Nutation {
  const [d, m, mPrime, f, omega] = fundamentalArgumentsDeg(t);
  let dpsi = 0;
  let deps = 0;
  // Summed from the smallest term up, to keep the rounding error of the sum minimal.
  for (const { multiples, sine, cosine } of TERMS_SMALLEST_FIRST) {
    const argument = toRadians(
      multiples[0] * d + multiples[1] * m + multiples[2] * mPrime + multiples[3] * f + multiples[4] * omega,
    );
    dpsi += (sine[0] + sine[1] * t) * Math.sin(argument);
    deps += (cosine[0] + cosine[1] * t) * Math.cos(argument);
  }
  const dpsiDeg = dpsi * COEFFICIENT_UNIT_DEG;
  const depsDeg = deps * COEFFICIENT_UNIT_DEG;
  const trueObliquityDeg = meanObliquityDeg(t) + depsDeg;
  return {
    dpsiDeg,
    depsDeg,
    trueObliquityDeg,
    equationOfEquinoxesDeg: dpsiDeg * Math.cos(toRadians(trueObliquityDeg)),
  };
}

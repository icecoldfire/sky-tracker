// Lunar position from the ELP-2000/82 based series of Meeus, *Astronomical Algorithms*,
// ch. 47: all 60 longitude/distance terms of table 47.A, all 60 latitude terms of table 47.B
// and the additive A1/A2/A3 terms. Meeus quotes about 10″ in longitude and 4″ in latitude.

import { norm360, toRadians } from './angles';
import { apparentOfDate, eclipticToEquatorial } from './coords';
import type { OfDate } from './coords';
import { nutationAt } from './nutation';
import { centuriesSinceJ2000 } from './time';

/** Geocentric position of the Moon. */
export interface MoonPosition {
  /** Apparent geocentric equatorial coordinates, referred to the true equinox of date. */
  readonly equatorial: OfDate;
  /** Apparent ecliptic longitude, degrees. */
  readonly lonDeg: number;
  /** Ecliptic latitude, degrees. */
  readonly latDeg: number;
  /** Distance between the centres of Earth and Moon, km. */
  readonly distanceKm: number;
}

/** Unit of the Σl and Σb coefficients: 10⁻⁶ degree. */
const ANGLE_UNIT_DEG = 1e-6;
/** Unit of the Σr coefficients: 10⁻³ km. */
const DISTANCE_UNIT_KM = 1e-3;
/** Constant term of the distance series, km (Meeus ch. 47). */
const MEAN_DISTANCE_KM = 385_000.56;

/** (D, M, M′, F, Σl coefficient [1e-6 deg], Σr coefficient [1e-3 km]). */
type LonDistTerm = readonly [d: number, m: number, mPrime: number, f: number, sigmaL: number, sigmaR: number];
/** (D, M, M′, F, Σb coefficient [1e-6 deg]). */
type LatTerm = readonly [d: number, m: number, mPrime: number, f: number, sigmaB: number];

/** Meeus table 47.A. */
const LON_DIST_TERMS: readonly LonDistTerm[] = [
  [0, 0, 1, 0, 6_288_774, -20_905_355],
  [2, 0, -1, 0, 1_274_027, -3_699_111],
  [2, 0, 0, 0, 658_314, -2_955_968],
  [0, 0, 2, 0, 213_618, -569_925],
  [0, 1, 0, 0, -185_116, 48_888],
  [0, 0, 0, 2, -114_332, -3_149],
  [2, 0, -2, 0, 58_793, 246_158],
  [2, -1, -1, 0, 57_066, -152_138],
  [2, 0, 1, 0, 53_322, -170_733],
  [2, -1, 0, 0, 45_758, -204_586],
  [0, 1, -1, 0, -40_923, -129_620],
  [1, 0, 0, 0, -34_720, 108_743],
  [0, 1, 1, 0, -30_383, 104_755],
  [2, 0, 0, -2, 15_327, 10_321],
  [0, 0, 1, 2, -12_528, 0],
  [0, 0, 1, -2, 10_980, 79_661],
  [4, 0, -1, 0, 10_675, -34_782],
  [0, 0, 3, 0, 10_034, -23_210],
  [4, 0, -2, 0, 8_548, -21_636],
  [2, 1, -1, 0, -7_888, 24_208],
  [2, 1, 0, 0, -6_766, 30_824],
  [1, 0, -1, 0, -5_163, -8_379],
  [1, 1, 0, 0, 4_987, -16_675],
  [2, -1, 1, 0, 4_036, -12_831],
  [2, 0, 2, 0, 3_994, -10_445],
  [4, 0, 0, 0, 3_861, -11_650],
  [2, 0, -3, 0, 3_665, 14_403],
  [0, 1, -2, 0, -2_689, -7_003],
  [2, 0, -1, 2, -2_602, 0],
  [2, -1, -2, 0, 2_390, 10_056],
  [1, 0, 1, 0, -2_348, 6_322],
  [2, -2, 0, 0, 2_236, -9_884],
  [0, 1, 2, 0, -2_120, 5_751],
  [0, 2, 0, 0, -2_069, 0],
  [2, -2, -1, 0, 2_048, -4_950],
  [2, 0, 1, -2, -1_773, 4_130],
  [2, 0, 0, 2, -1_595, 0],
  [4, -1, -1, 0, 1_215, -3_958],
  [0, 0, 2, 2, -1_110, 0],
  [3, 0, -1, 0, -892, 3_258],
  [2, 1, 1, 0, -810, 2_616],
  [4, -1, -2, 0, 759, -1_897],
  [0, 2, -1, 0, -713, -2_117],
  [2, 2, -1, 0, -700, 2_354],
  [2, 1, -2, 0, 691, 0],
  [2, -1, 0, -2, 596, 0],
  [4, 0, 1, 0, 549, -1_423],
  [0, 0, 4, 0, 537, -1_117],
  [4, -1, 0, 0, 520, -1_571],
  [1, 0, -2, 0, -487, -1_739],
  [2, 1, 0, -2, -399, 0],
  [0, 0, 2, -2, -381, -4_421],
  [1, 1, 1, 0, 351, 0],
  [3, 0, -2, 0, -340, 0],
  [4, 0, -3, 0, 330, 0],
  [2, -1, 2, 0, 327, 0],
  [0, 2, 1, 0, -323, 1_165],
  [1, 1, -1, 0, 299, 0],
  [2, 0, 3, 0, 294, 0],
  [2, 0, -1, -2, 0, 8_752],
];

/** Meeus table 47.B. */
const LAT_TERMS: readonly LatTerm[] = [
  [0, 0, 0, 1, 5_128_122],
  [0, 0, 1, 1, 280_602],
  [0, 0, 1, -1, 277_693],
  [2, 0, 0, -1, 173_237],
  [2, 0, -1, 1, 55_413],
  [2, 0, -1, -1, 46_271],
  [2, 0, 0, 1, 32_573],
  [0, 0, 2, 1, 17_198],
  [2, 0, 1, -1, 9_266],
  [0, 0, 2, -1, 8_822],
  [2, -1, 0, -1, 8_216],
  [2, 0, -2, -1, 4_324],
  [2, 0, 1, 1, 4_200],
  [2, 1, 0, -1, -3_359],
  [2, -1, -1, 1, 2_463],
  [2, -1, 0, 1, 2_211],
  [2, -1, -1, -1, 2_065],
  [0, 1, -1, -1, -1_870],
  [4, 0, -1, -1, 1_828],
  [0, 1, 0, 1, -1_794],
  [0, 0, 0, 3, -1_749],
  [0, 1, -1, 1, -1_565],
  [1, 0, 0, 1, -1_491],
  [0, 1, 1, 1, -1_475],
  [0, 1, 1, -1, -1_410],
  [0, 1, 0, -1, -1_344],
  [1, 0, 0, -1, -1_335],
  [0, 0, 3, 1, 1_107],
  [4, 0, 0, -1, 1_021],
  [4, 0, -1, 1, 833],
  [0, 0, 1, -3, 777],
  [4, 0, -2, 1, 671],
  [2, 0, 0, -3, 607],
  [2, 0, 2, -1, 596],
  [2, -1, 1, -1, 491],
  [2, 0, -2, 1, -451],
  [0, 0, 3, -1, 439],
  [2, 0, 2, 1, 422],
  [2, 0, -3, -1, 421],
  [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351],
  [4, 0, 0, 1, 331],
  [2, -1, 1, 1, 315],
  [2, -2, 0, -1, 302],
  [0, 0, 1, 3, -283],
  [2, 1, 1, -1, -229],
  [1, 1, 0, -1, 223],
  [1, 1, 0, 1, 223],
  [0, 1, -2, -1, -220],
  [2, 1, -1, -1, -220],
  [1, 0, 1, 1, -185],
  [2, -1, -2, -1, 181],
  [0, 1, 2, 1, -177],
  [4, 0, -2, -1, 176],
  [4, -1, -1, -1, 166],
  [1, 0, 1, -1, -164],
  [4, 0, 1, -1, 132],
  [1, 0, -1, -1, -119],
  [4, -1, 0, -1, 115],
  [2, -2, 0, 1, 107],
];

/** Sine of an angle given in degrees. */
function sinDeg(deg: number): number {
  return Math.sin(toRadians(deg));
}

/** Geocentric position of the Moon at `jde` (TT). */
export function moonPosition(jde: number): MoonPosition {
  const t = centuriesSinceJ2000(jde);
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;

  // Mean longitude, mean elongation, Sun's and Moon's mean anomaly, argument of latitude.
  const meanLon = 218.316_447_7 + 481_267.881_234_21 * t - 0.001_578_6 * t2 + t3 / 538_841 - t4 / 65_194_000;
  const elongation = 297.850_192_1 + 445_267.111_403_4 * t - 0.001_881_9 * t2 + t3 / 545_868 - t4 / 113_065_000;
  const sunAnomaly = 357.529_109_2 + 35_999.050_290_9 * t - 0.000_153_6 * t2 + t3 / 24_490_000;
  const moonAnomaly = 134.963_396_4 + 477_198.867_505_5 * t + 0.008_741_4 * t2 + t3 / 69_699 - t4 / 14_712_000;
  const latitudeArg = 93.272_095 + 483_202.017_523_3 * t - 0.003_653_9 * t2 - t3 / 3_526_000 + t4 / 863_310_000;
  const a1 = 119.75 + 131.849 * t;
  const a2 = 53.09 + 479_264.29 * t;
  const a3 = 313.45 + 481_266.484 * t;
  // Meeus' factor E for the decreasing eccentricity of the Earth's orbit: terms with M are
  // multiplied by E, terms with 2M by E².
  const earthFactor = 1 - 0.002_516 * t - 0.000_007_4 * t2;
  const termScale = (sunAnomalyMultiple: number): number => {
    switch (Math.abs(sunAnomalyMultiple)) {
      case 1:
        return earthFactor;
      case 2:
        return earthFactor * earthFactor;
      default:
        return 1;
    }
  };
  const argument = (cd: number, cm: number, cmp: number, cf: number): number =>
    toRadians(cd * elongation + cm * sunAnomaly + cmp * moonAnomaly + cf * latitudeArg);

  let sumL = 0;
  let sumR = 0;
  for (const [cd, cm, cmp, cf, coefL, coefR] of LON_DIST_TERMS) {
    const arg = argument(cd, cm, cmp, cf);
    const scale = termScale(cm);
    sumL += coefL * scale * Math.sin(arg);
    sumR += coefR * scale * Math.cos(arg);
  }
  let sumB = 0;
  for (const [cd, cm, cmp, cf, coefB] of LAT_TERMS) {
    sumB += coefB * termScale(cm) * Math.sin(argument(cd, cm, cmp, cf));
  }

  // Additive terms: Venus (A1), Jupiter (A2) and the flattening of the Earth (L').
  sumL += 3958 * sinDeg(a1) + 1962 * sinDeg(meanLon - latitudeArg) + 318 * sinDeg(a2);
  sumB +=
    -2235 * sinDeg(meanLon) +
    382 * sinDeg(a3) +
    175 * sinDeg(a1 - latitudeArg) +
    175 * sinDeg(a1 + latitudeArg) +
    127 * sinDeg(meanLon - moonAnomaly) -
    115 * sinDeg(meanLon + moonAnomaly);

  const nutation = nutationAt(t);
  const lonDeg = norm360(meanLon + sumL * ANGLE_UNIT_DEG + nutation.dpsiDeg);
  const latDeg = sumB * ANGLE_UNIT_DEG;
  const distanceKm = MEAN_DISTANCE_KM + sumR * DISTANCE_UNIT_KM;
  return {
    equatorial: apparentOfDate(eclipticToEquatorial({ lonDeg, latDeg }, nutation.trueObliquityDeg), nutation),
    lonDeg,
    latDeg,
    distanceKm,
  };
}

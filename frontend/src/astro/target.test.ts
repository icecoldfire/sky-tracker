import { describe, expect, it } from 'vitest';
import { geocentric } from './body';
import type { Body } from './body';
import { angularSeparationDeg } from './coords';
import {
  bodyEquatorial,
  bodyTarget,
  createSampler,
  fixedJ2000,
  fixedTarget,
  rememberingSampler,
  sampleTarget,
  targetEquatorial,
} from './target';
import type { Observer } from './target';

/** A body, its (RA, Dec) at each epoch of a set, and the tolerance it must meet, degrees. */
interface Reference {
  readonly body: Body;
  readonly positions: readonly (readonly [raDeg: number, decDeg: number])[];
  readonly toleranceDeg: number;
}

/**
 * Julian dates (UT) of the reference epochs: 1990-01-01 00:00, 2000-01-01 12:00,
 * 2020-01-01 18:00, 2026-12-24 00:00 and 2040-01-01 00:00.
 */
const EPOCHS = [2_447_892.5, 2_451_545.0, 2_458_850.25, 2_461_398.5, 2_466_154.5];

/**
 * Geocentric apparent RA/Dec (true equator and equinox of date, degrees) from JPL Horizons
 * (observer table, centre 500@399, quantity 2), retrieved 2026-12-24, at {@link EPOCHS}.
 * `toleranceDeg` is the tolerance that the body must meet at every epoch.
 */
const HORIZONS: readonly Reference[] = [
  {
    body: 'sun',
    positions: [
      [281.20901, -23.042252],
      [281.278375, -23.03243],
      [281.7171, -22.999236],
      [272.365365, -23.419614],
      [281.048879, -23.045996],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'moon',
    positions: [
      [328.482057, -11.839738],
      [222.452201, -10.900654],
      [357.510321, -6.685594],
      [91.453768, 27.376089],
      [118.893259, 24.439042],
    ],
    toleranceDeg: 0.002,
  },
  {
    body: 'mercury',
    positions: [
      [297.686342, -20.521987],
      [272.074637, -24.418902],
      [276.124566, -24.655309],
      [266.951856, -24.482148],
      [278.520231, -24.76365],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'venus',
    positions: [
      [308.202064, -16.981446],
      [239.892759, -18.448919],
      [318.358186, -17.987777],
      [224.255413, -13.450496],
      [242.106511, -19.065079],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'mars',
    positions: [
      [247.981636, -21.927414],
      [330.516799, -13.182481],
      [236.74668, -19.563092],
      [161.385687, 11.12117],
      [103.960798, 26.58842],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'jupiter',
    positions: [
      [95.67734, 23.221406],
      [23.867837, 8.594262],
      [277.446891, -23.172092],
      [149.361866, 13.41347],
      [181.845142, 0.597186],
    ],
    toleranceDeg: 0.0002,
  },
  {
    body: 'saturn',
    positions: [
      [286.887711, -22.238504],
      [38.765386, 12.614764],
      [293.208321, -21.671347],
      [8.408427, 0.918769],
      [191.64128, -2.430536],
    ],
    toleranceDeg: 0.0002,
  },
  {
    body: 'uranus',
    positions: [
      [276.282042, -23.586949],
      [317.474811, -17.02033],
      [30.66023, 11.940125],
      [60.527207, 20.531956],
      [124.661433, 20.232521],
    ],
    toleranceDeg: 0.0007,
  },
  {
    body: 'neptune',
    positions: [
      [282.982576, -22.054839],
      [305.432832, -19.213241],
      [347.773932, -6.358876],
      [2.062407, -0.613398],
      [29.3368, 10.110129],
    ],
    toleranceDeg: 0.0007,
  },
];

/**
 * Julian dates (UT) of a second set of epochs spanning the supported years: 1800-01-03,
 * 1850-07-01, 1900-01-01, 1950-06-15 and 2049-12-01, all at 00:00. (Horizons has no
 * ephemeris of Neptune before 1800-01-01 23:59 UT, hence the 3rd of January.)
 */
const WIDE_EPOCHS = [2_378_498.5, 2_396_939.5, 2_415_020.5, 2_433_447.5, 2_469_776.5];

/** As {@link HORIZONS}, at {@link WIDE_EPOCHS}; same Horizons settings, retrieved 2026-12-24. */
const HORIZONS_WIDE: readonly Reference[] = [
  {
    body: 'sun',
    positions: [
      [283.552671, -22.881876],
      [99.51206, 23.168351],
      [281.045918, -23.062918],
      [82.738006, 23.2803],
      [247.532324, -21.825598],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'moon',
    positions: [
      [12.6261, 3.422061],
      [350.814205, -7.106007],
      [272.611631, -22.321479],
      [74.174956, 27.438507],
      [326.679216, -7.804919],
    ],
    toleranceDeg: 0.002,
  },
  {
    body: 'mercury',
    positions: [
      [266.794193, -20.213623],
      [77.179232, 19.35576],
      [258.134606, -21.872975],
      [58.971262, 17.324245],
      [268.003862, -25.840239],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'venus',
    positions: [
      [234.197515, -16.044725],
      [132.236117, 19.625009],
      [309.207955, -20.318606],
      [43.62376, 14.46553],
      [240.283179, -20.012831],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'mars',
    positions: [
      [243.837777, -21.186169],
      [149.559028, 13.629586],
      [285.166268, -23.649532],
      [181.236805, -0.115806],
      [206.343924, -9.860134],
    ],
    toleranceDeg: 0.0001,
  },
  {
    body: 'jupiter',
    positions: [
      [83.780201, 23.045801],
      [168.360345, 6.32442],
      [239.177826, -19.600556],
      [339.314333, -9.806797],
      [126.602764, 19.559612],
    ],
    toleranceDeg: 0.0002,
  },
  {
    body: 'saturn',
    positions: [
      [131.281321, 18.760411],
      [19.471911, 5.609472],
      [267.530235, -22.424387],
      [165.475987, 8.422694],
      [296.190778, -21.423826],
    ],
    toleranceDeg: 0.0002,
  },
  {
    body: 'uranus',
    positions: [
      [177.669383, 1.851108],
      [27.918959, 10.898795],
      [248.518066, -21.918567],
      [94.857419, 23.639278],
      [171.53867, 4.480413],
    ],
    toleranceDeg: 0.0007,
  },
  {
    body: 'neptune',
    positions: [
      [224.715349, -15.162044],
      [338.945986, -9.691846],
      [84.841084, 22.06638],
      [194.082563, -4.256186],
      [52.403408, 17.115976],
    ],
    toleranceDeg: 0.0007,
  },
];

const SITE: Observer = { latDeg: 51.149, lonDeg: 4.468, elevationM: 15.0 };

describe('bodies', () => {
  it('match JPL Horizons', () => {
    for (const [epochs, references] of [
      [EPOCHS, HORIZONS],
      [WIDE_EPOCHS, HORIZONS_WIDE],
    ] as const) {
      expect(references.map((reference) => reference.body)).toEqual([
        'sun',
        'moon',
        'mercury',
        'venus',
        'mars',
        'jupiter',
        'saturn',
        'uranus',
        'neptune',
      ]);
      for (const { body, positions, toleranceDeg } of references) {
        expect(positions).toHaveLength(epochs.length);
        let worst = 0;
        positions.forEach(([raDeg, decDeg], index) => {
          const jd = epochs[index];
          expect(jd).toBeDefined();
          if (jd === undefined) return;
          // Geocentric apparent position of date, as Horizons gives it for the geocentre.
          const error = angularSeparationDeg(geocentric(body, jd).ofDate.position, { raDeg, decDeg });
          worst = Math.max(worst, error);
        });
        expect(worst, `${body}: ${worst}° > ${toleranceDeg}°`).toBeLessThan(toleranceDeg);
      }
    }
  });

  it('topocentric Moon matches JPL Horizons', () => {
    // JPL Horizons, Moon seen from 4.468°E, 51.149°N, 15 m (airless apparent):
    // (JD UT, RA, Dec, azimuth from north, elevation). The diurnal parallax is up to 0.9°
    // here, so this exercises the topocentric correction. Tolerance 0.02°.
    const reference = [
      [2_458_850.25, 357.333_79, -7.450_04, 200.576_348, 29.380_9],
      [2_461_398.5, 91.382_78, 26.958_9, 192.130_574, 65.436_228],
      [2_461_399.25, 104.938_29, 25.273_02, 68.357_849, 15.157_335],
    ] as const;
    for (const [jd, raDeg, decDeg, azDeg, altDeg] of reference) {
      const got = sampleTarget(bodyTarget('moon'), jd, SITE);
      const error = angularSeparationDeg({ raDeg: got.raDeg, decDeg: got.decDeg }, { raDeg, decDeg });
      expect(error).toBeLessThan(0.02);
      expect(Math.abs(got.altDeg - altDeg)).toBeLessThan(0.02);
      expect(Math.abs(got.azDeg - azDeg)).toBeLessThan(0.03);
    }
  });
});

describe('targets', () => {
  const jd = 2_461_398.5;

  it('a fixed target keeps its place of date whatever the instant and the observer', () => {
    const target = fixedJ2000({ raDeg: 350.858, decDeg: 58.811 }, jd);
    expect(target.kind).toBe('fixed');
    const here = targetEquatorial(target, jd, SITE);
    const later = targetEquatorial(target, jd + 3, { latDeg: -30, lonDeg: 100, elevationM: 0 });
    expect(later).toBe(here);
    // Reduced to the apparent place: true equinox of date, some 0.2° from the J2000 position in 2026.
    expect(here.equinox.kind).toBe('trueOfDate');
    const moved = angularSeparationDeg(here.position, { raDeg: 350.858, decDeg: 58.811 });
    expect(moved).toBeGreaterThan(0.1);
    expect(moved).toBeLessThan(0.3);
  });

  it('a body target is topocentric and keeps the equinox of its geocentric place', () => {
    const moon = bodyTarget('moon');
    const topocentric = targetEquatorial(moon, jd, SITE);
    expect(topocentric).toEqual(bodyEquatorial('moon', jd, SITE));
    const place = geocentric('moon', jd);
    expect(topocentric.equinox).toEqual(place.ofDate.equinox);
    const parallax = angularSeparationDeg(topocentric.position, place.ofDate.position);
    expect(parallax).toBeGreaterThan(0.1);
    expect(parallax).toBeLessThan(1.0);
  });

  it('a sampler agrees with the direct computation', () => {
    // Exactly for the directly computed targets, to 0.01″ for the interpolated ones.
    const fixed = fixedTarget({ position: { raDeg: 83.6, decDeg: 22.0 }, equinox: { kind: 'meanOfDate' } });
    for (const target of [fixed, bodyTarget('moon')]) {
      expect(createSampler(target, SITE)(jd + 0.3)).toEqual(sampleTarget(target, jd + 0.3, SITE));
    }
    for (const body of ['sun', 'mercury', 'neptune'] as const) {
      const target = bodyTarget(body);
      const sampled = createSampler(target, SITE)(jd + 0.3);
      const direct = sampleTarget(target, jd + 0.3, SITE);
      expect(Math.abs(sampled.altDeg - direct.altDeg)).toBeLessThan(0.01 / 3600);
      expect(Math.abs(sampled.hourAngleDeg - direct.hourAngleDeg)).toBeLessThan(0.01 / 3600);
      expect(sampled).not.toEqual(direct);
    }
  });

  it('a remembering sampler gives the same samples and computes each instant once', () => {
    const sample = createSampler(bodyTarget('moon'), SITE);
    const computed: number[] = [];
    const remembering = rememberingSampler((at) => {
      computed.push(at);
      return sample(at);
    });
    const instants = [jd, jd + 0.1, jd, jd + 0.2, jd + 0.1];
    expect(instants.map(remembering)).toEqual(instants.map(sample));
    expect(computed).toEqual([jd, jd + 0.1, jd + 0.2]);
  });
});

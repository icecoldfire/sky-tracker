import { describe, expect, it } from 'vitest';
import { nutationAt } from './nutation';
import { assertClose } from './testUtil';
import {
  J2000,
  SECONDS_PER_DAY,
  SIDEREAL_DAY_DAYS,
  SIDEREAL_DAY_MS,
  SIDEREAL_DEG_PER_HOUR,
  UNIX_EPOCH_JD,
  centuriesSinceJ2000,
  decimalYear,
  deltaTSeconds,
  gmstDeg,
  jdFromUnixSeconds,
  jdeFromJd,
  julianDay,
  localSiderealDeg,
  unixSecondsFromJd,
} from './time';

/** Degrees of sidereal time per second of time, inverted: seconds of time per degree. */
const SECONDS_OF_TIME_PER_DEG = 240;

describe('julianDay', () => {
  it('matches known values', () => {
    // Meeus ex. 7.a: 1957 Oct 4.81 -> 2436116.31
    expect(Math.abs(julianDay(1957, 10, 4.81) - 2_436_116.31)).toBeLessThan(1e-6);
    expect(Math.abs(julianDay(2000, 1, 1.5) - J2000)).toBeLessThan(1e-9);
    expect(Math.abs(julianDay(1970, 1, 1.0) - UNIX_EPOCH_JD)).toBeLessThan(1e-9);
  });
});

describe('sidereal time', () => {
  it('Meeus 12.a: GMST at 0h UT', () => {
    // 1987-04-10 0h UT -> GMST 13h10m46.3668s. Tolerance 0.001 s of time.
    const jd = julianDay(1987, 4, 10.0);
    expect(Math.abs(jd - 2_446_895.5)).toBeLessThan(1e-9);
    const expectedDeg = (13.0 + 10.0 / 60.0 + 46.3668 / 3600.0) * 15.0;
    expect(Math.abs(gmstDeg(jd) - expectedDeg)).toBeLessThan((0.001 * 15.0) / 3600.0);
  });

  it('Meeus 12.b: GMST at any instant', () => {
    // 1987-04-10 19:21:00 UT -> GMST 8h34m57.0896s.
    const jd = julianDay(1987, 4, 10.0 + (19.0 + 21.0 / 60.0) / 24.0);
    const expectedDeg = (8.0 + 34.0 / 60.0 + 57.0896 / 3600.0) * 15.0;
    expect(Math.abs(gmstDeg(jd) - expectedDeg)).toBeLessThan((0.001 * 15.0) / 3600.0);
  });

  it('Meeus 12.a: apparent sidereal time', () => {
    // 1987-04-10 0h UT: mean 13h10m46.3668s, apparent 13h10m46.1351s, i.e. an equation of
    // the equinoxes of -0.2317 s (Meeus: delta-psi = -3.788", epsilon = 23°26'36.85").
    // Tolerance 0.0002 s of time: the published values carry four decimals.
    const jd = julianDay(1987, 4, 10.0);
    const secondsOfTime = (deg: number): number => deg * SECONDS_OF_TIME_PER_DEG;
    const equationDeg = nutationAt(centuriesSinceJ2000(jd)).equationOfEquinoxesDeg;
    expect(Math.abs(secondsOfTime(equationDeg) + 0.2317)).toBeLessThan(2e-4);
    const trueEquinox = { kind: 'trueOfDate', equationOfEquinoxesDeg: equationDeg } as const;
    const expectedDeg = (13.0 + 10.0 / 60.0 + 46.1351 / 3600.0) * 15.0;
    const greenwich = localSiderealDeg(jd, 0.0, trueEquinox);
    expect(Math.abs(secondsOfTime(greenwich - expectedDeg))).toBeLessThan(2e-4);
    // The two flavours of local sidereal time differ by exactly that equation.
    const mean = localSiderealDeg(jd, 4.468, { kind: 'meanOfDate' });
    const apparent = localSiderealDeg(jd, 4.468, trueEquinox);
    expect(Math.abs(apparent - mean - equationDeg)).toBeLessThan(1e-9);
    expect(Math.abs(mean - gmstDeg(jd) - 4.468)).toBeLessThan(1e-9);
  });
});

describe('deltaTSeconds', () => {
  it('matches tabulated values', () => {
    // Observed values at January 1.0, in seconds: up to 2000 from the table of Espenak &
    // Meeus (the polynomial fits reproduce them within 0.5 s), from 2005 on from the
    // USNO/IERS `deltat.data` (reproduced within 0.1 s, the knots being those very values).
    const cases: readonly (readonly [year: number, expected: number, tolerance: number])[] = [
      [1800.0, 13.7, 0.5],
      [1850.0, 7.1, 0.5],
      [1900.0, -2.8, 0.5],
      [1950.0, 29.1, 0.5],
      [1980.0, 50.5, 0.5],
      [2000.0, 63.8, 0.5],
      [2005.0, 64.69, 0.1],
      [2010.0, 66.07, 0.1],
      [2015.0, 67.64, 0.1],
      [2020.0, 69.36, 0.1],
      [2025.0, 69.14, 0.1],
      // USNO/IERS: 2026.0 = 69.11 s, 2023.0 = 69.20 s (between knots).
      [2026.0, 69.11, 0.1],
      [2023.0, 69.2, 0.1],
    ];
    for (const [year, expected, tolerance] of cases) {
      expect(Math.abs(deltaTSeconds(year) - expected), `${year}`).toBeLessThan(tolerance);
    }
  });

  it('joins its segments and extends beyond them', () => {
    // Neighbouring polynomial segments agree to better than 0.6 s at every boundary ...
    for (const boundary of [1800.0, 1860.0, 1900.0, 1920.0, 1941.0, 1961.0, 1986.0]) {
      const step = Math.abs(deltaTSeconds(boundary) - deltaTSeconds(boundary - 1e-9));
      expect(step, `jump at ${boundary}`).toBeLessThan(0.6);
    }
    // ... and the observed values take over from the last polynomial within 0.2 s.
    const step = Math.abs(deltaTSeconds(2005.0) - deltaTSeconds(2005.0 - 1e-9));
    expect(step).toBeLessThan(0.2);
    // Linear between the knots.
    assertClose(deltaTSeconds(2007.5), (64.69 + 66.07) / 2);
    // Clamped before 1700, held at the 2025 value afterwards.
    assertClose(deltaTSeconds(1500.0), deltaTSeconds(1700.0));
    for (const year of [2025.0, 2026.98, 2049.9, 2500.0]) {
      assertClose(deltaTSeconds(year), 69.14);
    }
    assertClose(decimalYear(J2000), 2000.0 + 0.5 / 365.25);
    const jd = julianDay(2026, 12, 24.0);
    // A Julian date resolves 40 µs, hence the tolerance.
    expect(Math.abs((jdeFromJd(jd) - jd) * SECONDS_PER_DAY - 69.14)).toBeLessThan(1e-3);
  });
});

describe('the sidereal day', () => {
  it('lasts 23 h 56 min 4.09 s, in which the sky turns once', () => {
    // Meeus ch. 12: 23h56m04.09053s of mean solar time.
    const milliseconds = (23 * 3600 + 56 * 60 + 4.090_53) * 1000;
    expect(Math.abs(SIDEREAL_DAY_MS - milliseconds)).toBeLessThan(0.02);
    assertClose(SIDEREAL_DAY_DAYS * 86_400_000, SIDEREAL_DAY_MS);
    assertClose((SIDEREAL_DEG_PER_HOUR * SIDEREAL_DAY_MS) / 3_600_000, 360);
  });
});

describe('Unix time', () => {
  it('round-trips through the Julian date', () => {
    const jd = jdFromUnixSeconds(1_800_000_000.0);
    expect(Math.abs(unixSecondsFromJd(jd) - 1_800_000_000.0)).toBeLessThan(1e-3);
  });
});

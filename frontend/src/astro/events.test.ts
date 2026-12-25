import { describe, expect, it } from 'vitest';
import { meanOfDate } from './coords';
import {
  NoCulminationFoundError,
  SCAN_STEP_DAYS,
  events,
  fixedGeometry,
  lowerCulminationAltitudeDeg,
  passes,
  scan,
  scannedEvents,
  scannedPasses,
  transitAltitudeDeg,
  visibilityOf,
} from './events';
import { MOVING_SEARCH_DAYS } from './limits';
import { EXTENDED_SEARCH_DAYS } from './limits';
import { pairwise } from './numeric';
import { bodyTarget, fixedJ2000, fixedTarget, sampleTarget } from './target';
import type { Observer, Sample, SampleAt, Target } from './target';
import { assertSame, julianDay } from './testUtil';
import { SIDEREAL_DAY_DAYS } from './time';

const SITE: Observer = { latDeg: 51.149, lonDeg: 4.468, elevationM: 15.0 };
const SECOND = 1.0 / 86_400.0;
const MINUTE = 1.0 / 1440.0;
const HOUR = 1.0 / 24.0;

/** 2026-12-24 12:00 UT. */
function epoch(): number {
  return julianDay(2026, 12, 24.5);
}

function fixed(raDeg: number, decDeg: number): Target {
  return fixedTarget(meanOfDate({ raDeg, decDeg }));
}

/** Cas A, J2000 23h23m26s +58°48.7', precessed to `jd`. */
function casA(jd: number): Target {
  return fixedJ2000({ raDeg: 350.858, decDeg: 58.811 }, jd);
}

function observerAt(latDeg: number): Observer {
  return { latDeg, lonDeg: SITE.lonDeg, elevationM: 0.0 };
}

function sampler(target: Target): SampleAt {
  return (t) => sampleTarget(target, t, SITE);
}

/** The value of an event that must have been found. */
function found(jd: number | null): number {
  expect(jd).not.toBeNull();
  return jd ?? Number.NaN;
}

/** The only item of a list that must hold exactly one. */
function only<T>(items: readonly T[]): T {
  expect(items).toHaveLength(1);
  const [item] = items;
  if (item === undefined) throw new Error('expected exactly one item');
  return item;
}

describe('fixed sources', () => {
  it('rise, transit and set are consistent', () => {
    // Required tolerance 0.01° on altitudes; the analytic solution does far better (1e-6°).
    for (const [ra, dec, minAlt] of [
      [83.6, 22.0, 20.0],
      [187.7, 12.4, 20.0],
      [10.0, -10.0, 0.0],
      [299.9, 40.7, 35.0],
      [200.0, 55.0, 20.0],
    ] as const) {
      const target = fixed(ra, dec);
      const jd = epoch();
      const ev = events(target, SITE, minAlt, jd);
      expect(ev.visibility).toBe('rises_and_sets');

      const atTransit = sampleTarget(target, ev.nextTransit.jd, SITE);
      expect(Math.abs(atTransit.altDeg - (90.0 - Math.abs(SITE.latDeg - dec)))).toBeLessThan(1e-6);
      expect(Math.abs(atTransit.altDeg - ev.nextTransit.altDeg)).toBeLessThan(1e-6);
      expect(Math.abs(atTransit.hourAngleDeg)).toBeLessThan(1e-6);

      const rise = found(ev.nextRise);
      const set = found(ev.nextSet);
      for (const t of [rise, set, ev.nextTransit.jd]) {
        expect(t).toBeGreaterThanOrEqual(jd);
        expect(t).toBeLessThanOrEqual(jd + SIDEREAL_DAY_DAYS + SECOND);
      }
      for (const t of [rise, set]) {
        expect(Math.abs(sampleTarget(target, t, SITE).altDeg - minAlt)).toBeLessThan(1e-6);
      }
      // Rising: altitude increasing; setting: decreasing.
      expect(sampleTarget(target, rise + MINUTE, SITE).altDeg).toBeGreaterThan(minAlt);
      expect(sampleTarget(target, set + MINUTE, SITE).altDeg).toBeLessThan(minAlt);
    }
  });

  it('next transit is at or after the start', () => {
    const target = fixed(83.6, 22.0);
    const transit = events(target, SITE, 20.0, epoch()).nextTransit.jd;
    // Asking again exactly at the transit returns (within rounding) the same instant ...
    const again = events(target, SITE, 20.0, transit).nextTransit.jd;
    expect(Math.abs(again - transit) < SECOND || Math.abs(again - transit - SIDEREAL_DAY_DAYS) < SECOND).toBe(true);
    // ... and one second later the next one, a sidereal day on.
    const later = events(target, SITE, 20.0, transit + SECOND).nextTransit.jd;
    expect(Math.abs(later - transit - SIDEREAL_DAY_DAYS)).toBeLessThan(1e-3 * SECOND);
  });

  it('classification', () => {
    const jd = epoch();
    // Dec -70 never rises at this latitude (it would culminate 31° below the horizon).
    const never = fixed(100.0, -70.0);
    const neverEvents = events(never, SITE, 0.0, jd);
    expect(neverEvents.visibility).toBe('never');
    expect(neverEvents.nextRise).toBeNull();
    expect(neverEvents.nextSet).toBeNull();
    expect(passes(never, SITE, 0.0, jd, jd + 7.0)).toHaveLength(0);

    // Dec +85 with min_alt 20: lower culmination at 46.1° -> always up.
    const always = fixed(100.0, 85.0);
    const ev = events(always, SITE, 20.0, jd);
    expect(ev.visibility).toBe('always');
    expect(ev.nextRise).toBeNull();
    expect(ev.nextSet).toBeNull();
    expect(Math.abs(ev.nextTransit.altDeg - (90.0 - (85.0 - 51.149)))).toBeLessThan(1e-9);
    const pass = only(passes(always, SITE, 20.0, jd, jd + 1.0));
    assertSame(pass.start, jd);
    assertSame(pass.end, jd + 1.0);
    expect(pass.startsBeforeWindow).toBe(true);
    expect(pass.endsAfterWindow).toBe(true);
    const transit = only(pass.transits);
    assertSame(transit.jd, ev.nextTransit.jd);
    assertSame(transit.azDeg, 0.0);
    expect(Math.abs(pass.maxAltDeg - ev.nextTransit.altDeg)).toBeLessThan(1e-9);
  });

  it('geographic poles do not produce NaN', () => {
    const jd = epoch();
    for (const latDeg of [90.0, -90.0]) {
      const pole = observerAt(latDeg);
      for (const dec of [-60.0, -30.0, 0.0, 30.0, 60.0]) {
        for (const minAlt of [0.0, 30.0]) {
          const target = fixed(100.0, dec);
          const ev = events(target, pole, minAlt, jd);
          expect(Number.isFinite(ev.nextTransit.jd)).toBe(true);
          expect(Number.isFinite(ev.nextTransit.altDeg)).toBe(true);
          expect(ev.visibility).not.toBe('rises_and_sets');
          const expectedUp = dec * Math.sign(latDeg) >= minAlt;
          expect(ev.visibility === 'always').toBe(expectedUp);
          expect(passes(target, pole, minAlt, jd, jd + 1.0)).toHaveLength(expectedUp ? 1 : 0);
        }
      }
    }
  });

  it('Cas A is always and Sgr A* never above 20° at 51° north', () => {
    const jd = epoch();
    // Of date (2026) the declination of Cas A is ≈ +58.96°, which puts the lower
    // culmination at ≈ 20.1°: "always" above 20°, but only just — with the unprecessed
    // J2000 declination it would dip to 19.96°.
    const ev = events(casA(jd), SITE, 20.0, jd);
    expect(ev.visibility).toBe('always');
    expect(Math.abs(ev.nextTransit.altDeg - 82.19)).toBeLessThan(0.01);

    // Sgr A*, J2000 17h45m40s -29°00'28": peaks near 9.8°, never reaches 20°.
    const sgrA = fixedJ2000({ raDeg: 266.4168, decDeg: -29.0078 }, jd);
    const sgrEvents = events(sgrA, SITE, 20.0, jd);
    expect(sgrEvents.visibility).toBe('never');
    expect(Math.abs(sgrEvents.nextTransit.altDeg - 9.8)).toBeLessThan(0.1);
    expect(passes(sgrA, SITE, 20.0, jd, jd + 2.0)).toHaveLength(0);
    // ... but it does rise above the horizon.
    expect(events(sgrA, SITE, 0.0, jd).visibility).toBe('rises_and_sets');
  });

  it('a circumpolar pass lists every transit of a week', () => {
    // Cas A over 168 h at 51° north, min_alt 20: one pass spanning the window with seven
    // transits (7 solar days hold 7.02 sidereal days), one sidereal day apart, all due
    // north of the zenith at 82.2°.
    const jd = epoch();
    const target = casA(jd);
    const pass = only(passes(target, SITE, 20.0, jd, jd + 7.0));
    assertSame(pass.start, jd);
    assertSame(pass.end, jd + 7.0);
    expect(pass.startsBeforeWindow).toBe(true);
    expect(pass.endsAfterWindow).toBe(true);
    expect(pass.transits).toHaveLength(7);
    const [firstTransit] = pass.transits;
    assertSame(firstTransit?.jd ?? Number.NaN, events(target, SITE, 20.0, jd).nextTransit.jd);
    for (const [earlier, later] of pairwise(pass.transits)) {
      expect(Math.abs(later.jd - earlier.jd - SIDEREAL_DAY_DAYS)).toBeLessThan(1e-3 * SECOND);
    }
    for (const transit of pass.transits) {
      expect(transit.jd).toBeGreaterThanOrEqual(jd);
      expect(transit.jd).toBeLessThanOrEqual(jd + 7.0);
      expect(Math.abs(sampleTarget(target, transit.jd, SITE).hourAngleDeg)).toBeLessThan(1e-6);
      expect(Math.abs(transit.altDeg - 82.19)).toBeLessThan(0.01);
      assertSame(transit.azDeg, 0.0);
    }
    expect(Math.abs(pass.maxAltDeg - (firstTransit?.altDeg ?? Number.NaN))).toBeLessThan(1e-9);

    // The numerical path lists the same seven transits.
    const scanned = only(scannedPasses(sampler(target), 20.0, jd, jd + 7.0));
    expect(scanned.transits).toHaveLength(7);
    pass.transits.forEach((analytic, index) => {
      const numerical = scanned.transits[index];
      expect(Math.abs(analytic.jd - (numerical?.jd ?? Number.NaN))).toBeLessThan(SECOND);
      expect(Math.abs(analytic.altDeg - (numerical?.altDeg ?? Number.NaN))).toBeLessThan(1e-6);
      assertSame(numerical?.azDeg ?? Number.NaN, 0.0);
    });
  });

  it('a pass clipped before its culmination has no transits', () => {
    // A 12 h window that closes one hour before the culmination of a source that is up
    // for 11.3 h: the pass is cut short and lists no transit, in both code paths.
    const target = fixed(83.6, 22.0);
    const minAlt = 20.0;
    const transit = events(target, SITE, minAlt, epoch()).nextTransit.jd;
    const t0 = transit - HOUR - 0.5;
    const t1 = transit - HOUR;
    for (const list of [passes(target, SITE, minAlt, t0, t1), scannedPasses(sampler(target), minAlt, t0, t1)]) {
      const pass = only(list);
      expect(pass.transits).toHaveLength(0);
      expect(pass.startsBeforeWindow).toBe(false);
      expect(pass.endsAfterWindow).toBe(true);
      assertSame(pass.end, t1);
      expect(Math.abs(pass.maxAltDeg - sampleTarget(target, t1, SITE).altDeg)).toBeLessThan(1e-9);
    }
  });

  it('a pass straddling the window start and one clipped at its end', () => {
    const target = fixed(83.6, 22.0);
    const minAlt = 20.0;
    const transit = events(target, SITE, minAlt, epoch()).nextTransit.jd;
    const altitude = (t: number): number => sampleTarget(target, t, SITE).altDeg;

    // Window opens one hour after a transit and closes one hour before the next one.
    const t0 = transit + HOUR;
    const t1 = transit + SIDEREAL_DAY_DAYS - HOUR;
    const list = passes(target, SITE, minAlt, t0, t1);
    expect(list).toHaveLength(2);
    const [first, last] = list;
    if (first === undefined || last === undefined) throw new Error('expected two passes');

    assertSame(first.start, t0);
    expect(first.startsBeforeWindow).toBe(true);
    expect(first.endsAfterWindow).toBe(false);
    expect(first.end).toBeGreaterThan(t0);
    expect(Math.abs(altitude(first.end) - minAlt)).toBeLessThan(1e-6);
    // The culmination is outside the clipped pass: no transit, maximum at the window edge.
    expect(first.transits).toHaveLength(0);
    expect(Math.abs(first.maxAltDeg - altitude(t0))).toBeLessThan(1e-9);

    assertSame(last.end, t1);
    expect(last.startsBeforeWindow).toBe(false);
    expect(last.endsAfterWindow).toBe(true);
    expect(Math.abs(altitude(last.start) - minAlt)).toBeLessThan(1e-6);
    expect(last.transits).toHaveLength(0);
    expect(Math.abs(last.maxAltDeg - altitude(t1))).toBeLessThan(1e-9);

    // A window that opens exactly at a transit contains that transit.
    const atTransit = only(passes(target, SITE, minAlt, transit, transit + HOUR));
    expect(atTransit.startsBeforeWindow).toBe(true);
    expect(atTransit.endsAfterWindow).toBe(true);
    const culmination = only(atTransit.transits);
    expect(Math.abs(culmination.jd - transit)).toBeLessThan(1e-3 * SECOND);
    assertSame(culmination.azDeg, 180.0);
    expect(Math.abs(culmination.altDeg - (90.0 - (SITE.latDeg - 22.0)))).toBeLessThan(1e-9);
  });

  it('the diurnal circle is classified against the minimum altitude', () => {
    expect(visibilityOf(fixedGeometry(-70, SITE.latDeg, 0))).toBe('never');
    expect(visibilityOf(fixedGeometry(85, SITE.latDeg, 20))).toBe('always');
    const crossing = fixedGeometry(0, 0, 0);
    expect(visibilityOf(crossing)).toBe('rises_and_sets');
    // On the equator a source on the celestial equator is up for half a turn.
    expect(crossing).toEqual({ kind: 'crosses', halfArcDeg: 90 });
  });
});

describe('numerical scan', () => {
  it('matches the analytic passes', () => {
    // The numerical pass finder, fed with a fixed source, must reproduce the analytic
    // passes to within the bisection tolerance (1 s) — including clipped ones.
    const t0 = epoch();
    const t1 = epoch() + 3.3;
    for (const [ra, dec, minAlt] of [
      [83.6, 22.0, 20.0],
      [187.7, 12.4, 20.0],
      [10.0, -10.0, 0.0],
      [299.9, 40.7, 35.0],
      [350.9, 58.96, 20.0],
      [266.4, -29.0, 20.0],
    ] as const) {
      const target = fixed(ra, dec);
      const analytic = passes(target, SITE, minAlt, t0, t1);
      const scanned = scannedPasses(sampler(target), minAlt, t0, t1);
      expect(scanned, `dec ${dec}`).toHaveLength(analytic.length);
      // The last one never reaches the limit; each of the others passes and culminates.
      const isReached = transitAltitudeDeg(dec, SITE.latDeg) >= minAlt;
      expect(
        analytic.some((pass) => pass.transits.length > 0),
        `dec ${dec}`,
      ).toBe(isReached);
      analytic.forEach((a, index) => {
        const s = scanned[index];
        if (s === undefined) throw new Error('lengths were asserted equal');
        expect(Math.abs(a.start - s.start)).toBeLessThan(SECOND);
        expect(Math.abs(a.end - s.end)).toBeLessThan(SECOND);
        expect(s.startsBeforeWindow).toBe(a.startsBeforeWindow);
        expect(s.endsAfterWindow).toBe(a.endsAfterWindow);
        expect(Math.abs(a.maxAltDeg - s.maxAltDeg)).toBeLessThan(1e-4);
        expect(s.transits, `dec ${dec}`).toHaveLength(a.transits.length);
        a.transits.forEach((x, transitIndex) => {
          const y = s.transits[transitIndex];
          if (y === undefined) throw new Error('lengths were asserted equal');
          expect(Math.abs(x.jd - y.jd)).toBeLessThan(SECOND);
          expect(Math.abs(x.altDeg - y.altDeg)).toBeLessThan(1e-6);
          assertSame(x.azDeg, y.azDeg);
        });
      });
    }
  });

  it('finds a short pass between grid points', () => {
    // A source that tops out 0.002° above the limit is up for only ~3 minutes, less than
    // the 5-minute grid; the culmination sample must still reveal it.
    const dec = 10.0;
    const minAlt = transitAltitudeDeg(dec, SITE.latDeg) - 0.002;
    const target = fixed(120.0, dec);
    const short = only(scannedPasses(sampler(target), minAlt, epoch(), epoch() + 1.0));
    expect(short.end - short.start).toBeLessThan(SCAN_STEP_DAYS);
    expect(short.transits).toHaveLength(1);
    const analytic = only(passes(target, SITE, minAlt, epoch(), epoch() + 1.0));
    expect(Math.abs(analytic.start - short.start)).toBeLessThan(SECOND);
  });

  it('samples the grid with both ends, in time order and without duplicates', () => {
    const t0 = epoch();
    // 12.5 minutes: grid points at 0, 5 and 10 minutes, then the end of the window.
    const result = scan(sampler(fixed(83.6, 22.0)), 20.0, t0, t0 + 12.5 * MINUTE);
    expect(result.samples.map((timed) => Math.round((timed.jd - t0) / SECOND))).toEqual([0, 300, 600, 750]);
    // A window of no length is a single sample.
    expect(scan(sampler(fixed(83.6, 22.0)), 20.0, t0, t0).samples).toHaveLength(1);
    // A window that starts on a culmination has it both as a grid point and as a culmination;
    // it is kept once.
    const stuckThenMoving: SampleAt = (t) => ({
      raDeg: 0,
      decDeg: 0,
      altDeg: 30,
      azDeg: 180,
      hourAngleDeg: (t - t0) * 360,
    });
    const onCulmination = scan(stuckThenMoving, 0, t0, t0 + 10 * MINUTE);
    expect(onCulmination.culminations).toEqual([{ jd: t0, upper: true }]);
    expect(onCulmination.samples.map((timed) => Math.round((timed.jd - t0) / SECOND))).toEqual([0, 300, 600]);
  });
});

describe('moving bodies', () => {
  it('Sun events at 51° north on a winter day', () => {
    // 2026-12-24 from 00:00 UT. Solar noon at lon 4.468°E: 12:00 UT − 17.9 min (longitude)
    // − 0.4 min (equation of time on Dec 24) ≈ 11:42 UT; noon altitude
    // ≈ 90 − 51.149 − 23.41 = 15.44°. Geometric sunrise/sunset (h = 0, centre of the disc,
    // no refraction) from cos H0 = −tan φ tan δ: H0 = 57.5° = 3h50m → 07:52 / 15:32 UT.
    const jd = julianDay(2026, 12, 24.0);
    const sun = bodyTarget('sun');
    const ev = events(sun, SITE, 0.0, jd);
    expect(ev.visibility).toBe('rises_and_sets');
    const hours = (t: number): number => (t - jd) * 24.0;
    expect(Math.abs(hours(ev.nextTransit.jd) - 11.7)).toBeLessThan(0.02);
    expect(Math.abs(ev.nextTransit.altDeg - 15.44)).toBeLessThan(0.02);
    const rise = found(ev.nextRise);
    const set = found(ev.nextSet);
    expect(Math.abs(hours(rise) - 7.87)).toBeLessThan(0.03);
    expect(Math.abs(hours(set) - 15.53)).toBeLessThan(0.03);
    for (const t of [rise, set]) {
      expect(Math.abs(sampleTarget(sun, t, SITE).altDeg)).toBeLessThan(1e-3);
    }
    // The Sun never reaches 20° that day: no events, no passes.
    const high = events(sun, SITE, 20.0, jd);
    expect(high.visibility).toBe('never');
    expect(high.nextRise).toBeNull();
    expect(high.nextSet).toBeNull();
    expect(passes(sun, SITE, 20.0, jd, jd + 1.0)).toHaveLength(0);
  });

  it('Sun in polar day and polar night', () => {
    const sun = bodyTarget('sun');
    const arctic = observerAt(80.0);

    // Midsummer at 80°N: the Sun circles between 13.4° and 33.4°.
    const june = julianDay(2026, 6, 21.0);
    const summer = events(sun, arctic, 0.0, june);
    expect(summer.visibility).toBe('always');
    expect(summer.nextRise).toBeNull();
    expect(summer.nextSet).toBeNull();
    expect(Math.abs(summer.nextTransit.altDeg - 33.44)).toBeLessThan(0.02);
    const day = only(passes(sun, arctic, 0.0, june, june + 3.0));
    expect(day.startsBeforeWindow).toBe(true);
    expect(day.endsAfterWindow).toBe(true);
    assertSame(day.start, june);
    assertSame(day.end, june + 3.0);
    // One solar noon per day, culminating in the south.
    expect(day.transits).toHaveLength(3);
    for (const [earlier, later] of pairwise(day.transits)) {
      expect(Math.abs(later.jd - earlier.jd - 1.0)).toBeLessThan(MINUTE);
    }
    for (const transit of day.transits) assertSame(transit.azDeg, 180.0);

    // Midwinter: the Sun stays below the horizon, but it still culminates.
    const december = julianDay(2026, 12, 21.0);
    const winter = events(sun, arctic, 0.0, december);
    expect(winter.visibility).toBe('never');
    expect(winter.nextRise).toBeNull();
    expect(winter.nextSet).toBeNull();
    expect(Math.abs(winter.nextTransit.altDeg + 13.44)).toBeLessThan(0.02);
    expect(winter.nextTransit.jd).toBeGreaterThan(december);
    expect(winter.nextTransit.jd).toBeLessThan(december + 1.0);
    expect(passes(sun, arctic, 0.0, december, december + 3.0)).toHaveLength(0);
  });

  it('a sunset beyond the search horizon is null', () => {
    // At 80°N the midnight Sun begins in mid April. At 2026-04-15 00:00 UT the last sunset is
    // past and the last sunrise 39 minutes away: the Sun "rises and sets" (it rises within two
    // days), but the next sunset is four months ahead, beyond the 30-day search.
    const sun = bodyTarget('sun');
    const arctic = observerAt(80.0);
    const jd = julianDay(2026, 4, 15.0);
    const ev = events(sun, arctic, 0.0, jd);
    expect(ev.visibility).toBe('rises_and_sets');
    expect(ev.nextSet).toBeNull();
    const rise = found(ev.nextRise);
    expect(rise).toBeGreaterThan(jd);
    expect(rise).toBeLessThan(jd + MOVING_SEARCH_DAYS);
    // Indeed: once risen, the Sun is still up 30 days later and never dipped in between.
    const after = only(passes(sun, arctic, 0.0, rise + MINUTE, jd + EXTENDED_SEARCH_DAYS));
    expect(after.startsBeforeWindow).toBe(true);
    expect(after.endsAfterWindow).toBe(true);
  });

  it.each([
    // The Moon sets within hours and then stays down for eleven days.
    { crossing: 'rise', jd: julianDay(2026, 12, 31.25), rising: true },
    // The Moon rises within hours and then stays up for eight days.
    { crossing: 'set', jd: julianDay(2027, 1, 15.25), rising: false },
  ])('a Moon$crossing more than two days ahead is found', ({ jd, rising }) => {
    // At 75°N the Moon is circumpolar while its declination exceeds +15° and stays down while it
    // is below −15°, for days on end.
    const moon = bodyTarget('moon');
    const arctic = observerAt(75.0);
    const up = (t: number): boolean => sampleTarget(moon, t, arctic).altDeg >= 0.0;
    const ev = events(moon, arctic, 0.0, jd);
    expect(ev.visibility).toBe('rises_and_sets');
    const t = found(rising ? ev.nextRise : ev.nextSet);
    expect(t - jd).toBeGreaterThan(MOVING_SEARCH_DAYS);
    expect(t - jd).toBeLessThanOrEqual(EXTENDED_SEARCH_DAYS);
    expect(Math.abs(sampleTarget(moon, t, arctic).altDeg)).toBeLessThan(0.005);
    expect(up(t + MINUTE)).toBe(rising);
    expect(up(t - MINUTE)).toBe(!rising);
    // Brute force, every ten minutes: no earlier crossing in that direction.
    let previous = up(jd);
    let earlierCrossings = 0;
    for (let sample = jd + 10 * MINUTE; sample < t; sample += 10 * MINUTE) {
      const now = up(sample);
      if (previous !== now && now === rising) earlierCrossings += 1;
      previous = now;
    }
    expect(earlierCrossings).toBe(0);
  });

  it('a missing culmination is an error, not a made-up time', () => {
    // A fictitious object that hangs at a fixed hour angle never culminates.
    const stuck = (): Sample => ({ raDeg: 0.0, decDeg: 0.0, altDeg: 30.0, azDeg: 150.0, hourAngleDeg: -20.0 });
    const jd = epoch();
    let thrown: unknown;
    try {
      scannedEvents(stuck, 0.0, jd);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(NoCulminationFoundError);
    if (!(thrown instanceof NoCulminationFoundError)) throw new Error('unreachable');
    assertSame(thrown.fromJd, jd);
    expect(thrown.name).toBe('NoCulminationFoundError');
    expect(thrown.message).toBe('no upper culmination within 2 days of JD 2461399');
    expect(new NoCulminationFoundError(2_461_398.5).message).toBe('no upper culmination within 2 days of JD 2461398.5');
  });

  it('passes are clipped at the window edges', () => {
    // Find a daytime pass of the Sun, then open a window in the middle of it and close it
    // in the middle of the next one.
    const jd = julianDay(2026, 12, 24.0);
    const sun = bodyTarget('sun');
    const altitude = (t: number): number => sampleTarget(sun, t, SITE).altDeg;
    const day = only(passes(sun, SITE, 0.0, jd, jd + 1.0));
    expect(day.startsBeforeWindow).toBe(false);
    expect(day.endsAfterWindow).toBe(false);
    const noon = only(day.transits);
    expect(noon.jd).toBeGreaterThan(day.start);
    expect(noon.jd).toBeLessThan(day.end);
    assertSame(noon.azDeg, 180.0);
    expect(Math.abs(day.maxAltDeg - noon.altDeg)).toBeLessThan(1e-3);
    expect(Math.abs(altitude(day.start))).toBeLessThan(1e-3);
    expect(Math.abs(altitude(day.end))).toBeLessThan(1e-3);

    const t0 = noon.jd + HOUR;
    const t1 = noon.jd + 1.0 - HOUR;
    const clipped = passes(sun, SITE, 0.0, t0, t1);
    expect(clipped).toHaveLength(2);
    const [first, last] = clipped;
    if (first === undefined || last === undefined) throw new Error('expected two passes');
    assertSame(first.start, t0);
    expect(first.startsBeforeWindow).toBe(true);
    expect(first.endsAfterWindow).toBe(false);
    expect(Math.abs(first.end - day.end)).toBeLessThan(SECOND);
    expect(first.transits).toHaveLength(0);
    expect(Math.abs(first.maxAltDeg - altitude(t0))).toBeLessThan(1e-9);
    assertSame(last.end, t1);
    expect(last.startsBeforeWindow).toBe(false);
    expect(last.endsAfterWindow).toBe(true);
    expect(last.transits).toHaveLength(0);
    expect(Math.abs(last.maxAltDeg - altitude(t1))).toBeLessThan(1e-9);
  });

  it('events are self-consistent', () => {
    const jd = epoch();
    for (const body of ['moon', 'mercury', 'jupiter', 'neptune'] as const) {
      const target = bodyTarget(body);
      const ev = events(target, SITE, 0.0, jd);
      expect(ev.nextTransit.jd).toBeGreaterThanOrEqual(jd);
      expect(ev.nextTransit.jd).toBeLessThan(jd + 1.1);
      const atTransit = sampleTarget(target, ev.nextTransit.jd, SITE);
      expect(Math.abs(atTransit.hourAngleDeg), body).toBeLessThan(0.005);
      expect(Math.abs(atTransit.altDeg - ev.nextTransit.altDeg)).toBeLessThan(1e-9);
      for (const t of [found(ev.nextRise), found(ev.nextSet)]) {
        expect(t).toBeGreaterThanOrEqual(jd);
        expect(Math.abs(sampleTarget(target, t, SITE).altDeg), body).toBeLessThan(0.005);
      }
      // The first pass in a window from `jd` must agree with those events.
      const [first] = passes(target, SITE, 0.0, jd, jd + MOVING_SEARCH_DAYS);
      // A pass within two days.
      if (first === undefined) throw new Error(`${body}: no pass within two days`);
      if (first.startsBeforeWindow) {
        expect(Math.abs(found(ev.nextSet) - first.end)).toBeLessThan(SECOND);
      } else {
        expect(Math.abs(found(ev.nextRise) - first.start)).toBeLessThan(SECOND);
      }
    }
  });
});

describe('lower culminations', () => {
  const HALF_SIDEREAL_DAY = SIDEREAL_DAY_DAYS / 2;
  /** Distance of the hour angle from ±180°, in degrees. */
  const offAntimeridian = (target: Target, jd: number): number =>
    Math.abs(Math.abs(sampleTarget(target, jd, SITE).hourAngleDeg) - 180);

  it('come half a sidereal day from the upper transit for a fixed source, at dec + lat − 90', () => {
    const { nextTransit, nextLowerTransit } = events(fixed(100, 75), SITE, 20, epoch());
    expect(nextLowerTransit.jd).toBeGreaterThanOrEqual(epoch());
    expect(nextLowerTransit.jd - epoch()).toBeLessThan(SIDEREAL_DAY_DAYS);
    expect(Math.abs(Math.abs(nextLowerTransit.jd - nextTransit.jd) - HALF_SIDEREAL_DAY)).toBeLessThan(SECOND);
    expect(nextLowerTransit.altDeg).toBeCloseTo(75 + SITE.latDeg - 90, 0);
    expect(lowerCulminationAltitudeDeg(75, SITE.latDeg)).toBeCloseTo(36.149, 9);
  });

  it('mirror in the equator for a southern observer', () => {
    expect(lowerCulminationAltitudeDeg(-70, -40)).toBeCloseTo(20, 9);
    expect(lowerCulminationAltitudeDeg(70, -40)).toBeCloseTo(-60, 9);
  });

  it('of the Moon follow its own motion, which keeps it from half a sidereal day', () => {
    const moon = bodyTarget('moon');
    const { nextTransit, nextLowerTransit } = events(moon, SITE, 0, epoch());
    expect(offAntimeridian(moon, nextLowerTransit.jd)).toBeLessThan(0.01);
    expect(sampleTarget(moon, nextLowerTransit.jd, SITE).altDeg).toBeCloseTo(nextLowerTransit.altDeg, 6);
    // The Moon lags the stars by about 25 minutes in half a turn.
    const lag = Math.abs(nextLowerTransit.jd - nextTransit.jd) - HALF_SIDEREAL_DAY;
    expect(lag).toBeGreaterThan(20 * MINUTE);
    expect(lag).toBeLessThan(35 * MINUTE);
  });

  it('are listed with a pass that spans them, and only with such a pass', () => {
    const whole = only(passes(fixed(100, 75), SITE, 20, epoch(), epoch() + 1));
    const lower = only(whole.lowerTransits);
    expect(lower.altDeg).toBeCloseTo(75 + SITE.latDeg - 90, 0);
    expect(lower.azDeg).toBeCloseTo(0, 6);
    const daily = passes(fixed(100, 30), SITE, 20, epoch(), epoch() + 1);
    expect(daily.length).toBeGreaterThan(0);
    for (const pass of daily) expect(pass.lowerTransits).toEqual([]);
  });
});

describe('the side of the zenith at a culmination', () => {
  const SOUTHERN: Observer = { latDeg: -33, lonDeg: 148.3, elevationM: 0 };

  it.each([
    { where: 'north', observer: SITE, dec: 75, upperAz: 0, lowerAz: 0 },
    { where: 'north, below the horizon at the lower one', observer: SITE, dec: -10, upperAz: 180, lowerAz: 0 },
    { where: 'south', observer: SOUTHERN, dec: -70, upperAz: 180, lowerAz: 180 },
    { where: 'south, below the horizon at the lower one', observer: SOUTHERN, dec: 10, upperAz: 0, lowerAz: 180 },
  ])('is that of the computed position of a fixed source ($where)', ({ observer, dec, upperAz, lowerAz }) => {
    const target = fixed(100, dec);
    const { nextTransit, nextLowerTransit } = events(target, observer, 20, epoch());
    expect([nextTransit.azDeg, nextLowerTransit.azDeg]).toEqual([upperAz, lowerAz]);
    for (const { jd, altDeg, azDeg } of [nextTransit, nextLowerTransit]) {
      const sample = sampleTarget(target, jd, observer);
      expect(sample.altDeg).toBeCloseTo(altDeg, 6);
      expect(Math.cos(((sample.azDeg - azDeg) * Math.PI) / 180)).toBeCloseTo(1, 6);
    }
  });

  it('is south, by definition, for a fixed source that culminates exactly at the zenith', () => {
    for (const latDeg of [51.149, 0, -33]) {
      const observer = { ...SITE, latDeg };
      const { nextTransit } = events(fixed(100, latDeg), observer, 20, epoch());
      expect(nextTransit.altDeg).toBe(90);
      expect(nextTransit.azDeg).toBe(180);
    }
  });

  it('is judged where the Moon culminates, not by the declination it has now', () => {
    const moon = bodyTarget('moon');
    const start = epoch();
    // A site under the Moon: at this transit it passes within a degree of the zenith, and between now
    // and then its declination goes past the latitude.
    const { nextTransit: seen } = events(moon, SITE, 0, start);
    const declinationAt = (jd: number, latDeg: number): number => sampleTarget(moon, jd, { ...SITE, latDeg }).decDeg;
    const latDeg = (declinationAt(start, 25) + declinationAt(seen.jd, 25)) / 2;
    const observer = { ...SITE, latDeg };
    const { nextTransit } = events(moon, observer, 0, start);
    expect(nextTransit.altDeg).toBeGreaterThan(89);
    const northNow = declinationAt(start, latDeg) > latDeg;
    const northThen = declinationAt(nextTransit.jd, latDeg) > latDeg;
    expect(northNow).not.toBe(northThen);
    expect(nextTransit.azDeg).toBe(northThen ? 0 : 180);
  });
});

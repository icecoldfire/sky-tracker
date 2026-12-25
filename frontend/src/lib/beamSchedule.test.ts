import { describe, expect, it } from 'vitest';
import { makeObject, makePass, makePosition, makeTransit } from '../test/fixtures';
import { computePasses, computePositions, computeSky } from '../astro/service';
import type { Pass, SkyObject } from '../model/types';
import { isDirectionInBeam } from './beam';
import type { Beam, BeamScheduleEntry } from './beamSchedule';
import {
  buildBeamSchedule,
  crossesBeam,
  nearestCulmination,
  positionCrossing,
  positionTransitPoint,
  transitCrossing,
  transitPoint,
  upcomingInBeam,
  upcomingTransits,
} from './beamSchedule';
import { buildTransitSchedule } from './timeline';

const LAT = 51.190437;
const beam = (elevationDeg: number, direction: 'south' | 'north' = 'south', beamWidthDeg = 5): Beam => ({
  pointing: { elevationDeg, direction, beamWidthDeg },
  latDeg: LAT,
});

describe('transitPoint', () => {
  it('reads the side of the zenith from the transit azimuth', () => {
    expect(transitPoint(makeTransit('2026-12-24T21:00:00Z', { alt_deg: 82.2, az_deg: 0 }))).toEqual({ altDeg: 82.2, side: 'north' });
    expect(transitPoint(makeTransit('2026-12-24T21:00:00Z', { alt_deg: 51.2, az_deg: 180 }))).toEqual({ altDeg: 51.2, side: 'south' });
  });
});

describe('positionTransitPoint', () => {
  it('reads the side of the zenith from the declination of date', () => {
    const casA = makePosition({}, { dec_deg: 58.93, transit_alt_deg: 82.26 });
    const virA = makePosition({}, { dec_deg: 12.25, transit_alt_deg: 51.06 });
    expect(positionTransitPoint(casA, LAT)).toEqual({ altDeg: 82.26, side: 'north' });
    expect(positionTransitPoint(virA, LAT)).toEqual({ altDeg: 51.06, side: 'south' });
  });
});

describe('crossings', () => {
  it('finds a transit in the beam and gives its entry and exit around the transit time', () => {
    const transit = makeTransit('2026-12-24T21:00:00Z', { alt_deg: 60.5, az_deg: 180 });
    const crossing = transitCrossing(transit, beam(60));
    if (crossing.kind !== 'crossing') throw new Error('expected a crossing');
    expect(crossing.offsetDeg).toBeCloseTo(0.5, 9);
    expect(crossing.entryMs).toBeLessThan(Date.parse(transit.time));
    expect(crossing.exitMs).toBeGreaterThan(Date.parse(transit.time));
    expect(crossesBeam(crossing)).toBe(true);
  });

  it('misses a transit on the other side of the zenith', () => {
    const crossing = transitCrossing(makeTransit('2026-12-24T21:00:00Z', { alt_deg: 60, az_deg: 0 }), beam(60));
    expect(crossing).toEqual({ kind: 'miss', offsetDeg: 60 });
    expect(crossesBeam(crossing)).toBe(false);
  });

  it('does the same for the next transit of a sky position', () => {
    const position = makePosition({}, { dec_deg: 58.93, transit_alt_deg: 82.26, next_transit: '2026-12-24T20:00:00Z' });
    expect(positionCrossing(position, beam(82, 'north')).kind).toBe('crossing');
    expect(positionCrossing(position, beam(82, 'south')).kind).toBe('miss');
  });
});

describe('buildBeamSchedule, upcomingInBeam and upcomingTransits', () => {
  const passes = [
    makePass(makeObject({ id: 'early', name: 'Early' }), { transits: [makeTransit('2026-12-24T19:00:00Z', { alt_deg: 60, az_deg: 180 })] }),
    makePass(makeObject({ id: 'miss', name: 'Miss' }), { transits: [makeTransit('2026-12-24T20:00:00Z', { alt_deg: 30, az_deg: 180 })] }),
    makePass(makeObject({ id: 'late', name: 'Late' }), { transits: [makeTransit('2026-12-24T23:00:00Z', { alt_deg: 61, az_deg: 180 })] }),
  ];
  const entries = buildBeamSchedule(passes, beam(60));
  const idsInBeam = (after: string): string[] => upcomingInBeam(entries, Date.parse(after)).map((e) => e.object.id);

  it('lists every transit in time order and says how it relates to the beam', () => {
    expect(entries.map((e) => `${e.object.id}:${e.crossing.kind}`)).toEqual(['early:crossing', 'miss:miss', 'late:crossing']);
  });

  it('lists the entries still in or yet to enter the beam, without the ones that miss it', () => {
    expect(idsInBeam('2026-12-24T18:00:00Z')).toEqual(['early', 'late']);
    // Five minutes after the transit the source is still inside a 5° beam.
    expect(idsInBeam('2026-12-24T19:05:00Z')).toEqual(['early', 'late']);
    expect(idsInBeam('2026-12-24T19:30:00Z')).toEqual(['late']);
  });

  it('lists nothing when nothing crosses any more', () => {
    expect(idsInBeam('2026-12-25T06:00:00Z')).toEqual([]);
    expect(upcomingInBeam([], 0)).toEqual([]);
  });

  it('counts a source that stays in the beam', () => {
    const polar = buildBeamSchedule(
      [makePass(makeObject({ id: 'polaris' }), { transits: [makeTransit('2026-12-24T19:00:00Z', { alt_deg: LAT + 0.3, az_deg: 0 })] })],
      beam(LAT, 'north'),
    );
    expect(polar[0]?.crossing.kind).toBe('stays');
    expect(upcomingInBeam(polar, Date.parse('2026-12-26T00:00:00Z')).map((e) => e.object.id)).toEqual(['polaris']);
  });

  it('lists the transits at or after an instant', () => {
    const ids = (after: string): string[] => upcomingTransits(buildTransitSchedule(passes), Date.parse(after)).map((e) => e.object.id);
    expect(ids('2026-12-24T18:00:00Z')).toEqual(['early', 'miss', 'late']);
    expect(ids('2026-12-24T20:00:00Z')).toEqual(['miss', 'late']);
    expect(ids('2026-12-24T23:00:01Z')).toEqual([]);
  });
});

describe('lower culminations', () => {
  const FROM = new Date('2026-12-24T18:00:00Z');
  const WINDOW_H = 24;
  const HOUR_MS = 3_600_000;
  const HALF_SIDEREAL_DAY_MS = 43_082_045;
  const fixed = (id: string, decDeg: number): SkyObject =>
    makeObject({ id, name: id, aliases: [], source: 'custom', ra_deg: 100, dec_deg: decDeg });
  // Of the date, not of J2000: precession moves these by hundredths of a degree at most.
  const circumpolar = fixed('circumpolar', 75);
  const setting = fixed('setting', 30);

  const observer = (latDeg: number) => ({ lat: latDeg, lon: 4.58, elevationM: 0 });
  const passesOf = (objects: SkyObject[], latDeg: number, minAlt = 5): Pass[] =>
    computePasses(objects, { ...observer(latDeg), minAlt, from: FROM, hours: WINDOW_H }).passes;
  const skyOf = (object: SkyObject, latDeg: number) => {
    const [position] = computeSky([object], { ...observer(latDeg), minAlt: 5, time: FROM }).positions;
    if (position === undefined) throw new Error('no position');
    return position;
  };
  const altitudeAndAzimuth = (object: SkyObject, latDeg: number, timeMs: number) => {
    const [position] = computePositions([object], { ...observer(latDeg), time: new Date(timeMs) });
    if (position === undefined) throw new Error('no position');
    return position;
  };
  const lowerOf = (entries: readonly BeamScheduleEntry[]) => entries.filter((entry) => entry.culmination === 'lower');

  /** Checks a crossing against the computed place of the object, which the dome also goes by. */
  function expectToAgreeWithTheSky(entry: BeamScheduleEntry, { pointing, latDeg }: Beam): void {
    const { crossing, object } = entry;
    if (crossing.kind !== 'crossing') throw new Error(`expected a crossing, got ${crossing.kind}`);
    const inBeamAt = (timeMs: number): boolean => {
      const { alt_deg, az_deg } = altitudeAndAzimuth(object, latDeg, timeMs);
      return isDirectionInBeam(alt_deg, az_deg, pointing);
    };
    const margin = 20_000;
    expect(inBeamAt(crossing.entryMs - margin)).toBe(false);
    expect(inBeamAt(crossing.entryMs + margin)).toBe(true);
    expect(inBeamAt(Date.parse(entry.transit.time))).toBe(true);
    expect(inBeamAt(crossing.exitMs - margin)).toBe(true);
    expect(inBeamAt(crossing.exitMs + margin)).toBe(false);
  }

  it('lists the lower culmination when the dishes point below the pole', () => {
    // Declination 75° culminates at 36.2° under the pole, which stands at 51.2°.
    const belowPole = beam(36, 'north');
    const entries = buildBeamSchedule(passesOf([circumpolar], LAT), belowPole);
    const [lower] = lowerOf(entries);
    if (lower === undefined) throw new Error('no lower culmination');
    expect(lower.transit.alt_deg).toBeCloseTo(75 + LAT - 90, 1);
    expect(lower.transit.az_deg).toBeCloseTo(0, 6);
    const upper = entries.find((entry) => entry.culmination === 'upper');
    const apart = Math.abs(Date.parse(lower.transit.time) - Date.parse(upper?.transit.time ?? ''));
    expect(Math.abs(apart - HALF_SIDEREAL_DAY_MS)).toBeLessThan(2000);
    expect(upper?.crossing.kind).toBe('miss');
    expectToAgreeWithTheSky(lower, belowPole);
  });

  it('agrees with the computed sky just below the pole, where a source moves slowly', () => {
    const justBelow = beam(LAT - 2, 'north');
    const nearPole = fixed('near-pole', 86);
    const [lower] = lowerOf(buildBeamSchedule(passesOf([nearPole], LAT), justBelow));
    if (lower === undefined) throw new Error('no lower culmination');
    expectToAgreeWithTheSky(lower, justBelow);
  });

  it('has no lower culmination for a source that sets before it gets there', () => {
    const entries = buildBeamSchedule(passesOf([setting], LAT), beam(10, 'north'));
    expect(entries.map((entry) => entry.culmination)).toEqual(['upper']);
    expect(nearestCulmination(skyOf(setting, LAT), beam(10, 'north')).culmination).toBe('upper');
  });

  it('leaves lower culminations out when the dishes point elsewhere', () => {
    expect(lowerOf(buildBeamSchedule(passesOf([circumpolar], LAT), beam(60)))).toEqual([]);
  });

  it('works for an observer south of the equator, whose pole is in the south', () => {
    const latDeg = -40;
    const southern = fixed('southern', -70);
    // Under the southern pole: 70 + 40 − 90 = 20° up, due south.
    const belowPole: Beam = { pointing: { elevationDeg: 20, direction: 'south', beamWidthDeg: 5 }, latDeg };
    const [lower] = lowerOf(buildBeamSchedule(passesOf([southern], latDeg), belowPole));
    if (lower === undefined) throw new Error('no lower culmination');
    expect(lower.transit.alt_deg).toBeCloseTo(20, 0);
    expect(lower.transit.az_deg).toBeCloseTo(180, 6);
    expectToAgreeWithTheSky(lower, belowPole);
    expect(nearestCulmination(skyOf(southern, latDeg), belowPole)).toMatchObject({
      culmination: 'lower',
      point: { side: 'south' },
    });
  });

  it('agrees with the computed sky for upper transits as well', () => {
    const [upper] = buildBeamSchedule(passesOf([setting], LAT), beam(70)).filter(({ crossing }) => crossesBeam(crossing));
    if (upper === undefined) throw new Error('no crossing');
    expect(upper.culmination).toBe('upper');
    expectToAgreeWithTheSky(upper, beam(70));
  });

  it('takes the culmination nearest to where the dishes point for one object', () => {
    const position = skyOf(circumpolar, LAT);
    const under = nearestCulmination(position, beam(36, 'north'));
    expect(under).toMatchObject({ culmination: 'lower', crossing: { kind: 'crossing' } });
    expect(under.point.side).toBe('north');
    expect(under.point.altDeg).toBeCloseTo(36.2, 0);
    expect(nearestCulmination(position, beam(66, 'north'))).toMatchObject({
      culmination: 'upper',
      crossing: { kind: 'crossing' },
    });
  });

  it('names a source that never leaves the beam once, not for both its culminations', () => {
    const polar = fixed('polar', 89.5);
    const entries = buildBeamSchedule(passesOf([polar], LAT), beam(LAT - 1, 'north'));
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.culmination === 'upper' && entry.crossing.kind === 'stays')).toBe(true);
  });

  it('counts from the exit of the crossing for what is still to come', () => {
    const entries = buildBeamSchedule(passesOf([circumpolar], LAT), beam(36, 'north'));
    const [lower] = lowerOf(entries);
    const lowerMs = Date.parse(lower?.transit.time ?? '');
    expect(upcomingInBeam(entries, lowerMs).map((entry) => entry.culmination)).toContain('lower');
    expect(upcomingInBeam(entries, lowerMs + 2 * HOUR_MS)).toEqual([]);
  });
});

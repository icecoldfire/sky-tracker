import { describe, expect, it } from 'vitest';
import { computePasses, computePositions, computeSky } from '../astro/service';
import { loadCatalog } from '../catalog/catalog';
import type { BeamCrossing, SkyObject } from '../model/types';
import {
  CROSSING_IN_PROGRESS,
  makeCrossing,
  makeObject,
  makePass,
  makeTransit,
  makeWindowCulmination,
  PASS_IN_PROGRESS,
} from '../test/fixtures';
import { isDirectionInBeam, sideFromAzimuth } from './beam';
import type { Pointing } from './beam';
import {
  beamAnswerFor,
  buildBeamSchedule,
  countInBeam,
  crossesBeam,
  isInProgress,
  upcomingInBeam,
  upcomingTransits,
} from './beamSchedule';
import { buildTransitSchedule } from './timeline';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

describe('beamAnswerFor', () => {
  const now: Pointing = { elevationDeg: 60, direction: 'south', beamWidthDeg: 5 };

  it('accepts only an answer for the dishes as they point now', () => {
    expect(beamAnswerFor(now, { ...now }, false)).toBe('current');
    // A later update that failed does not make it wrong.
    expect(beamAnswerFor(now, { ...now }, true)).toBe('current');
    for (const other of [
      { ...now, elevationDeg: 61 },
      { ...now, direction: 'north' } as const,
      { ...now, beamWidthDeg: 6 },
      null,
      undefined,
    ]) {
      expect(beamAnswerFor(now, other, false)).toBe('working');
      expect(beamAnswerFor(now, other, true)).toBe('failed');
    }
  });

  it('has nothing to wait for while the pointing is off', () => {
    expect(beamAnswerFor(null, now, false)).toBe('current');
  });
});

describe('isInProgress', () => {
  const crossing = makeCrossing('2026-12-24T17:30:20Z', '2026-12-24T18:09:40Z');

  it('counts the instants of entry and exit as in the beam', () => {
    const at = (iso: string): boolean => isInProgress(crossing, Date.parse(iso));
    expect(['2026-12-24T17:30:19Z', '2026-12-24T17:30:20Z', '2026-12-24T18:09:40Z', '2026-12-24T18:09:41Z'].map(at)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('is not said of a source that stays or misses', () => {
    expect(isInProgress({ kind: 'stays' }, 0)).toBe(false);
    expect(isInProgress({ kind: 'miss' }, 0)).toBe(false);
  });
});

describe('buildBeamSchedule', () => {
  it('gives each culmination its pass, in time order', () => {
    const early = makePass({ id: 'early', name: 'Early' });
    const late = makePass({ id: 'late', name: 'Late' });
    const entries = buildBeamSchedule(
      [late, early],
      [
        makeWindowCulmination({ id: 'late' }, { transit: makeTransit('2026-12-24T22:00:00Z') }),
        makeWindowCulmination({ id: 'early' }, { transit: makeTransit('2026-12-24T19:30:00Z'), crossing: { kind: 'miss' } }),
      ],
    );
    expect(entries.map(({ object, pass, crossing }) => [object.id, pass, crossing.kind])).toEqual([
      ['early', early, 'miss'],
      ['late', late, 'crossing'],
    ]);
  });

  it('has the pass that the window cuts off for a culmination outside it', () => {
    expect(buildBeamSchedule([PASS_IN_PROGRESS], [CROSSING_IN_PROGRESS])[0]?.pass).toBe(PASS_IN_PROGRESS);
    const closed = { ...PASS_IN_PROGRESS, starts_before_window: false };
    expect(buildBeamSchedule([closed], [CROSSING_IN_PROGRESS])[0]?.pass).toBeNull();
  });

  it('has no pass for a culmination below the minimum altitude', () => {
    expect(buildBeamSchedule([makePass()], [makeWindowCulmination({}, { below_min_alt: true })])[0]?.pass).toBeNull();
  });
});

describe('countInBeam', () => {
  it('counts objects, not crossings', () => {
    const crossing = (id: string, time: string) => makeWindowCulmination({ id }, { transit: makeTransit(time) });
    expect(
      countInBeam([
        crossing('a', '2026-12-24T20:00:00Z'),
        crossing('a', '2026-12-25T19:56:04Z'),
        makeWindowCulmination({ id: 'b' }, { crossing: { kind: 'stays' } }),
        makeWindowCulmination({ id: 'c' }, { crossing: { kind: 'miss' } }),
      ]),
    ).toBe(2);
  });
});

describe('upcomingInBeam and upcomingTransits', () => {
  const entry = (id: string, crossing: BeamCrossing) => makeWindowCulmination({ id, name: id }, { crossing });
  const entries = buildBeamSchedule(
    [],
    [
      entry('early', makeCrossing('2026-12-24T18:50:00Z', '2026-12-24T19:10:00Z')),
      entry('miss', { kind: 'miss' }),
      entry('polar', { kind: 'stays' }),
    ],
  );
  const inBeam = (after: string): string[] => upcomingInBeam(entries, Date.parse(after)).map(({ object }) => object.id);

  it('lists what is still in or yet to enter the beam, and what never leaves it', () => {
    expect(inBeam('2026-12-24T18:00:00Z')).toEqual(['early', 'polar']);
    expect(inBeam('2026-12-24T19:10:00Z')).toEqual(['early', 'polar']);
    expect(inBeam('2026-12-24T19:10:01Z')).toEqual(['polar']);
  });

  it('lists the transits at or after an instant', () => {
    const passes = ['2026-12-24T19:00:00Z', '2026-12-24T20:00:00Z'].map((time) =>
      makePass({ id: time }, { transits: [makeTransit(time)] }),
    );
    const from = (after: string): number => upcomingTransits(buildTransitSchedule(passes), Date.parse(after)).length;
    expect([from('2026-12-24T19:00:00Z'), from('2026-12-24T19:00:01Z'), from('2026-12-24T20:00:01Z')]).toEqual([2, 1, 0]);
  });
});

describe('what the lists tell, against the computed sky', () => {
  const START_MS = Date.parse('2026-12-24T18:00:00Z');
  const NORTH = { lat: 51.190437, lon: 4.581456, elevationM: 9 };
  const SOUTH = { lat: -40, lon: 4.58, elevationM: 0 };
  /** So far north that the Moon is up around its lower culmination. */
  const ARCTIC = { lat: 78, lon: 15, elevationM: 0 };
  type Place = typeof NORTH;

  const fixed = (decDeg: number): SkyObject =>
    makeObject({ id: `dec${decDeg}`, name: `Dec ${decDeg}`, source: 'custom', ra_deg: 100, dec_deg: decDeg });
  const body = (id: string): SkyObject => {
    const object = loadCatalog().objects.find((candidate) => candidate.id === id);
    if (object === undefined) throw new Error(`no ${id}`);
    return object;
  };
  const skyAt = (object: SkyObject, place: Place, minAlt: number, pointing: Pointing | null, timeMs: number) => {
    const [position] = computeSky([object], { ...place, minAlt, pointing, time: new Date(timeMs) }).positions;
    if (position === undefined) throw new Error('no position');
    return position;
  };
  const inBeamAt = (object: SkyObject, place: Place, pointing: Pointing, timeMs: number): boolean => {
    const [position] = computePositions([object], { ...place, time: new Date(timeMs) });
    if (position === undefined) throw new Error('no position');
    return isDirectionInBeam(position.alt_deg, position.az_deg, pointing);
  };

  it.each([
    { name: 'a fixed source', object: fixed(30), place: NORTH, which: 'upper' },
    { name: 'a fixed source below the pole', object: fixed(75), place: NORTH, which: 'lower' },
    { name: 'a fixed source below the southern pole', object: fixed(-70), place: SOUTH, which: 'lower' },
    { name: 'the Moon', object: body('moon'), place: NORTH, which: 'upper' },
    { name: 'the Moon in the south', object: body('moon'), place: SOUTH, which: 'upper' },
    { name: 'the Moon below the pole', object: body('moon'), place: ARCTIC, which: 'lower' },
    { name: 'the Sun', object: body('sun'), place: NORTH, which: 'upper' },
    { name: 'Jupiter', object: body('jupiter'), place: NORTH, which: 'upper' },
  ] as const)(
    'has the panel, the headlines, the schedule, the count and the dome agree on $name',
    ({ object, place, which }) => {
      const aim = skyAt(object, place, 0, null, START_MS);
      const [altDeg, azDeg] =
        which === 'upper' ? [aim.transit_alt_deg, aim.transit_az_deg] : [aim.lower_transit_alt_deg, aim.lower_transit_az_deg];
      const pointing: Pointing = { elevationDeg: altDeg, direction: sideFromAzimuth(azDeg), beamWidthDeg: 5 };
      const culminationMs = Date.parse(which === 'upper' ? aim.next_transit : aim.next_lower_transit);

      // Above the minimum altitude and below it; before, during and at the end of the crossing.
      for (const minAlt of [0, 89]) {
        for (const minutes of [-120, -5, 5]) {
          const timeMs = culminationMs + minutes * MINUTE_MS;
          const panel = skyAt(object, place, minAlt, pointing, timeMs).beam?.culmination;
          const { passes, beam_culminations } = computePasses([object], {
            ...place,
            minAlt,
            pointing,
            from: new Date(timeMs),
            hours: 6,
          });
          const schedule = buildBeamSchedule(passes, beam_culminations);
          const [headline] = upcomingInBeam(schedule, timeMs);
          expect(panel?.culmination).toBe(which);
          expect(headline).toMatchObject({ ...panel });
          expect(headline?.below_min_alt).toBe(altDeg < minAlt);
          expect(headline?.pass === null).toBe(altDeg < minAlt);
          expect(schedule.filter(({ crossing }) => crossesBeam(crossing))).toHaveLength(1);
          expect(countInBeam(beam_culminations)).toBe(1);

          const crossing = headline?.crossing;
          if (crossing?.kind !== 'crossing') throw new Error('expected a crossing');
          const [entryMs, exitMs] = [Date.parse(crossing.entry), Date.parse(crossing.exit)];
          expect(isInProgress(crossing, timeMs)).toBe(Math.abs(minutes) === 5);
          // The timestamps have whole seconds, and the dome goes by the position at that moment.
          const near = 2 * SECOND_MS;
          expect([entryMs - near, entryMs + near].map((ms) => inBeamAt(object, place, pointing, ms))).toEqual([false, true]);
          expect([exitMs - near, exitMs + near].map((ms) => inBeamAt(object, place, pointing, ms))).toEqual([true, false]);
        }
      }
    },
  );

  it('lists a crossing at either end of a window shorter than it, and marks what is cut off', () => {
    // At 4° from the pole a source takes hours to drift through the beam.
    const source = fixed(86);
    const pointing: Pointing = { elevationDeg: NORTH.lat - 2, direction: 'north', beamWidthDeg: 5 };
    const { transit } = skyAt(source, NORTH, 0, pointing, START_MS).beam?.culmination ?? {};
    const centreMs = Date.parse(transit?.time ?? '');
    const cutBy = (fromMs: number, hours: number) =>
      computePasses([source], { ...NORTH, minAlt: 0, pointing, from: new Date(fromMs), hours })
        .beam_culminations.filter(({ crossing }) => crossesBeam(crossing))
        .map((entry) => [entry.starts_before_window, entry.ends_after_window]);
    expect(cutBy(centreMs - 6 * HOUR_MS, 12)).toEqual([[false, false]]);
    expect(cutBy(centreMs + 5 * MINUTE_MS, 6)).toEqual([[true, false]]);
    expect(cutBy(centreMs - 6 * HOUR_MS, 5.9)).toEqual([[false, true]]);
    expect(cutBy(centreMs + 5 * MINUTE_MS, 1)).toEqual([[true, true]]);
    expect(cutBy(centreMs - 65 * MINUTE_MS, 1)).toEqual([[true, true]]);
  });

  it('names a source that never leaves the beam once in a week', () => {
    const pointing: Pointing = { elevationDeg: NORTH.lat, direction: 'north', beamWidthDeg: 5 };
    const { beam_culminations } = computePasses([fixed(89.5)], { ...NORTH, minAlt: 20, pointing, from: new Date(START_MS), hours: 168 });
    expect(beam_culminations).toMatchObject([
      { crossing: { kind: 'stays' }, starts_before_window: true, ends_after_window: true },
    ]);
    expect(countInBeam(beam_culminations)).toBe(1);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { makePass, makeTransit, makeWindowCulmination } from '../test/fixtures';
import {
  axisTicks,
  buildTimelineRows,
  buildTransitSchedule,
  clamp01,
  passGeometry,
  tickStepHours,
  timeToFraction,
  intervalWithin,
} from './timeline';
import { formatClock } from './format';
import type { TimeZoneMode } from './format';

const FROM = Date.parse('2026-12-24T18:00:00Z');
const TO = Date.parse('2026-12-25T06:00:00Z');
const HOUR = 3_600_000;

describe('timeToFraction', () => {
  it('maps the window linearly to 0..1 without clamping', () => {
    expect(timeToFraction(FROM, FROM, TO)).toBe(0);
    expect(timeToFraction(TO, FROM, TO)).toBe(1);
    expect(timeToFraction(FROM + 3 * HOUR, FROM, TO)).toBe(0.25);
    expect(timeToFraction(FROM - 6 * HOUR, FROM, TO)).toBe(-0.5);
  });

  it('is safe for empty or invalid windows', () => {
    expect(timeToFraction(FROM, FROM, FROM)).toBe(0);
    expect(timeToFraction(Number.NaN, FROM, TO)).toBe(0);
  });

  it('clamps', () => {
    expect(clamp01(-0.2)).toBe(0);
    expect(clamp01(1.2)).toBe(1);
    expect(clamp01(0.4)).toBe(0.4);
  });
});

describe('passGeometry', () => {
  it('positions a pass', () => {
    const g = passGeometry(makePass(), FROM, TO);
    expect(g.left).toBeCloseTo(1 / 12, 10);
    expect(g.width).toBeCloseTo(4 / 12, 10);
  });

  it('spans the whole window for a circumpolar pass', () => {
    const pass = makePass(
      {},
      {
        start: '2026-12-24T18:00:00Z',
        end: '2026-12-25T06:00:00Z',
        starts_before_window: true,
        ends_after_window: true,
      },
    );
    expect(passGeometry(pass, FROM, TO)).toEqual({ left: 0, width: 1 });
  });
});

describe('buildTimelineRows', () => {
  const late = makePass({ id: 'late', name: 'Late' }, { transits: [makeTransit('2026-12-25T03:00:00Z')] });
  const early = makePass({ id: 'early', name: 'Early' }, { transits: [makeTransit('2026-12-24T19:30:00Z')] });
  const noTransitFirst = makePass({ id: 'none-b', name: 'None B' }, { start: '2026-12-24T18:00:00Z', transits: [] });
  const noTransitLater = makePass({ id: 'none-a', name: 'None A' }, { start: '2026-12-24T22:00:00Z', transits: [] });
  const earlySecond = makePass(
    { id: 'early', name: 'Early' },
    { start: '2026-12-25T04:00:00Z', end: '2026-12-25T06:00:00Z', transits: [] },
  );
  // First pass has no transit; its second pass transits before everything else.
  const splitFirst = makePass(
    { id: 'split', name: 'Split' },
    { start: '2026-12-24T18:00:00Z', end: '2026-12-24T18:30:00Z', transits: [] },
  );
  const splitSecond = makePass(
    { id: 'split', name: 'Split' },
    { start: '2026-12-24T18:45:00Z', transits: [makeTransit('2026-12-24T19:00:00Z')] },
  );

  it('groups passes per object and sorts rows by earliest transit, transit-less rows last by start', () => {
    const rows = buildTimelineRows([noTransitLater, noTransitFirst, late, earlySecond, early]);
    expect(rows.map((r) => r.object.id)).toEqual(['early', 'late', 'none-b', 'none-a']);
    expect(rows[0]?.passes.map((p) => p.start)).toEqual(['2026-12-24T19:00:00Z', '2026-12-25T04:00:00Z']);
    expect(rows[2]?.firstTransitMs).toBeNull();
  });

  it("uses the earliest transit of any of the object's passes", () => {
    const rows = buildTimelineRows([splitFirst, early, splitSecond]);
    expect(rows.map((r) => r.object.id)).toEqual(['split', 'early']);
  });

  it('adds a row for an object that is in the beam without a pass, and none for one that misses it', () => {
    const lone = makeWindowCulmination({ id: 'lone' }, { transit: makeTransit('2026-12-24T18:30:00Z') });
    const missing = makeWindowCulmination({ id: 'missing' }, { crossing: { kind: 'miss' } });
    const known = makeWindowCulmination(early.object);
    const rows = buildTimelineRows([early], [lone, missing, known]);
    expect(rows.map(({ object, passes }) => [object.id, passes.length])).toEqual([
      ['lone', 0],
      [early.object.id, 1],
    ]);
  });

  it('returns nothing for no passes', () => {
    expect(buildTimelineRows([])).toEqual([]);
  });
});

describe('buildTransitSchedule', () => {
  it('flattens every transit of every pass into one chronological list', () => {
    const circumpolar = makePass(
      { id: 'a', name: 'A' },
      {
        transits: [
          makeTransit('2026-12-24T19:30:00Z'),
          makeTransit('2026-12-25T19:26:00Z', { alt_deg: 61, az_deg: 0 }),
        ],
      },
    );
    const schedule = buildTransitSchedule([
      makePass(
        { id: 'b', name: 'B' },
        { transits: [makeTransit('2026-12-25T03:00:00Z', { alt_deg: 40, az_deg: 180 })] },
      ),
      makePass({ id: 'c', name: 'C' }, { transits: [] }),
      circumpolar,
    ]);
    expect(schedule.map((e) => `${e.object.id}@${e.transit.time.slice(8, 16)}`)).toEqual([
      'a@24T19:30',
      'b@25T03:00',
      'a@25T19:26',
    ]);
    expect(schedule[1]?.transit).toEqual({ time: '2026-12-25T03:00:00Z', alt_deg: 40, az_deg: 180 });
    expect(schedule[2]?.pass).toBe(circumpolar);
    expect(schedule.every((entry) => entry.culmination === 'upper')).toBe(true);
  });
});

describe('axis ticks', () => {
  it('picks a step that keeps the tick count within the limit', () => {
    expect(tickStepHours(12 * HOUR, 8)).toBe(2);
    expect(tickStepHours(24 * HOUR, 9)).toBe(3);
    expect(tickStepHours(24 * HOUR, 8)).toBe(6);
    expect(tickStepHours(168 * HOUR, 8)).toBe(24);
    expect(tickStepHours(168 * HOUR, 3)).toBe(72);
    expect(tickStepHours(168 * HOUR, 2)).toBe(96);
    expect(tickStepHours(168 * HOUR, 1)).toBe(192);
  });

  it('never has more ticks than asked for, wherever the window starts, and at least one where there is room for two', () => {
    for (const hours of [12, 24, 48, 72, 168]) {
      for (let maxTicks = 1; maxTicks <= 12; maxTicks++) {
        for (let start = 0; start < 7 * 24; start++) {
          const from = Date.UTC(2026, 11, 20) + start * HOUR;
          const count = axisTicks(from, from + hours * HOUR, 'utc', maxTicks).length;
          expect(count).toBeLessThanOrEqual(maxTicks);
          if (maxTicks >= 2) expect(count).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  /** The ticks as the clock of `zone` (the computer's, in local mode) shows them, with "*" at the start of a day. */
  const clocks = (from: string, to: string, tz: TimeZoneMode, maxTicks = 8, zone?: string): string[] =>
    axisTicks(Date.parse(from), Date.parse(to), tz, maxTicks).map(
      ({ timeMs, dayStart }) => `${formatClock(timeMs, tz, zone)}${dayStart ? '*' : ''}`,
    );

  it('aligns ticks to round UTC hours', () => {
    expect(clocks('2026-12-24T18:20:00Z', '2026-12-25T06:00:00Z', 'utc')).toEqual([
      '20:00',
      '22:00',
      '00:00*',
      '02:00',
      '04:00',
      '06:00',
    ]);
  });

  it('aligns ticks to round hours of local time', () => {
    expect(clocks('2026-12-24T18:00:00Z', '2026-12-25T06:00:00Z', 'local')).toEqual([
      '20:00',
      '22:00',
      '00:00*',
      '02:00',
      '04:00',
      '06:00',
    ]);
  });

  it('stays on round local hours when summer time starts', () => {
    // On 28 March 2027 the clock goes from 02:00 to 03:00 at 01:00 UTC.
    const [from, to] = ['2027-03-27T17:00:00Z', '2027-03-28T16:00:00Z'];
    expect(clocks(from, to, 'local', 9)).toEqual([
      '18:00',
      '21:00',
      '00:00*',
      '03:00',
      '06:00',
      '09:00',
      '12:00',
      '15:00',
      '18:00',
    ]);
    // The skipped hour counts: by the clock the 23 hours are a whole day, with room for 9 ticks.
    expect(clocks(from, to, 'local', 8)).toEqual(['18:00', '00:00*', '06:00', '12:00', '18:00']);
    expect(clocks(from, to, 'utc')).toEqual(['18:00', '21:00', '00:00*', '03:00', '06:00', '09:00', '12:00', '15:00']);
  });

  it('leaves out the hour the clock skips', () => {
    expect(clocks('2027-03-27T22:30:00Z', '2027-03-28T04:00:00Z', 'local')).toEqual([
      '00:00*',
      '01:00',
      '03:00',
      '04:00',
      '05:00',
      '06:00',
    ]);
  });

  it('stays on round local hours when summer time ends, and marks the hour that comes twice once', () => {
    // On 25 October 2026 the clock goes from 03:00 back to 02:00 at 01:00 UTC.
    const [from, to] = ['2026-10-24T16:00:00Z', '2026-10-25T17:00:00Z'];
    expect(clocks(from, to, 'local', 9)).toEqual([
      '18:00',
      '21:00',
      '00:00*',
      '03:00',
      '06:00',
      '09:00',
      '12:00',
      '15:00',
      '18:00',
    ]);
    expect(clocks('2026-10-24T21:30:00Z', '2026-10-25T03:00:00Z', 'local')).toEqual([
      '00:00*',
      '01:00',
      '02:00',
      '03:00',
      '04:00',
    ]);
  });

  it('puts the day boundaries of a week on local midnight across a change of the clock', () => {
    const week = axisTicks(Date.parse('2026-10-22T12:00:00Z'), Date.parse('2026-10-29T12:00:00Z'), 'local');
    expect(week.every((tick) => tick.dayStart)).toBe(true);
    expect(week.map(({ timeMs }) => new Date(timeMs).toISOString().slice(0, 16))).toEqual([
      '2026-10-22T22:00',
      '2026-10-23T22:00',
      '2026-10-24T22:00',
      '2026-10-25T23:00',
      '2026-10-26T23:00',
      '2026-10-27T23:00',
      '2026-10-28T23:00',
    ]);
  });

  describe('in a zone that changes its clock at midnight', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    /** Makes `zone` the zone of the computer; gives the ticks as its clock shows them. */
    const moveTo = (zone: string) => {
      vi.stubEnv('TZ', zone);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
      return (from: string, to: string): string[] => clocks(from, to, 'local', 8, zone);
    };

    it('starts the day once, at 01:00, when the clock skips midnight', () => {
      // In Cairo the clock goes from 24 April 2026 00:00 to 01:00, at 22:00 UTC.
      const inCairo = moveTo('Africa/Cairo');
      expect(inCairo('2026-04-23T19:30:00Z', '2026-04-24T01:00:00Z')).toEqual([
        '22:00',
        '23:00',
        '01:00*',
        '02:00',
        '03:00',
        '04:00',
      ]);
      const days = axisTicks(Date.parse('2026-04-22T12:00:00Z'), Date.parse('2026-04-25T12:00:00Z'), 'local', 4);
      expect(days.map(({ timeMs, dayStart }) => [new Date(timeMs).toISOString().slice(0, 16), dayStart])).toEqual([
        ['2026-04-22T22:00', true],
        ['2026-04-23T22:00', true],
        ['2026-04-24T21:00', true],
      ]);
    });

    it('keeps to the limit in a window that starts with the skipped hour', () => {
      const inCairo = moveTo('Africa/Cairo');
      expect(inCairo('2026-04-23T22:00:00Z', '2026-04-24T13:00:00Z')).toEqual([
        '01:00*',
        '03:00',
        '06:00',
        '09:00',
        '12:00',
        '15:00',
      ]);
    });

    it('starts the day once when midnight comes twice', () => {
      // In Havana the clock goes from 1 November 2026 01:00 back to 00:00, at 05:00 UTC.
      const inHavana = moveTo('America/Havana');
      expect(inHavana('2026-11-01T02:30:00Z', '2026-11-01T07:30:00Z')).toEqual(['23:00', '00:00*', '01:00', '02:00']);
    });

    it('has no ticks on a day that a zone skips', () => {
      // Samoa went from 29 to 31 December 2011.
      moveTo('Pacific/Apia');
      const ticks = axisTicks(Date.parse('2011-12-29T22:00:00Z'), Date.parse('2012-01-01T22:00:00Z'), 'local', 5);
      expect(ticks.map(({ timeMs }) => new Date(timeMs).getDate())).toEqual([31, 1, 2]);
      expect(new Set(ticks.map(({ timeMs }) => timeMs)).size).toBe(ticks.length);
    });
  });

  it('returns no ticks for an empty window', () => {
    expect(axisTicks(TO, FROM, 'utc')).toEqual([]);
  });
});

describe('intervalWithin', () => {
  it('places an inner interval as fractions of the outer span', () => {
    expect(intervalWithin(25, 50, 0, 100)).toEqual({ left: 0.25, width: 0.25 });
  });

  it('clips at both ends', () => {
    expect(intervalWithin(-20, 10, 0, 100)).toEqual({ left: 0, width: 0.1 });
    const tail = intervalWithin(90, 150, 0, 100);
    expect(tail?.left).toBe(0.9);
    expect(tail?.width).toBeCloseTo(0.1, 9);
    expect(intervalWithin(-5, 500, 0, 100)).toEqual({ left: 0, width: 1 });
  });

  it('is null when there is no overlap or no span', () => {
    expect(intervalWithin(120, 130, 0, 100)).toBeNull();
    expect(intervalWithin(-30, -10, 0, 100)).toBeNull();
    expect(intervalWithin(0, 10, 50, 50)).toBeNull();
  });
});

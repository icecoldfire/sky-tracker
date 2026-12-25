import { describe, expect, it } from 'vitest';
import type { TimeZoneMode } from './format';
import { comesTwice, plannedAt, plannedFromInput, stepDays } from './planTime';
import type { PlannedTime } from './planTime';

// Tests run in Europe/Brussels (see vite.config.ts).
const iso = ({ instant }: PlannedTime): string => instant.toISOString();
const at = (time: string, tz: TimeZoneMode): PlannedTime => plannedAt(new Date(time), tz);
function typed(value: string, tz: TimeZoneMode): PlannedTime {
  const planned = plannedFromInput(value, tz);
  if (planned === null) throw new Error(`"${value}" is not a date and time`);
  return planned;
}

describe('stepDays', () => {
  it('moves by whole days in either direction, and keeps the seconds', () => {
    const start = '2026-12-24T18:00:07Z';
    expect(iso(stepDays(at(start, 'utc'), 1, 'utc'))).toBe('2026-12-25T18:00:07.000Z');
    expect(iso(stepDays(at(start, 'utc'), -1, 'utc'))).toBe('2026-12-23T18:00:07.000Z');
    expect(iso(stepDays(at(start, 'local'), 7, 'local'))).toBe('2026-12-31T18:00:07.000Z');
    expect(iso(stepDays(at(start, 'utc'), 8, 'utc'))).toBe('2027-01-01T18:00:07.000Z');
  });

  it('does not change its argument', () => {
    const start = at('2026-12-24T18:00:00Z', 'utc');
    stepDays(start, 1, 'utc');
    expect(iso(start)).toBe('2026-12-24T18:00:00.000Z');
  });

  it('keeps the local clock time across a daylight-saving change, and UTC time in UTC mode', () => {
    // Clocks go forward in Brussels on 29 March 2026: 20:00 CET is 19:00 UTC, 20:00 CEST 18:00 UTC.
    const before = '2026-03-28T19:00:00Z';
    expect(iso(stepDays(at(before, 'local'), 1, 'local'))).toBe('2026-03-29T18:00:00.000Z');
    expect(iso(stepDays(at(before, 'utc'), 1, 'utc'))).toBe('2026-03-29T19:00:00.000Z');
  });

  it.each([1, -1])('returns to the chosen hour after a night that does not have it (steps of %d)', (days) => {
    const start = typed(days > 0 ? '2026-03-28T02:30' : '2026-03-30T02:30', 'local');
    const skipped = stepDays(start, days, 'local');
    // 02:30 does not exist on 29 March: an hour later, 03:30 CEST.
    expect(iso(skipped)).toBe('2026-03-29T01:30:00.000Z');
    const next = stepDays(skipped, days, 'local');
    expect(iso(next)).toBe(days > 0 ? '2026-03-30T00:30:00.000Z' : '2026-03-28T01:30:00.000Z');
  });

  it('remembers an hour typed for the very night that does not have it', () => {
    const skipped = typed('2026-03-29T02:30', 'local');
    expect(iso(skipped)).toBe('2026-03-29T01:30:00.000Z');
    expect(iso(stepDays(skipped, 1, 'local'))).toBe('2026-03-30T00:30:00.000Z');
  });

  it('goes by the clock of the zone in use after a change of zone', () => {
    const skipped = typed('2026-03-29T02:30', 'local');
    expect(iso(stepDays(skipped, 1, 'utc'))).toBe('2026-03-30T01:30:00.000Z');
  });

  it('clamps to the range the picker accepts', () => {
    expect(iso(stepDays(at('2049-12-28T12:00:00Z', 'utc'), 7, 'utc'))).toBe('2049-12-30T23:59:00.000Z');
    expect(iso(stepDays(at('1800-01-02T06:00:00Z', 'utc'), -1, 'utc'))).toBe('1800-01-02T00:00:00.000Z');
  });
});

describe('plannedFromInput', () => {
  it('gives null for what is not a date and time', () => {
    expect(plannedFromInput('', 'local')).toBeNull();
    expect(plannedFromInput('2026-02-31T10:00', 'utc')).toBeNull();
  });

  it('takes a local time that comes twice as the first; UTC reaches both', () => {
    // On 25 October 2026 the clock goes from 03:00 CEST back to 02:00 CET at 01:00 UTC.
    expect(iso(typed('2026-10-25T02:30', 'local'))).toBe('2026-10-25T00:30:00.000Z');
    expect(iso(typed('2026-10-25T00:30', 'utc'))).toBe('2026-10-25T00:30:00.000Z');
    expect(iso(typed('2026-10-25T01:30', 'utc'))).toBe('2026-10-25T01:30:00.000Z');
  });
});

describe('comesTwice', () => {
  it.each([
    ['2026-10-24T23:59:00Z', false], // 01:59 CEST
    ['2026-10-25T00:00:00Z', true], // 02:00 CEST
    ['2026-10-25T00:59:00Z', true], // 02:59 CEST
    ['2026-10-25T01:00:00Z', false], // 02:00 CET, the second time
    ['2026-10-25T02:00:00Z', false], // 03:00 CET
    ['2026-03-29T00:30:00Z', false], // 01:30 CET, before the hour that is skipped
    ['2026-12-24T18:00:00Z', false],
  ])('%s: %j', (time, expected) => {
    expect(comesTwice(new Date(time), 'local')).toBe(expected);
    expect(comesTwice(new Date(time), 'utc')).toBe(false);
  });
});

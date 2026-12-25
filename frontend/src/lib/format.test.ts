import { describe, expect, it } from 'vitest';
import {
  dayKey,
  formatClock,
  formatClockSeconds,
  formatDec,
  formatLst,
  formatLstSeconds,
  fromDateTimeInputValue,
  toInstant,
  toDateTimeInputValue,
} from './format';

const NOW = '2026-12-24T18:00:00Z';

describe('angles', () => {
  it('formats declination as signed d m s', () => {
    expect(formatDec(58.815)).toBe('+58° 48′ 54″');
    expect(formatDec(-5.391)).toBe('\u221205° 23′ 28″');
    expect(formatDec(-0.0001)).toBe('+00° 00′ 00″');
    expect(formatDec(undefined)).toBe('\u2014');
  });

  it('formats sidereal time to the minute, wrapping at 24 h', () => {
    expect(formatLst(14.5333)).toBe('14:32');
    expect(formatLst(23.9999)).toBe('00:00');
    expect(formatLst(undefined)).toBe('\u2014');
    expect(formatLstSeconds(14.5333)).toBe('14:31:59');
    expect(formatLstSeconds(0)).toBe('00:00:00');
    expect(formatLstSeconds(23.99999)).toBe('23:59:59');
    expect(formatLstSeconds(24)).toBe('00:00:00');
    expect(formatLstSeconds(-1)).toBe('23:00:00');
    expect(formatLstSeconds(null)).toBe('\u2014');
  });
});

describe('times', () => {
  it('writes instants without fractional seconds', () => {
    expect(toInstant(new Date('2026-12-24T18:30:00.123Z'))).toBe('2026-12-24T18:30:00Z');
  });

  it('formats clock times in UTC, the test zone, or an explicit zone', () => {
    expect(formatClock(NOW, 'utc')).toBe('18:00');
    expect(formatClock(NOW, 'local')).toBe('19:00');
    expect(formatClock(NOW, 'local', 'America/New_York')).toBe('13:00');
    expect(formatClock(null, 'utc')).toBe('\u2014');
    expect(formatClock('not a date', 'utc')).toBe('\u2014');
  });

  it('computes day keys per zone', () => {
    expect(dayKey('2026-12-24T23:30:00Z', 'utc')).toBe('2026-12-24');
    expect(dayKey('2026-12-24T23:30:00Z', 'local')).toBe('2026-12-25');
  });

  it('round-trips datetime-local values in both zones', () => {
    const date = new Date(NOW);
    expect(toDateTimeInputValue(date, 'utc')).toBe('2026-12-24T18:00');
    expect(toDateTimeInputValue(date, 'local')).toBe('2026-12-24T19:00');
    expect(fromDateTimeInputValue('2026-12-24T18:00', 'utc')?.toISOString()).toBe('2026-12-24T18:00:00.000Z');
    expect(fromDateTimeInputValue('2026-12-24T19:00', 'local')?.toISOString()).toBe('2026-12-24T18:00:00.000Z');
    expect(fromDateTimeInputValue('2026-12-24T19:00:30', 'utc')?.toISOString()).toBe('2026-12-24T19:00:30.000Z');
    expect(fromDateTimeInputValue('', 'utc')).toBeNull();
    expect(fromDateTimeInputValue('24/12/2026', 'local')).toBeNull();
  });

  it.each([
    '2026-02-30T10:00',
    '2026-13-01T10:00',
    '2026-12-24T24:30',
    '2026-12-24T10:60',
    'x2026-12-24T10:00',
    '2026-12-24T10:00Z',
    '2026-12-24T10:00 or so',
  ])('refuses %j instead of making another time of it', (value) => {
    expect(fromDateTimeInputValue(value, 'utc')).toBeNull();
    expect(fromDateTimeInputValue(value, 'local')).toBeNull();
  });
});

describe('formatClockSeconds', () => {
  it('shows the second in the chosen zone', () => {
    const at = new Date('2026-12-24T18:00:07Z');
    expect(formatClockSeconds(at, 'utc')).toBe('18:00:07');
    expect(formatClockSeconds(at, 'local', 'Europe/Brussels')).toBe('19:00:07');
    expect(formatClockSeconds(new Date(Number.NaN), 'utc')).toBe('\u2014');
  });
});

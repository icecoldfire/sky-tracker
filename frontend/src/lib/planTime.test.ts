import { describe, expect, it } from 'vitest';
import { stepDays } from './planTime';

// Tests run in Europe/Brussels (see vite.config.ts).
const iso = (date: Date): string => date.toISOString();

describe('stepDays', () => {
  it('moves by whole days in either direction', () => {
    const start = new Date('2026-12-24T18:00:00Z');
    expect(iso(stepDays(start, 1, 'utc'))).toBe('2026-12-25T18:00:00.000Z');
    expect(iso(stepDays(start, -1, 'utc'))).toBe('2026-12-23T18:00:00.000Z');
    expect(iso(stepDays(start, 7, 'local'))).toBe('2026-12-31T18:00:00.000Z');
    expect(iso(stepDays(start, 8, 'utc'))).toBe('2027-01-01T18:00:00.000Z');
  });

  it('does not change its argument', () => {
    const start = new Date('2026-12-24T18:00:00Z');
    stepDays(start, 1, 'utc');
    expect(iso(start)).toBe('2026-12-24T18:00:00.000Z');
  });

  it('keeps the local clock time across a daylight-saving change, and UTC time in UTC mode', () => {
    // Clocks go forward in Brussels on 29 March 2026: 20:00 CET is 19:00 UTC, 20:00 CEST 18:00 UTC.
    const before = new Date('2026-03-28T19:00:00Z');
    expect(iso(stepDays(before, 1, 'local'))).toBe('2026-03-29T18:00:00.000Z');
    expect(iso(stepDays(before, 1, 'utc'))).toBe('2026-03-29T19:00:00.000Z');
  });

  it('clamps to the range the picker accepts', () => {
    expect(iso(stepDays(new Date('2049-12-28T12:00:00Z'), 7, 'utc'))).toBe('2049-12-30T23:59:00.000Z');
    expect(iso(stepDays(new Date('1800-01-02T06:00:00Z'), -1, 'utc'))).toBe('1800-01-02T00:00:00.000Z');
  });
});

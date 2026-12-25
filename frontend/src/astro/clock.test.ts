import { describe, expect, it } from 'vitest';
import { dateFromJd, formatJd } from './clock';
import { julianDay } from './testUtil';
import { J2000, MS_PER_SECOND, SECONDS_PER_DAY, jdFromUnixSeconds } from './time';

describe('clock', () => {
  it('round-trips', () => {
    const time = new Date('2026-12-24T18:30:00Z');
    const jd = jdFromUnixSeconds(time.getTime() / MS_PER_SECOND);
    expect(Math.abs(jd - julianDay(2026, 12, 24.0 + 18.5 / 24.0))).toBeLessThan(1e-9);
    expect(dateFromJd(jd)).toEqual(time);
    expect(formatJd(jd)).toBe('2026-12-24T18:30:00Z');
  });

  it('formats known epochs and rounds to the second', () => {
    expect(formatJd(J2000)).toBe('2000-01-01T12:00:00Z');
    // Before the Unix epoch.
    expect(formatJd(julianDay(1957, 10, 4.81))).toBe('1957-10-04T19:26:24Z');
    // 0.4 s rounds down, 0.6 s rounds up.
    const second = 1.0 / SECONDS_PER_DAY;
    expect(formatJd(J2000 + 0.4 * second)).toBe('2000-01-01T12:00:00Z');
    expect(formatJd(J2000 + 0.6 * second)).toBe('2000-01-01T12:00:01Z');
    expect(formatJd(Number.NaN)).toBeNull();
    expect(formatJd(1e300)).toBeNull();
  });

  it('rounds half a second away from zero on both sides of the Unix epoch', () => {
    // 2440587.5 + k/172800 is exact in double precision for small k: half seconds.
    const halfSecond = 0.5 / SECONDS_PER_DAY;
    const epoch = 2_440_587.5;
    expect(formatJd(epoch + halfSecond)).toBe('1970-01-01T00:00:01Z');
    // Math.round would give -0 → 00:00:00 here; away from zero it is -1.
    expect(formatJd(epoch - halfSecond)).toBe('1969-12-31T23:59:59Z');
    expect(formatJd(epoch - 3 * halfSecond)).toBe('1969-12-31T23:59:58Z');
  });

  it('does not represent years that need more than four digits', () => {
    expect(formatJd(julianDay(9999, 12, 31.5))).toBe('9999-12-31T12:00:00Z');
    expect(formatJd(julianDay(10_000, 1, 1.5))).toBeNull();
    expect(formatJd(julianDay(0, 1, 1.5))).toBe('0000-01-01T12:00:00Z');
    expect(formatJd(julianDay(-1, 12, 31.5))).toBeNull();
    expect(formatJd(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

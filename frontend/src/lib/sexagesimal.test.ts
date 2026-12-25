import { describe, expect, it } from 'vitest';
import { parseDec, parseRa } from './sexagesimal';
import type { ParseResult } from './sexagesimal';

function value(result: ParseResult): number {
  if (!result.ok) throw new Error(`expected a value, got error: ${result.error.code}`);
  return result.value;
}

describe('parseRa', () => {
  it('reads a single plain number as decimal degrees', () => {
    expect(value(parseRa('350.85'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa(' 0 '))).toBe(0);
  });

  it('reads two or three fields as sexagesimal hours', () => {
    expect(value(parseRa('23 23 24'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa('23:23:24.0'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa('23h23m24s'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa('13 31'))).toBeCloseTo(202.75, 10);
  });

  it('honours explicit units', () => {
    expect(value(parseRa('12h'))).toBe(180);
    expect(value(parseRa('12d 30m'))).toBeCloseTo(12.5, 10);
    expect(value(parseRa('12h 30s'))).toBeCloseTo(180.125, 10);
    expect(value(parseRa('23u 23m 24s'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa('23H23M24S'))).toBeCloseTo(350.85, 10);
  });

  it('takes a decimal comma like a decimal point', () => {
    expect(value(parseRa('350,85'))).toBeCloseTo(350.85, 10);
    expect(value(parseRa('23 23 24,5'))).toBe(value(parseRa('23 23 24.5')));
    expect(value(parseRa('23h23m24,5s'))).toBe(value(parseRa('23h23m24.5s')));
  });

  it.each(['', '   ', 'abc', '-10', '360', '24 00 00', '12 60 00', '12 30 61', '1 2 3 4', '12.5 30'])(
    'rejects %j',
    (input) => {
      expect(parseRa(input).ok).toBe(false);
    },
  );

  it.each(['23m', '24s', '5s 3h', '10m 3h', '3h 5s 10m', '3h 4h', '3h 10m 20m', '12:', ':30', '12::30', '1,2,3'])(
    'refuses %j: the parts must come in order, from the hours on',
    (input) => {
      expect(parseRa(input)).toEqual({ ok: false, error: { code: 'ra_format' } });
    },
  );

  it('says what is wrong', () => {
    const errorOf = (input: string) => {
      const result = parseRa(input);
      return result.ok ? null : result.error.code;
    };
    expect(errorOf('')).toBe('ra_required');
    expect(errorOf('-10')).toBe('ra_negative');
    expect(errorOf('12 60 00')).toBe('ra_minutes');
    expect(errorOf('24 00 00')).toBe('ra_hours_range');
    expect(errorOf('360')).toBe('ra_degrees_range');
  });
});

describe('parseDec', () => {
  it('reads decimal degrees', () => {
    expect(value(parseDec('58.8'))).toBeCloseTo(58.8, 10);
    expect(value(parseDec('-5.39'))).toBeCloseTo(-5.39, 10);
    expect(value(parseDec('90'))).toBe(90);
  });

  it('reads signed sexagesimal degrees with various separators', () => {
    expect(value(parseDec('+58 48 54'))).toBeCloseTo(58.815, 10);
    expect(value(parseDec('-05° 23′ 28″'))).toBeCloseTo(-(5 + 23 / 60 + 28 / 3600), 10);
    expect(value(parseDec('\u22125:23:28'))).toBeCloseTo(-(5 + 23 / 60 + 28 / 3600), 10);
    expect(value(parseDec('30d 30m 33s'))).toBeCloseTo(30 + 30 / 60 + 33 / 3600, 10);
  });

  it('keeps the sign when the degrees field is zero', () => {
    expect(value(parseDec('-00 30 00'))).toBe(-0.5);
    expect(Object.is(value(parseDec('-0')), 0)).toBe(true);
  });

  it.each(['', 'north', '91', '-90 00 01', '45 61', '45 30 60', '+-5', '1 2 3 4'])('rejects %j', (input) => {
    expect(parseDec(input).ok).toBe(false);
  });

  it('takes a decimal comma like a decimal point', () => {
    expect(value(parseDec('\u22125,39'))).toBeCloseTo(-5.39, 10);
    expect(value(parseDec('+58 48 54,5'))).toBe(value(parseDec('+58 48 54.5')));
  });

  it.each(['30m', '5″ 3°', '12h', '3u 5m'])('refuses %j, which is no angle from the whole degrees on', (input) => {
    expect(parseDec(input)).toEqual({ ok: false, error: { code: 'dec_format' } });
  });

  it('says what is wrong', () => {
    expect(parseDec('')).toEqual({ ok: false, error: { code: 'dec_required' } });
    expect(parseDec('45 61')).toEqual({ ok: false, error: { code: 'dec_minutes' } });
    expect(parseDec('91')).toEqual({ ok: false, error: { code: 'dec_range' } });
  });
});

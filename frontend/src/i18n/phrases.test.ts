import { describe, expect, it } from 'vitest';
import type { Beam } from '../lib/beamSchedule';
import { formatClock } from '../lib/format';
import { makePass } from '../test/fixtures';
import { i18nFor } from './i18n';
import { beamOffsetText, beamSummary, crossingText, passSpanText } from './phrases';

const en = i18nFor('en');
const nl = i18nFor('nl');
const clock = (value: string | number): string => formatClock(value, 'utc');
const beam = (direction: 'south' | 'north'): Beam => ({
  pointing: { elevationDeg: 60, direction, beamWidthDeg: 5 },
  latDeg: 51.2,
});

describe('phrases', () => {
  it('signs the offset from the beam centre', () => {
    expect([1.23, -0.6, 0.01].map((offset) => beamOffsetText(offset, en))).toEqual(['+1.2°', '\u22120.6°', '0.0°']);
    expect(beamOffsetText(1.23, nl)).toBe('+1,2°');
  });

  it('gives the time in the beam, says when a source stays there, and nothing for a miss', () => {
    const entryMs = Date.parse('2026-12-24T20:50:00Z');
    const exitMs = Date.parse('2026-12-24T21:10:00Z');
    expect(crossingText({ kind: 'crossing', offsetDeg: 0, entryMs, exitMs }, clock, en)).toBe('20:50 \u2013 21:10');
    expect(crossingText({ kind: 'stays', offsetDeg: 0 }, clock, en)).toBe('stays in the beam');
    expect(crossingText({ kind: 'stays', offsetDeg: 0 }, clock, nl)).toBe('blijft in de bundel');
    expect(crossingText({ kind: 'miss', offsetDeg: 9 }, clock, en)).toBeNull();
  });

  it('describes a pointing in one line', () => {
    expect(beamSummary(beam('south'), en)).toBe('dishes at 60.0° south (declination +21.2°), beam 5.0°');
    expect(beamSummary(beam('north'), en)).toBe('dishes at 60.0° north (declination +81.2°), beam 5.0°');
    expect(beamSummary(beam('south'), nl)).toBe('schotels op 60,0° naar het zuiden (declinatie +21,2°), bundel 5,0°');
  });

  it.each([
    [false, false, '19:00 \u2013 23:00', '19:00 \u2013 23:00'],
    [true, false, 'until 23:00', 'tot 23:00'],
    [false, true, 'from 19:00', 'vanaf 19:00'],
    [true, true, 'always up', 'altijd boven'],
  ])('words a pass that begins before the window: %j, and ends after it: %j', (before, after, english, dutch) => {
    const pass = makePass({}, { starts_before_window: before, ends_after_window: after });
    expect(passSpanText(pass, clock, en)).toBe(english);
    expect(passSpanText(pass, clock, nl)).toBe(dutch);
  });
});

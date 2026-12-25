import { describe, expect, it } from 'vitest';
import type { Beam } from '../lib/beamSchedule';
import { formatClock } from '../lib/format';
import { makePass, makeWindowCulmination } from '../test/fixtures';
import { i18nFor } from './i18n';
import { beamNotes, beamOffsetText, beamSummary, crossingText, passSpanText, windowNotes } from './phrases';

const en = i18nFor('en');
const nl = i18nFor('nl');
const clock = (value: string): string => formatClock(value, 'utc');
const beam = (direction: 'south' | 'north'): Beam => ({
  pointing: { elevationDeg: 60, direction, beamWidthDeg: 5 },
  latDeg: 51.2,
});

describe('phrases', () => {
  it.each([
    [1.23, 'higher', '1.2° higher', '1,2° hoger'],
    [0.6, 'lower', '0.6° lower', '0,6° lager'],
    [4, 'across_zenith', '4.0° across the zenith', '4,0° voorbij het zenit'],
    [0.04, 'higher', '0.0°', '0,0°'],
  ] as const)('words an offset of %f from the beam centre, %s', (offset_deg, offset_direction, english, dutch) => {
    expect(beamOffsetText({ offset_deg, offset_direction }, en)).toBe(english);
    expect(beamOffsetText({ offset_deg, offset_direction }, nl)).toBe(dutch);
  });

  it('remarks on a crossing below the minimum altitude and on one the window cuts off', () => {
    const below = makeWindowCulmination({}, { below_min_alt: true });
    expect([beamNotes(below, en), beamNotes(below, nl)]).toEqual([
      ['below your minimum altitude'],
      ['onder je minimumhoogte'],
    ]);
    expect(windowNotes(below, en)).toEqual([]);
    const cut = makeWindowCulmination({}, { starts_before_window: true, ends_after_window: true });
    expect(beamNotes(cut, en)).toEqual(['began before the window', 'continues beyond the window']);
    expect(beamNotes(cut, nl)).toEqual(['begon vóór het tijdvenster', 'loopt door na het tijdvenster']);
    expect(beamNotes(makeWindowCulmination(), en)).toEqual([]);
  });

  it('remarks nothing of the kind on a source that stays in the beam or misses it', () => {
    const both = { starts_before_window: true, ends_after_window: true };
    expect(beamNotes(makeWindowCulmination({}, { ...both, crossing: { kind: 'stays' } }), en)).toEqual([]);
    expect(beamNotes(makeWindowCulmination({}, { below_min_alt: true, crossing: { kind: 'miss' } }), en)).toEqual([]);
  });

  it('gives the time in the beam, says when a source stays there, and nothing for a miss', () => {
    const crossing = { kind: 'crossing', entry: '2026-12-24T20:50:00Z', exit: '2026-12-24T21:10:00Z' } as const;
    expect(crossingText(crossing, clock, en)).toBe('20:50 \u2013 21:10');
    expect(crossingText({ kind: 'stays' }, clock, en)).toBe('stays in the beam');
    expect(crossingText({ kind: 'stays' }, clock, nl)).toBe('blijft in de bundel');
    expect(crossingText({ kind: 'miss' }, clock, en)).toBeNull();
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
    [true, true, 'always up', 'altijd boven de minimumhoogte'],
  ])('words a pass that begins before the window: %j, and ends after it: %j', (before, after, english, dutch) => {
    const pass = makePass({}, { starts_before_window: before, ends_after_window: after });
    expect(passSpanText(pass, clock, en)).toBe(english);
    expect(passSpanText(pass, clock, nl)).toBe(dutch);
  });
});

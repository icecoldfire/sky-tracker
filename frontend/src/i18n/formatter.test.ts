import { describe, expect, it } from 'vitest';
import { i18nFor } from './i18n';

const en = i18nFor('en').format;
const nl = i18nFor('nl').format;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NBSP = /[\u00a0\u202f]/g;
const EVENING = '2026-12-24T18:42:00Z';

describe('numbers and angles', () => {
  it('writes the decimal mark of the language, without grouping in fields', () => {
    expect([en.fixed(4.58146, 4), nl.fixed(4.58146, 4)]).toEqual(['4.5815', '4,5815']);
    expect([en.fixed(1420.4, 1), nl.fixed(1420.4, 1)]).toEqual(['1420.4', '1420,4']);
  });

  it('writes degrees with a real minus sign', () => {
    expect([en.deg(62.14), nl.deg(62.14)]).toEqual(['62.1°', '62,1°']);
    expect([en.deg(-4), nl.deg(-4)]).toEqual(['\u22124.0°', '\u22124,0°']);
    expect(en.deg(20, 0)).toBe('20°');
  });

  it('marks positive values on request, and gives what rounds to zero no sign', () => {
    expect([en.deg(1.24, 1, true), nl.deg(1.24, 1, true)]).toEqual(['+1.2°', '+1,2°']);
    expect(en.deg(-0.04)).toBe('0.0°');
    expect(en.deg(-0.04, 1, true)).toBe('0.0°');
    expect(en.deg(0.04, 1, true)).toBe('0.0°');
  });

  it('shows a dash for what is not there', () => {
    for (const nothing of [null, undefined, Number.NaN]) {
      expect(en.deg(nothing)).toBe('\u2014');
      expect(en.ra(nothing)).toBe('\u2014');
      expect(en.flux(nothing)).toBe('\u2014');
    }
  });

  it('writes right ascension in hours, minutes and seconds, carried and within one turn', () => {
    expect([en.ra(350.85), nl.ra(350.85)]).toEqual(['23h 23m 24.0s', '23u 23m 24,0s']);
    expect(en.ra(15.0208)).toBe('01h 00m 05.0s');
    expect(en.ra(359.999999)).toBe('00h 00m 00.0s');
    expect(en.ra(-15)).toBe('23h 00m 00.0s');
  });

  it('gives a flux as many decimals as its size deserves', () => {
    expect([1700, 45.4, 8.62, 0.2].map(en.flux)).toEqual(['1,700 Jy', '45 Jy', '8.6 Jy', '0.20 Jy']);
    expect([1700, 45.4, 8.62, 0.2].map(nl.flux)).toEqual(['1.700 Jy', '45 Jy', '8,6 Jy', '0,20 Jy']);
  });

  it('writes a place with its hemispheres', () => {
    expect(en.latLon(51.190437, 4.581456)).toBe('51.190° N, 4.581° E');
    expect(nl.latLon(51.190437, 4.581456)).toBe('51,190° NB, 4,581° OL');
    expect(en.latLon(-33.5, -70.6)).toBe('33.500° S, 70.600° W');
    expect(nl.latLon(-33.5, -70.6)).toBe('33,500° ZB, 70,600° WL');
  });

  it('names the nearest point of the compass, all the way round', () => {
    const azimuths = [0, 45, 90, 135, 180, 225, 270, 315, 350, -90];
    expect(azimuths.map(en.compass)).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'W']);
    expect(azimuths.map(nl.compass)).toEqual(['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW', 'N', 'W']);
    expect([en.culminationSide(180), nl.culminationSide(180), nl.culminationSide(0)]).toEqual(['S', 'Z', 'N']);
  });
});

describe('durations', () => {
  it.each([
    [0, '<1m', '<1m'],
    [14 * MINUTE, '14m', '14m'],
    [2 * HOUR + 4 * MINUTE, '2h 04m', '2u 04m'],
    [-(2 * HOUR + 14 * MINUTE), '2h 14m', '2u 14m'],
    [59.6 * MINUTE, '1h 00m', '1u 00m'],
    [3 * DAY + 4 * HOUR, '3d 4h', '3d 4u'],
    [2 * DAY, '2d', '2d'],
    [Number.NaN, '\u2014', '\u2014'],
  ])('%d ms', (ms, english, dutch) => {
    expect([en.duration(ms), nl.duration(ms)]).toEqual([english, dutch]);
  });

  it('names a window in hours, a long one in days', () => {
    expect([24, 72, 168].map(en.windowLength)).toEqual(['24 h', '72 h', '7 d']);
    expect([24, 72, 168].map(nl.windowLength)).toEqual(['24 u', '72 u', '7 d']);
  });

  it('says how long until or since the transit, by the exact time when that is known', () => {
    // An hour angle of 15° is an hour of sidereal time, ten seconds short of a clock hour.
    expect(en.transitPhrase(-30)).toBe('transit in 2h 00m');
    expect(en.transitPhrase(-30, EVENING, '2026-12-24T20:56:00Z')).toBe('transit in 2h 14m');
    expect(en.transitPhrase(15.8)).toBe('transited 1h 03m ago');
    expect(en.transitPhrase(0.05)).toBe('at transit');
    expect(nl.transitPhrase(-30)).toBe('doorgang over 2u 00m');
    expect(nl.transitPhrase(15.8)).toBe('doorgang 1u 03m geleden');
    expect(nl.transitPhrase(0)).toBe('gaat nu door de meridiaan');
  });

  it('goes by the hour angle when the next transit given lies in the past', () => {
    expect(en.transitPhrase(-30, EVENING, '2026-12-24T10:00:00Z')).toBe('transit in 2h 00m');
  });
});

describe('dates and times', () => {
  const plain = (text: string) => text.replace(NBSP, ' ');

  it('writes days and months in the language, on a 24-hour clock', () => {
    expect(en.day(EVENING, 'local')).toBe('Thu 24 Dec');
    expect(plain(nl.day(EVENING, 'local'))).toBe('do 24 dec');
    expect(en.dateTime(EVENING, 'local')).toBe('Thu 24 Dec 19:42');
    expect(plain(nl.dateTime(EVENING, 'utc'))).toBe('do 24 dec 18:42');
    expect(en.fullDateTime(EVENING, 'local')).toBe('Thu 24 Dec 2026 19:42');
    expect(plain(nl.fullDateTime('2026-03-01T23:30:00Z', 'local'))).toBe('ma 2 mrt 2026 00:30');
  });

  it('names the day only for a time on another day than the reference', () => {
    expect(en.clockRelative('2026-12-24T20:00:00Z', EVENING, 'local')).toBe('21:00');
    expect(en.clockRelative('2026-12-24T23:10:00Z', EVENING, 'local')).toBe('Fri 00:10');
    expect(en.clockRelative('2026-12-24T23:10:00Z', EVENING, 'utc')).toBe('23:10');
    expect(nl.clockRelative('2026-12-24T23:10:00Z', EVENING, 'local')).toBe('vr 00:10');
    expect(en.clockRelative(null, EVENING, 'utc')).toBe('\u2014');
  });

  it('shows a dash for a time that is not one', () => {
    for (const write of [en.day, en.dateTime, en.fullDateTime]) expect(write('soon', 'utc')).toBe('\u2014');
    expect(en.clockRelative('soon', EVENING, 'utc')).toBe('\u2014');
  });

  it('names the zone that applies at the instant', () => {
    const [winter, summer] = [new Date('2026-12-24T12:00:00Z'), new Date('2026-06-24T12:00:00Z')];
    for (const format of [en, nl]) {
      expect(format.zone('utc', winter)).toBe('UTC');
      expect(format.zone('local', winter)).toBe('CET');
      expect(format.zone('local', summer)).toBe('CEST');
    }
  });
});

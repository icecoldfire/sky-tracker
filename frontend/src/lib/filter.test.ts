import { describe, expect, it } from 'vitest';
import { i18nFor } from '../i18n/i18n';
import { makeObject, makePass, makePosition, makeWindowCulmination } from '../test/fixtures';
import {
  DEFAULT_FILTERS,
  filterCulminations,
  filterPasses,
  filterPositions,
  filtersActive,
  matchesObject,
  nextRiseSetEvent,
  normalizeText,
  shortName,
  sortPositions,
} from './filter';
import type { SortText } from './filter';
import type { Language } from '../i18n/locales';

const casA = makePosition({}, { alt_deg: 60, az_deg: 10, hour_angle_deg: -20, transit_alt_deg: 82 });
const virA = makePosition(
  { id: 'vir-a', name: 'Virgo A', aliases: ['M 87', '3C 274'], kind: 'radio_galaxy', flux_jy_1400: 210 },
  { alt_deg: 20, az_deg: 200, hour_angle_deg: 40, transit_alt_deg: 51, next_transit: '2026-12-25T06:00:00Z', is_up: false },
);
const sun = makePosition(
  { id: 'sun', name: 'Sun', aliases: [], kind: 'sun', flux_jy_1400: null, source: 'solar_system' },
  { alt_deg: -30, az_deg: 300, hour_angle_deg: 120, transit_alt_deg: 15, visibility: 'never', next_rise: null, next_set: null, is_up: false },
);
const all = [casA, virA, sun];
/** How a page in `language` orders the table. */
const sortTextOf = (language: Language): SortText => {
  const { locale, t } = i18nFor(language);
  return { locale, kindLabel: (kind) => t(`kinds.${kind}`) };
};
const IN_ENGLISH = sortTextOf('en');
const ids = (positions: readonly { object: { id: string } }[]) => positions.map((p) => p.object.id);

describe('text matching', () => {
  it('ignores case, spaces, punctuation and diacritics', () => {
    expect(normalizeText(' Cas-A ')).toBe('casa');
    expect(normalizeText('Céphée')).toBe('cephee');
  });

  it('keeps the letters and digits of every script', () => {
    expect(normalizeText('α Cen')).toBe('αcen');
    expect(normalizeText('Кассиопея А')).toBe('кассиопеяа');
    expect(normalizeText('PSR B0329+54')).toBe('psrb0329+54');
  });

  it('finds an object by a name in another script', () => {
    const custom = makeObject({ name: 'Кассиопея', aliases: [], source: 'custom' });
    expect(matchesObject(custom, { ...DEFAULT_FILTERS, query: 'кассио' })).toBe(true);
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: 'кассио' })).toBe(false);
  });

  it.each(['-', '...', '(?)'])('matches nothing with %j, which is part of no name', (query) => {
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query })).toBe(false);
  });

  it('matches everything with an empty query or only spaces', () => {
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: '' })).toBe(true);
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: '  ' })).toBe(true);
  });

  it.each(['zon', 'sun'])('finds the Sun by its name in either language: %s', (query) => {
    expect(matchesObject(sun.object, { ...DEFAULT_FILTERS, query })).toBe(true);
  });

  it('searches the name and every alias', () => {
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: 'cas a' })).toBe(true);
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: '3c461' })).toBe(true);
    expect(matchesObject(makeObject(), { ...DEFAULT_FILTERS, query: 'virgo' })).toBe(false);
  });
});

describe('filterPositions', () => {
  it('passes everything through by default', () => {
    expect(filtersActive(DEFAULT_FILTERS)).toBe(false);
    expect(filterPositions(all, DEFAULT_FILTERS)).toHaveLength(3);
  });

  it('filters by text', () => {
    expect(ids(filterPositions(all, { ...DEFAULT_FILTERS, query: 'm87' }))).toEqual(['vir-a']);
  });

  it('filters by any of the selected kinds', () => {
    const f = { ...DEFAULT_FILTERS, kinds: ['sun' as const, 'radio_galaxy' as const] };
    expect(filtersActive(f)).toBe(true);
    expect(ids(filterPositions(all, f))).toEqual(['vir-a', 'sun']);
  });

  it('keeps only objects that can reach the minimum altitude', () => {
    expect(ids(filterPositions(all, { ...DEFAULT_FILTERS, reachableOnly: true }))).toEqual(['cas-a', 'vir-a']);
  });

  it('applies a minimum flux and drops objects of unknown flux', () => {
    expect(ids(filterPositions(all, { ...DEFAULT_FILTERS, minFluxJy: 500 }))).toEqual(['cas-a']);
    expect(ids(filterPositions(all, { ...DEFAULT_FILTERS, minFluxJy: 1 }))).toEqual(['cas-a', 'vir-a']);
  });
});

describe('filterPasses', () => {
  it('applies the object filters to passes', () => {
    const passes = [makePass(), makePass({ id: 'vir-a', name: 'Virgo A', aliases: ['M 87'], kind: 'radio_galaxy', flux_jy_1400: 210 })];
    expect(filterPasses(passes, { ...DEFAULT_FILTERS, query: 'virgo' }).map((p) => p.object.id)).toEqual(['vir-a']);
    expect(filterPasses(passes, { ...DEFAULT_FILTERS, minFluxJy: 1000 }).map((p) => p.object.id)).toEqual(['cas-a']);
    expect(filterPasses(passes, { ...DEFAULT_FILTERS, reachableOnly: true })).toHaveLength(2);
  });
});

describe('sortPositions', () => {
  it('sorts numerically in both directions', () => {
    expect(ids(sortPositions(all, { key: 'alt', direction: 'desc' }, IN_ENGLISH))).toEqual(['cas-a', 'vir-a', 'sun']);
    expect(ids(sortPositions(all, { key: 'alt', direction: 'asc' }, IN_ENGLISH))).toEqual(['sun', 'vir-a', 'cas-a']);
    expect(ids(sortPositions(all, { key: 'hour_angle', direction: 'asc' }, IN_ENGLISH))).toEqual(['cas-a', 'vir-a', 'sun']);
    expect(ids(sortPositions(all, { key: 'transit_alt', direction: 'desc' }, IN_ENGLISH))).toEqual(['cas-a', 'vir-a', 'sun']);
  });

  it('sorts names and kinds alphabetically', () => {
    expect(ids(sortPositions(all, { key: 'name', direction: 'asc' }, IN_ENGLISH))).toEqual(['cas-a', 'sun', 'vir-a']);
    expect(ids(sortPositions(all, { key: 'kind', direction: 'desc' }, IN_ENGLISH))).toEqual(['cas-a', 'sun', 'vir-a']);
  });

  it('orders kinds by what they are called in the language in use', () => {
    const quasar = makePosition({ id: 'q', kind: 'quasar' });
    const region = makePosition({ id: 'h', kind: 'hii_region' });
    const galaxy = makePosition({ id: 'g', kind: 'galaxy' });
    const other = makePosition({ id: 'o', kind: 'other' });
    const order = { key: 'kind', direction: 'asc' } as const;
    // Galaxy, H II region, Other, Quasar; H II-gebied, Overige, Quasar, Sterrenstelsel.
    expect(ids(sortPositions([quasar, region, galaxy, other], order, IN_ENGLISH))).toEqual(['g', 'h', 'o', 'q']);
    expect(ids(sortPositions([quasar, region, galaxy, other], order, sortTextOf('nl')))).toEqual(['h', 'o', 'q', 'g']);
  });

  it('sorts by time', () => {
    expect(ids(sortPositions(all, { key: 'next_transit', direction: 'desc' }, IN_ENGLISH))[0]).toBe('vir-a');
  });

  it('keeps unknown values last in both directions', () => {
    expect(ids(sortPositions(all, { key: 'flux', direction: 'desc' }, IN_ENGLISH))).toEqual(['cas-a', 'vir-a', 'sun']);
    expect(ids(sortPositions(all, { key: 'flux', direction: 'asc' }, IN_ENGLISH))).toEqual(['vir-a', 'cas-a', 'sun']);
    expect(ids(sortPositions(all, { key: 'rise_set', direction: 'asc' }, IN_ENGLISH)).at(-1)).toBe('sun');
  });

  it('does not mutate its input', () => {
    const input = [...all];
    sortPositions(input, { key: 'alt', direction: 'asc' }, IN_ENGLISH);
    expect(input).toEqual(all);
  });
});

describe('nextRiseSetEvent', () => {
  it('is the next set for an object that is up, the next rise otherwise', () => {
    expect(nextRiseSetEvent(casA)).toEqual({ type: 'set', time: '2026-12-25T02:00:00Z' });
    expect(nextRiseSetEvent(virA)).toEqual({ type: 'rise', time: '2026-12-25T10:00:00Z' });
  });

  it('is null for objects that never or always clear the limit, or when the time is missing', () => {
    expect(nextRiseSetEvent(sun)).toBeNull();
    expect(nextRiseSetEvent(makePosition({}, { visibility: 'always', next_rise: null, next_set: null }))).toBeNull();
    expect(nextRiseSetEvent(makePosition({}, { next_set: null }))).toBeNull();
  });
});

describe('shortName', () => {
  it('prefers the shortest of name and aliases', () => {
    expect(shortName(makeObject())).toBe('Cas A');
    expect(shortName(makeObject({ name: 'Sun', aliases: [] }))).toBe('Sun');
  });
});

describe('filterCulminations', () => {
  const culminations = [
    makeWindowCulmination(casA.object),
    makeWindowCulmination(virA.object),
    makeWindowCulmination(sun.object, { below_min_alt: true }),
  ];

  it('keeps the culminations of the objects that are shown, also below the minimum altitude', () => {
    expect(ids(filterCulminations(culminations, all, DEFAULT_FILTERS))).toEqual(['cas-a', 'vir-a', 'sun']);
    expect(ids(filterCulminations(culminations, all, { ...DEFAULT_FILTERS, query: 'virgo' }))).toEqual(['vir-a']);
  });

  it('leaves out objects that never reach the minimum altitude when only those that do are asked for', () => {
    expect(ids(filterCulminations(culminations, all, { ...DEFAULT_FILTERS, reachableOnly: true }))).toEqual(['cas-a', 'vir-a']);
  });
});

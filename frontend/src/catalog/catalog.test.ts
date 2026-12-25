import { describe, expect, it } from 'vitest';
import { angularSeparationDeg } from '../astro/coords';
import { buildCatalog, CatalogError, loadCatalog, parseSexagesimalTriple } from './catalog';
import { DEFAULT_SITE } from './site';
import { slug } from './slug';

const RADIO_SOURCES = 40;
const SOLAR_SYSTEM_BODIES = 9;
const ARCMIN_DEG = 1 / 60;

function rawSource(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'test-a',
    name: 'Test A',
    aliases: [],
    kind: 'quasar',
    ra: '12 30 00',
    dec: '+10 00 00',
    flux_jy_1400: 5,
    ...overrides,
  };
}

function catalogErrorOf(radioSources: unknown): string {
  try {
    buildCatalog(radioSources);
  } catch (e) {
    if (e instanceof CatalogError) return e.message;
    throw e;
  }
  throw new Error('expected a CatalogError');
}

describe('parseSexagesimalTriple', () => {
  it('reads units, minutes and seconds', () => {
    expect(parseSexagesimalTriple('12 30 00')).toBe(12.5);
    expect(parseSexagesimalTriple('+02 03 08.6')).toBeCloseTo(2 + 3 / 60 + 8.6 / 3600, 12);
    expect(parseSexagesimalTriple('  05   34 31.94 ')).toBeCloseTo(5 + 34 / 60 + 31.94 / 3600, 12);
  });

  it('keeps the sign of a value between -1 and 0', () => {
    expect(parseSexagesimalTriple('-00 30 00')).toBe(-0.5);
  });

  it('rejects anything that is not three in-range numeric fields', () => {
    for (const text of [
      '12 30',
      '12 60 00',
      '12 30 60',
      '12 30 00 1',
      'a b c',
      '',
      '12 -30 00',
      '1e1 30 00',
      '--1 0 0',
    ]) {
      expect(parseSexagesimalTriple(text), text).toBeNull();
    }
  });
});

describe('the catalogue that ships with the app', () => {
  const catalog = loadCatalog();
  const builtin = catalog.objects.filter((o) => o.source === 'builtin');
  const solarSystem = catalog.objects.filter((o) => o.source === 'solar_system');

  it('lists the radio sources first, then the solar-system bodies', () => {
    expect(builtin).toHaveLength(RADIO_SOURCES);
    expect(catalog.objects).toHaveLength(RADIO_SOURCES + SOLAR_SYSTEM_BODIES);
    expect(catalog.objects.slice(0, RADIO_SOURCES).every((o) => o.source === 'builtin')).toBe(true);
    expect(solarSystem.map((o) => o.id)).toEqual([
      'sun',
      'moon',
      'mercury',
      'venus',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
    ]);
    expect(solarSystem.map((o) => o.kind)).toEqual(['sun', 'moon', ...Array<string>(7).fill('planet')]);
  });

  it('is well formed', () => {
    for (const object of catalog.objects) {
      expect(object.id, object.name).toBe(slug(object.id));
      expect(object.id).not.toBe('');
      expect(object.name.trim(), object.id).not.toBe('');
      expect(object.flux_jy_1400 === null || object.flux_jy_1400 > 0, object.id).toBe(true);
    }
    for (const object of builtin) {
      expect(object.ra_deg, object.id).not.toBeNull();
      expect(object.dec_deg, object.id).not.toBeNull();
    }
    for (const object of solarSystem) {
      expect([object.ra_deg, object.dec_deg, object.flux_jy_1400], object.id).toEqual([null, null, null]);
      expect(object.aliases).toEqual([]);
    }
  });

  it('has the reference positions to within an arcminute', () => {
    const reference: ReadonlyArray<readonly [string, number, number]> = [
      ['cas-a', 350.8584, 58.8113],
      ['tau-a', 83.6324, 22.0174],
      ['vir-a', 187.7059, 12.3911],
      ['3c-273', 187.2779, 2.0524],
      ['cyg-a', 299.8682, 40.7339],
      ['sgr-a', 266.4168, -29.0078],
      ['3c-353', 260.1174, -0.9796],
    ];
    for (const [id, raDeg, decDeg] of reference) {
      const object = catalog.find(id);
      if (object === undefined || object.ra_deg === null || object.dec_deg === null) {
        throw new Error(`${id} has no position`);
      }
      const catalogued = { raDeg: object.ra_deg, decDeg: object.dec_deg };
      expect(angularSeparationDeg(catalogued, { raDeg, decDeg }), id).toBeLessThan(ARCMIN_DEG);
    }
  });

  it('looks objects up by id', () => {
    expect(catalog.contains('cas-a')).toBe(true);
    expect(catalog.contains('jupiter')).toBe(true);
    expect(catalog.contains('custom-cas-a')).toBe(false);
    expect(catalog.find('jupiter')?.name).toBe('Jupiter');
    expect(catalog.find('Cas A')).toBeUndefined();
  });
});

describe('buildCatalog', () => {
  it('converts right ascension from hours to degrees', () => {
    const object = buildCatalog([rawSource()]).find('test-a');
    expect(object).toMatchObject({ source: 'builtin', ra_deg: 187.5, dec_deg: 10, flux_jy_1400: 5 });
  });

  it('refuses coordinates it cannot read or that are out of range', () => {
    expect(catalogErrorOf([rawSource({ ra: '24 00 00' })])).toBe('bad coordinate "24 00 00" for test-a');
    expect(catalogErrorOf([rawSource({ ra: '-01 00 00' })])).toBe('bad coordinate "-01 00 00" for test-a');
    expect(catalogErrorOf([rawSource({ dec: '+90 00 01' })])).toBe('bad coordinate "+90 00 01" for test-a');
    expect(catalogErrorOf([rawSource({ dec: 'north' })])).toBe('bad coordinate "north" for test-a');
    expect(buildCatalog([rawSource({ dec: '-90 00 00' })]).find('test-a')?.dec_deg).toBe(-90);
  });

  it('refuses duplicate ids, also against the solar-system bodies', () => {
    expect(catalogErrorOf([rawSource(), rawSource()])).toBe('duplicate id test-a');
    expect(catalogErrorOf([rawSource({ id: 'moon' })])).toBe('duplicate id moon');
  });

  it('refuses a file of the wrong shape, naming the field', () => {
    expect(catalogErrorOf('not a list')).toBe('invalid catalogue: catalog should be an array, got "not a list".');
    expect(catalogErrorOf([rawSource({ kind: 'comet' })])).toMatch(
      /^invalid catalogue: catalog\[0\]\.kind should be one of/,
    );
    expect(catalogErrorOf([rawSource({ flux_jy_1400: '5' })])).toMatch(
      /catalog\[0\]\.flux_jy_1400 should be a finite number/,
    );
    expect(catalogErrorOf([rawSource({ note: 'x' })])).toBe(
      'invalid catalogue: catalog[0].note should be absent, got "x".',
    );
    expect(catalogErrorOf([rawSource({ name: null })])).toMatch(/catalog\[0\]\.name should be a string/);
  });
});

describe('DEFAULT_SITE', () => {
  it('is the interferometer of the observatory Urania', () => {
    expect(DEFAULT_SITE).toEqual({
      name: 'Urania interferometer',
      lat: 51.190437,
      lon: 4.581456,
      elevation_m: 9,
    });
  });
});

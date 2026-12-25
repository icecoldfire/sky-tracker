// The built-in catalogue: the radio sources of data/catalog.json followed by the Sun, the Moon
// and the planets. The file is validated when the catalogue is built; a faulty file is an error
// with a message that names the entry, never a half-usable catalogue.
//
// The descriptions of these objects are texts of the user interface, one per language, and are in
// the language files (see i18n/catalogText); here they are empty.

import { DEG_PER_HOUR, fromSexagesimal, MAX_DEC_DEG } from '../astro/angles';
import { HOURS_PER_DAY } from '../astro/time';
import type { ObjectKind, SkyObject } from '../model/types';
import rawRadioSources from '../data/catalog.json';
import { arrayOf, nullable, number, record, ShapeError, string } from '../lib/shape';
import type { Parser } from '../lib/shape';
import { parseObjectKind } from './objectShape';
import { slug } from './slug';

/** Minutes and seconds stay below this. */
const SEXAGESIMAL_BASE = 60;
const SEXAGESIMAL_FIELDS = 3;
/** One sexagesimal field: unsigned decimal digits, optionally with a fraction. */
const FIELD_PATTERN = /^\d+(\.\d+)?$/;

const RAW_SOURCE_KEYS: ReadonlySet<string> = new Set([
  'id',
  'name',
  'aliases',
  'kind',
  'ra',
  'dec',
  'flux_jy_1400',
]);

/** The catalogue file is not usable. */
export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

/** One entry of data/catalog.json. */
interface RawSource {
  id: string;
  name: string;
  aliases: string[];
  kind: ObjectKind;
  /** J2000 right ascension, "hh mm ss.s". */
  ra: string;
  /** J2000 declination, "±dd mm ss.s". */
  dec: string;
  flux_jy_1400: number | null;
}

const parseRawSource: Parser<RawSource> = (value, path) => {
  const o = record(value, path);
  const unknownKey = Object.keys(o).find((key) => !RAW_SOURCE_KEYS.has(key));
  if (unknownKey !== undefined) throw new ShapeError(`${path}.${unknownKey}`, 'absent', o[unknownKey]);
  return {
    id: string(o.id, `${path}.id`),
    name: string(o.name, `${path}.name`),
    aliases: arrayOf(string)(o.aliases, `${path}.aliases`),
    kind: parseObjectKind(o.kind, `${path}.kind`),
    ra: string(o.ra, `${path}.ra`),
    dec: string(o.dec, `${path}.dec`),
    flux_jy_1400: nullable(number)(o.flux_jy_1400, `${path}.flux_jy_1400`),
  };
};

/**
 * Parses "±a b c" (units, minutes, seconds) into decimal units of the first field, or null when
 * the text is not exactly three numeric fields with minutes and seconds below 60.
 */
export function parseSexagesimalTriple(text: string): number | null {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  const unsigned = negative || trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;
  const fields = unsigned.split(/\s+/).filter((field) => field !== '');
  if (fields.length !== SEXAGESIMAL_FIELDS || !fields.every((field) => FIELD_PATTERN.test(field))) return null;
  const [units = Number.NaN, minutes = Number.NaN, seconds = Number.NaN] = fields.map(Number);
  if (!(minutes < SEXAGESIMAL_BASE) || !(seconds < SEXAGESIMAL_BASE)) return null;
  const value = fromSexagesimal(units, minutes, seconds);
  return negative ? -value : value;
}

function radioSource(raw: RawSource): SkyObject {
  const raHours = parseSexagesimalTriple(raw.ra);
  if (raHours === null || raHours < 0 || raHours >= HOURS_PER_DAY) {
    throw new CatalogError(`bad coordinate "${raw.ra}" for ${raw.id}`);
  }
  const decDeg = parseSexagesimalTriple(raw.dec);
  if (decDeg === null || Math.abs(decDeg) > MAX_DEC_DEG) {
    throw new CatalogError(`bad coordinate "${raw.dec}" for ${raw.id}`);
  }
  return {
    id: raw.id,
    name: raw.name,
    aliases: raw.aliases,
    kind: raw.kind,
    source: 'builtin',
    ra_deg: raHours * DEG_PER_HOUR,
    dec_deg: decDeg,
    flux_jy_1400: raw.flux_jy_1400,
    description: '',
  };
}

function solarSystemBody(name: string, kind: ObjectKind): SkyObject {
  return {
    id: slug(name),
    name,
    aliases: [],
    kind,
    source: 'solar_system',
    // Their positions change by the hour; they are computed for the time asked, not catalogued.
    ra_deg: null,
    dec_deg: null,
    flux_jy_1400: null,
    description: '',
  };
}

/** The Sun, the Moon and the planets, in catalogue order. */
const SOLAR_SYSTEM: readonly SkyObject[] = [
  solarSystemBody('Sun', 'sun'),
  solarSystemBody('Moon', 'moon'),
  ...['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'].map((name) =>
    solarSystemBody(name, 'planet'),
  ),
];

/** The objects that ship with the app. */
export interface Catalog {
  /** Built-in radio sources, then the solar-system bodies. */
  readonly objects: readonly SkyObject[];
  /** Whether `id` names an object of this catalogue. */
  contains: (id: string) => boolean;
  /** The object with this id, if the catalogue has one. */
  find: (id: string) => SkyObject | undefined;
}

/**
 * Builds the catalogue from the parsed contents of a catalogue file.
 *
 * @throws CatalogError when the file has the wrong shape, an unreadable or out-of-range
 * coordinate, or two objects with the same id.
 */
export function buildCatalog(radioSources: unknown): Catalog {
  let raw: RawSource[];
  try {
    raw = arrayOf(parseRawSource)(radioSources, 'catalog');
  } catch (e) {
    if (e instanceof ShapeError) throw new CatalogError(`invalid catalogue: ${e.message}`);
    throw e;
  }
  const byId = new Map<string, SkyObject>();
  for (const object of [...raw.map(radioSource), ...SOLAR_SYSTEM]) {
    if (byId.has(object.id)) throw new CatalogError(`duplicate id ${object.id}`);
    byId.set(object.id, object);
  }
  const objects = [...byId.values()];
  return {
    objects,
    contains: (id) => byId.has(id),
    find: (id) => byId.get(id),
  };
}

/** The catalogue built from the data file that ships with the app. */
export function loadCatalog(): Catalog {
  return buildCatalog(rawRadioSources);
}

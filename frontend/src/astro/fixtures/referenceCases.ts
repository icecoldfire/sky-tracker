// The regression fixtures under `regression/`, decoded into queries for the sky service with the
// output expected of it (test support for `regression.test.ts`).

import type { ObjectKind, ObjectSource, SkyObject } from '../../model/types';
import type { MeridianSide, Pointing } from '../pointing';
import type { PassesQuery, SkyQuery, TrackQuery } from '../service';

/**
 * Elevation the expected outputs were computed for, whatever the coordinates of the query: the
 * fixtures record latitude and longitude only.
 */
const FIXTURE_ELEVATION_M = 9;

const OBJECT_KINDS: readonly ObjectKind[] = [
  'sun',
  'moon',
  'planet',
  'supernova_remnant',
  'radio_galaxy',
  'quasar',
  'pulsar',
  'hii_region',
  'galactic_center',
  'galaxy',
  'other',
];
const DIRECTIONS: readonly MeridianSide[] = ['south', 'north'];
const OBJECT_SOURCES: readonly ObjectSource[] = ['builtin', 'solar_system', 'custom'];

/** One fixture: a query with the output expected for it. */
export type ReferenceCase = {
  readonly file: string;
  /** What the query is about: the objects of the fixture itself, or else the shared catalogue. */
  readonly objects: readonly SkyObject[];
  readonly expected: unknown;
} & (
  | { readonly operation: 'sky'; readonly query: SkyQuery }
  | { readonly operation: 'passes'; readonly query: PassesQuery }
  | { readonly operation: 'track'; readonly objectId: string; readonly query: TrackQuery }
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown, what: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${what} is not an object`);
  return value;
}

function numberOf(value: unknown, what: string): number {
  if (typeof value !== 'number') throw new Error(`${what} is not a number`);
  return value;
}

function nullableNumberOf(value: unknown, what: string): number | null {
  return value === null ? null : numberOf(value, what);
}

function stringOf(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`${what} is not a string`);
  return value;
}

function oneOf<T extends string>(value: unknown, choices: readonly T[], what: string): T {
  const choice = choices.find((candidate) => candidate === value);
  if (choice === undefined) throw new Error(`${what} is none of ${choices.join(', ')}`);
  return choice;
}

function instantOf(value: unknown, what: string): Date {
  const instant = new Date(stringOf(value, what));
  if (Number.isNaN(instant.getTime())) throw new Error(`${what} is not a timestamp`);
  return instant;
}

function skyObjectOf(value: unknown, what: string): SkyObject {
  const object = recordOf(value, what);
  if (!Array.isArray(object.aliases)) throw new Error(`${what}.aliases is not a list`);
  return {
    id: stringOf(object.id, `${what}.id`),
    name: stringOf(object.name, `${what}.name`),
    aliases: object.aliases.map((alias: unknown, index) => stringOf(alias, `${what}.aliases[${index}]`)),
    kind: oneOf(object.kind, OBJECT_KINDS, `${what}.kind`),
    source: oneOf(object.source, OBJECT_SOURCES, `${what}.source`),
    ra_deg: nullableNumberOf(object.ra_deg, `${what}.ra_deg`),
    dec_deg: nullableNumberOf(object.dec_deg, `${what}.dec_deg`),
    flux_jy_1400: nullableNumberOf(object.flux_jy_1400, `${what}.flux_jy_1400`),
    description: stringOf(object.description, `${what}.description`),
  };
}

function pointingOf(value: unknown, what: string): Pointing | null {
  if (value === null) return null;
  const pointing = recordOf(value, what);
  return {
    elevationDeg: numberOf(pointing.elevationDeg, `${what}.elevationDeg`),
    direction: oneOf(pointing.direction, DIRECTIONS, `${what}.direction`),
    beamWidthDeg: numberOf(pointing.beamWidthDeg, `${what}.beamWidthDeg`),
  };
}

/** A list of objects, such as the catalogue that most expected outputs were computed from. */
export function decodeObjects(file: string, value: unknown): SkyObject[] {
  if (!Array.isArray(value)) throw new Error(`${file}: the objects are not a list`);
  return value.map((item: unknown, index) => skyObjectOf(item, `${file}: objects[${index}]`));
}

/**
 * One fixture file: the parameters of a query and the output expected for it. It may bring its own
 * `objects`; otherwise the query is about those of the `catalogue`.
 */
export function decodeCase(file: string, value: unknown, catalogue: readonly SkyObject[]): ReferenceCase {
  const { operation, query: rawQuery, objects: ownObjects, response: expected } = recordOf(value, file);
  const objects = ownObjects === undefined ? catalogue : decodeObjects(file, ownObjects);
  const values = recordOf(rawQuery, `${file}: query`);
  const site = {
    lat: numberOf(values.lat, `${file}: lat`),
    lon: numberOf(values.lon, `${file}: lon`),
    elevationM: FIXTURE_ELEVATION_M,
  };
  switch (operation) {
    case 'sky':
      return {
        operation,
        file,
        objects,
        query: {
          ...site,
          minAlt: numberOf(values.min_alt, `${file}: min_alt`),
          pointing: pointingOf(values.pointing, `${file}: pointing`),
          time: instantOf(values.time, `${file}: time`),
        },
        expected,
      };
    case 'passes':
      return {
        operation,
        file,
        objects,
        query: {
          ...site,
          minAlt: numberOf(values.min_alt, `${file}: min_alt`),
          pointing: pointingOf(values.pointing, `${file}: pointing`),
          from: instantOf(values.from, `${file}: from`),
          hours: numberOf(values.hours, `${file}: hours`),
        },
        expected,
      };
    case 'track':
      return {
        operation,
        file,
        objects,
        objectId: stringOf(values.id, `${file}: id`),
        query: {
          ...site,
          from: instantOf(values.from, `${file}: from`),
          hours: numberOf(values.hours, `${file}: hours`),
          stepMin: numberOf(values.step_min, `${file}: step_min`),
        },
        expected,
      };
    default:
      throw new Error(`${file}: unknown operation`);
  }
}

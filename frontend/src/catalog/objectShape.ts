// Runtime shape of a SkyObject, for everything that reads objects from outside the program.

import type { ObjectKind, ObjectSource, SkyObject } from '../model/types';
import { arrayOf, nullable, number, oneOf, record, string } from '../lib/shape';
import type { Parser } from '../lib/shape';

export const OBJECT_KINDS = [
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
] as const satisfies readonly ObjectKind[];

/** The kinds of the bodies of the solar system, which move among the stars. */
const MOVING_KINDS = ['sun', 'moon', 'planet'] as const satisfies readonly ObjectKind[];

/** A kind an object with fixed coordinates can be. */
export type FixedKind = Exclude<ObjectKind, (typeof MOVING_KINDS)[number]>;

export const isFixedKind = (kind: ObjectKind): kind is FixedKind => !MOVING_KINDS.some((moving) => moving === kind);

/** The kinds to choose from for an object of the user's own. */
export const FIXED_KINDS: readonly FixedKind[] = OBJECT_KINDS.filter(isFixedKind);

export const parseObjectKind: Parser<ObjectKind> = oneOf(OBJECT_KINDS);
export const parseObjectSource: Parser<ObjectSource> = oneOf(['builtin', 'solar_system', 'custom']);

export const parseSkyObject: Parser<SkyObject> = (value, path) => {
  const o = record(value, path);
  return {
    id: string(o.id, `${path}.id`),
    name: string(o.name, `${path}.name`),
    aliases: arrayOf(string)(o.aliases, `${path}.aliases`),
    kind: parseObjectKind(o.kind, `${path}.kind`),
    source: parseObjectSource(o.source, `${path}.source`),
    ra_deg: nullable(number)(o.ra_deg, `${path}.ra_deg`),
    dec_deg: nullable(number)(o.dec_deg, `${path}.dec_deg`),
    flux_jy_1400: nullable(number)(o.flux_jy_1400, `${path}.flux_jy_1400`),
    description: string(o.description, `${path}.description`),
  };
};

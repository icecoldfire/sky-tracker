// The rules for an object the user adds: what is accepted, and the object that results.

import { FULL_TURN_DEG, MAX_DEC_DEG } from '../astro/angles';
import type { ObjectProblem } from '../model/problem';
import type { NewObject, SkyObject } from '../model/types';
import { isFixedKind } from './objectShape';
import type { FixedKind } from './objectShape';
import { slug } from './slug';

export const NAME_MAX_CHARS = 80;
export const DESCRIPTION_MAX_CHARS = 500;
/** The kind of an object whose kind is not given. */
export const DEFAULT_KIND: FixedKind = 'other';
const CUSTOM_ID_PREFIX = 'custom-';

/** An object added by the user: always `source: "custom"`, always with coordinates and of a kind that has them. */
export type CustomObject = SkyObject & { source: 'custom'; kind: FixedKind; ra_deg: number; dec_deg: number };

/** A new object was refused; `problem` says which rule it breaks. */
export class ObjectInputError extends Error {
  readonly problem: ObjectProblem;

  constructor(problem: ObjectProblem) {
    super(problem.code);
    this.name = 'ObjectInputError';
    this.problem = problem;
  }
}

/** Length in Unicode code points, which is what the character limits count. */
export function characterCount(text: string): number {
  return Array.from(text).length;
}

/** The id a custom object of this name gets, or null when the name has no letter or digit a-z, 0-9. */
export function customObjectId(name: string): string | null {
  const nameSlug = slug(name);
  return nameSlug === '' ? null : `${CUSTOM_ID_PREFIX}${nameSlug}`;
}

/**
 * Validates a new object and builds it. Name and description are trimmed; the kind defaults to
 * "other", the flux to unknown and the description to empty.
 *
 * @throws ObjectInputError for the first field that is not valid.
 */
export function newCustomObject(input: NewObject): CustomObject {
  const name = input.name.trim();
  if (name === '' || characterCount(name) > NAME_MAX_CHARS) {
    throw new ObjectInputError({ code: 'object_name_length', max: NAME_MAX_CHARS });
  }
  const id = customObjectId(name);
  if (id === null) throw new ObjectInputError({ code: 'object_name_no_letter' });
  // Written so that NaN fails every range check.
  if (!(input.ra_deg >= 0 && input.ra_deg < FULL_TURN_DEG)) {
    throw new ObjectInputError({ code: 'object_ra_range' });
  }
  if (!(Math.abs(input.dec_deg) <= MAX_DEC_DEG)) {
    throw new ObjectInputError({ code: 'object_dec_range' });
  }
  const kind = input.kind ?? DEFAULT_KIND;
  if (!isFixedKind(kind)) throw new ObjectInputError({ code: 'object_kind_moving' });
  const flux = input.flux_jy_1400 ?? null;
  if (flux !== null && !(flux >= 0 && Number.isFinite(flux))) {
    throw new ObjectInputError({ code: 'object_flux_invalid' });
  }
  const description = (input.description ?? '').trim();
  if (characterCount(description) > DESCRIPTION_MAX_CHARS) {
    throw new ObjectInputError({ code: 'object_description_length', max: DESCRIPTION_MAX_CHARS });
  }
  return {
    id,
    name,
    aliases: [],
    kind,
    source: 'custom',
    ra_deg: input.ra_deg,
    dec_deg: input.dec_deg,
    flux_jy_1400: flux,
    description,
  };
}

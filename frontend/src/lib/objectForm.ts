// Validation of the "Add an object" form as the user types, with the limits of catalog/customObject.

import { characterCount, customObjectId, DESCRIPTION_MAX_CHARS, NAME_MAX_CHARS } from '../catalog/customObject';
import type { Problem } from '../model/problem';
import { parseDecimal } from './decimal';
import type { ParseResult } from './sexagesimal';

/** What is wrong with the name, or null when (trimmed) it is acceptable. */
export function validateName(name: string): Problem | null {
  const trimmed = name.trim();
  if (trimmed === '') return { code: 'name_required' };
  if (characterCount(trimmed) > NAME_MAX_CHARS) return { code: 'object_name_length', max: NAME_MAX_CHARS };
  if (customObjectId(trimmed) === null) return { code: 'object_name_no_letter' };
  return null;
}

export function validateDescription(description: string): Problem | null {
  const count = characterCount(description.trim());
  return count > DESCRIPTION_MAX_CHARS ? { code: 'description_too_long', max: DESCRIPTION_MAX_CHARS, count } : null;
}

/** Parses the optional flux field: null when left empty, otherwise a number of Jy ≥ 0. */
export function parseFlux(text: string): ParseResult | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = parseDecimal(trimmed);
  if (value === null) return { ok: false, error: { code: 'flux_not_number' } };
  if (value < 0) return { ok: false, error: { code: 'flux_negative' } };
  return { ok: true, value };
}

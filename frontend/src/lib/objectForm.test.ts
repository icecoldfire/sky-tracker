import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX_CHARS, NAME_MAX_CHARS } from '../catalog/customObject';
import { parseFlux, validateDescription, validateName } from './objectForm';

describe('validateName', () => {
  it('accepts 1 to 80 characters with a letter or digit', () => {
    expect(validateName('3C 286')).toBeNull();
    expect(validateName('  M 31  ')).toBeNull();
    expect(validateName('7')).toBeNull();
    expect(validateName(`a${'é'.repeat(NAME_MAX_CHARS - 1)}`)).toBeNull();
  });

  it('rejects empty, too long and symbol-only names with specific messages', () => {
    expect(validateName('   ')).toEqual({ code: 'name_required' });
    expect(validateName('x'.repeat(NAME_MAX_CHARS + 1))).toEqual({ code: 'object_name_length', max: 80 });
    expect(validateName('+++ ---')).toEqual({ code: 'object_name_no_letter' });
    // The id is made of the ASCII letters and digits of the name, so there has to be one.
    expect(validateName('é')).toEqual({ code: 'object_name_no_letter' });
  });
});

describe('validateDescription', () => {
  it('allows up to 500 characters', () => {
    expect(validateDescription('')).toBeNull();
    expect(validateDescription('d'.repeat(DESCRIPTION_MAX_CHARS))).toBeNull();
    expect(validateDescription('d'.repeat(DESCRIPTION_MAX_CHARS + 1))).toEqual({
      code: 'description_too_long',
      max: 500,
      count: 501,
    });
  });
});

describe('parseFlux', () => {
  it('treats an empty field as "unknown"', () => {
    expect(parseFlux('  ')).toBeNull();
  });

  it('accepts zero and positive numbers', () => {
    expect(parseFlux('0')).toEqual({ ok: true, value: 0 });
    expect(parseFlux(' 14.9 ')).toEqual({ ok: true, value: 14.9 });
    expect(parseFlux('14,9')).toEqual({ ok: true, value: 14.9 });
  });

  it('rejects negatives and non-numbers', () => {
    expect(parseFlux('-1')).toEqual({ ok: false, error: { code: 'flux_negative' } });
    expect(parseFlux('bright')).toEqual({ ok: false, error: { code: 'flux_not_number' } });
  });
});

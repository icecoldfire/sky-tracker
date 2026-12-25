import { describe, expect, it } from 'vitest';
import type { ObjectProblem } from '../model/problem';
import type { NewObject } from '../model/types';
import {
  characterCount,
  customObjectId,
  DESCRIPTION_MAX_CHARS,
  NAME_MAX_CHARS,
  newCustomObject,
  ObjectInputError,
} from './customObject';

const newObject = (overrides: Partial<NewObject> = {}): NewObject => ({
  name: 'ok',
  ra_deg: 10,
  dec_deg: 10,
  ...overrides,
});

function refusal(input: NewObject): ObjectProblem {
  try {
    newCustomObject(input);
  } catch (e) {
    if (e instanceof ObjectInputError) return e.problem;
    throw e;
  }
  throw new Error(`expected ${JSON.stringify(input)} to be refused`);
}

describe('newCustomObject', () => {
  it('fills the defaults and derives the id from the trimmed name', () => {
    expect(newCustomObject({ name: '  My Source #1 ', ra_deg: 10.5, dec_deg: -20.25 })).toEqual({
      id: 'custom-my-source-1',
      name: 'My Source #1',
      aliases: [],
      kind: 'other',
      source: 'custom',
      ra_deg: 10.5,
      dec_deg: -20.25,
      flux_jy_1400: null,
      description: '',
    });
  });

  it('keeps what was given', () => {
    const object = newCustomObject(
      newObject({ name: '3C 295', kind: 'radio_galaxy', flux_jy_1400: 22.7, description: '  A cluster galaxy. ' }),
    );
    expect(object).toMatchObject({
      id: 'custom-3c-295',
      kind: 'radio_galaxy',
      flux_jy_1400: 22.7,
      description: 'A cluster galaxy.',
    });
    expect(newCustomObject(newObject({ flux_jy_1400: null })).flux_jy_1400).toBeNull();
    expect(newCustomObject(newObject({ flux_jy_1400: 0 })).flux_jy_1400).toBe(0);
  });

  it('accepts the ends of the ranges that are included', () => {
    expect(newCustomObject(newObject({ ra_deg: 0, dec_deg: -90 }))).toMatchObject({ ra_deg: 0, dec_deg: -90 });
    expect(newCustomObject(newObject({ ra_deg: 359.9999, dec_deg: 90 }))).toMatchObject({
      ra_deg: 359.9999,
      dec_deg: 90,
    });
    expect(newCustomObject(newObject({ name: 'x'.repeat(NAME_MAX_CHARS) })).name).toHaveLength(NAME_MAX_CHARS);
    expect(newCustomObject(newObject({ description: 'd'.repeat(DESCRIPTION_MAX_CHARS) })).description).toHaveLength(
      DESCRIPTION_MAX_CHARS,
    );
  });

  it('refuses names that are empty, too long or without a letter or digit', () => {
    const length = { code: 'object_name_length', max: 80 };
    expect(refusal(newObject({ name: '' }))).toEqual(length);
    expect(refusal(newObject({ name: '   ' }))).toEqual(length);
    expect(refusal(newObject({ name: 'x'.repeat(NAME_MAX_CHARS + 1) }))).toEqual(length);
    expect(refusal(newObject({ name: '***' }))).toEqual({ code: 'object_name_no_letter' });
    expect(refusal(newObject({ name: 'é' }))).toEqual({ code: 'object_name_no_letter' });
  });

  it('refuses coordinates out of range or not a number', () => {
    const ra = { code: 'object_ra_range' };
    const dec = { code: 'object_dec_range' };
    expect(refusal(newObject({ ra_deg: -0.1 }))).toEqual(ra);
    expect(refusal(newObject({ ra_deg: 360 }))).toEqual(ra);
    expect(refusal(newObject({ ra_deg: Number.NaN }))).toEqual(ra);
    expect(refusal(newObject({ dec_deg: 90.5 }))).toEqual(dec);
    expect(refusal(newObject({ dec_deg: -91 }))).toEqual(dec);
    expect(refusal(newObject({ dec_deg: Number.POSITIVE_INFINITY }))).toEqual(dec);
    expect(refusal(newObject({ dec_deg: Number.NaN }))).toEqual(dec);
  });

  it('refuses a negative or non-finite flux and an overlong description', () => {
    const flux = { code: 'object_flux_invalid' };
    expect(refusal(newObject({ flux_jy_1400: -1 }))).toEqual(flux);
    expect(refusal(newObject({ flux_jy_1400: Number.NaN }))).toEqual(flux);
    expect(refusal(newObject({ flux_jy_1400: Number.POSITIVE_INFINITY }))).toEqual(flux);
    expect(refusal(newObject({ description: 'd'.repeat(DESCRIPTION_MAX_CHARS + 1) }))).toEqual({
      code: 'object_description_length',
      max: 500,
    });
  });

  it.each(['sun', 'moon', 'planet'] as const)('refuses the kind "%s", which has no fixed coordinates', (kind) => {
    expect(refusal(newObject({ kind }))).toEqual({ code: 'object_kind_moving' });
  });

  it('counts characters, not UTF-16 units', () => {
    expect(characterCount('a😀b')).toBe(3);
    expect(newCustomObject(newObject({ name: `a${'😀'.repeat(NAME_MAX_CHARS - 1)}` })).id).toBe('custom-a');
  });
});

describe('customObjectId', () => {
  it('is "custom-" plus the slug, or null without one', () => {
    expect(customObjectId('PSR B0329+54')).toBe('custom-psr-b0329-54');
    expect(customObjectId(' — ')).toBeNull();
  });
});

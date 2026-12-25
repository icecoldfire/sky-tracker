import { describe, expect, it } from 'vitest';
import type { Problem } from '../model/problem';
import { i18nFor } from './i18n';

/** One of every kind of problem that carries values, and some that do not. */
const PROBLEMS: readonly Problem[] = [
  { code: 'object_name_length', max: 80 },
  { code: 'object_name_no_letter' },
  { code: 'object_description_length', max: 500 },
  { code: 'object_kind_moving' },
  { code: 'entry_repeats', earlier: 2 },
  { code: 'description_too_long', max: 500, count: 512 },
  { code: 'degrees_required', field: 'elevation' },
  { code: 'degrees_not_number', field: 'beam_width' },
  { code: 'degrees_range', field: 'beam_width', min: 0.5, max: 30 },
  { code: 'site_elevation_range', min: -500, max: 9000 },
  { code: 'object_not_found', id: 'x-1' },
  { code: 'file_version', found: '9', supported: 1 },
  { code: 'file_version', found: null, supported: 1 },
  { code: 'file_too_large', maxMegabytes: 5 },
  { code: 'lookup_name_length', max: 80 },
  { code: 'lookup_failed', failure: { code: 'timeout' } },
  { code: 'lookup_failed', failure: { code: 'http', status: 1503 } },
  { code: 'stored_shape', path: 'objects[0].name' },
  { code: 'stored_not_custom', id: 'sun' },
  { code: 'stored_no_coordinates', id: 'sun' },
  { code: 'stored_twice', id: 'sun' },
  { code: 'stored_id_mismatch', id: 'sun', name: 'Moon' },
  { code: 'stored_invalid', id: 'x', problem: { code: 'object_ra_range' } },
  { code: 'storage_refused', detail: null },
  { code: 'storage_refused', detail: 'quota' },
  { code: 'engine_failed', detail: null },
  { code: 'engine_failed', detail: 'crash' },
  { code: 'calculation_failed', detail: 'no root' },
  { code: 'unexpected', detail: null },
  { code: 'unexpected', detail: 'boom' },
  { code: 'calculation_input', reason: { code: 'number_range', field: 'hours', min: 1, max: 168 } },
  { code: 'calculation_input', reason: { code: 'number_range', field: 'elevation', min: 0, max: 90 } },
  { code: 'calculation_input', reason: { code: 'number_range', field: 'beam_width', min: 0.1, max: 30 } },
  { code: 'calculation_input', reason: { code: 'elevation_not_finite' } },
  { code: 'calculation_input', reason: { code: 'bad_timestamp', field: 'time' } },
  { code: 'calculation_input', reason: { code: 'year_range', field: 'time', min: 1900, max: 2100 } },
  { code: 'calculation_input', reason: { code: 'step_range', min: 1, max: 60 } },
  { code: 'calculation_input', reason: { code: 'unknown_body', id: 'pluto' } },
  { code: 'calculation_input', reason: { code: 'no_coordinates', id: 'x' } },
];

describe('problemText', () => {
  it('has a sentence of its own for every problem, in both languages', () => {
    const inEnglish = PROBLEMS.map(i18nFor('en').problem);
    const inDutch = PROBLEMS.map(i18nFor('nl').problem);
    for (const sentences of [inEnglish, inDutch]) {
      expect(new Set(sentences).size).toBe(PROBLEMS.length);
      for (const sentence of sentences) expect(sentence).toMatch(/^[^{}]+\.$/);
    }
    inEnglish.forEach((sentence, i) => {
      expect(sentence).not.toBe(inDutch[i]);
    });
  });

  it('writes the values the way the language does, and years and status codes as they are', () => {
    const { problem } = i18nFor('nl');
    expect(problem({ code: 'degrees_range', field: 'beam_width', min: 0.5, max: 30 })).toBe(
      'De bundelbreedte moet tussen 0,5° en 30° liggen.',
    );
    expect(problem({ code: 'site_elevation_range', min: -500, max: 9000 })).toMatch(/9\.000 meter/);
    expect(
      problem({ code: 'calculation_input', reason: { code: 'year_range', field: 'time', min: 1900, max: 2100 } }),
    ).toBe('De datum moet tussen de jaren 1900 en 2100 liggen.');
    expect(problem({ code: 'lookup_failed', failure: { code: 'http', status: 1503 } })).toContain('HTTP 1503');
  });

  it('gives the reason within the sentence about a stored object', () => {
    expect(
      i18nFor('en').problem({ code: 'stored_invalid', id: 'x', problem: { code: 'object_name_length', max: 80 } }),
    ).toBe('“x” is not valid. The name can be at most 80 characters.');
  });
});

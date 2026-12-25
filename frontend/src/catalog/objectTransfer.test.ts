import { describe, expect, it } from 'vitest';
import { newCustomObject } from './customObject';
import type { Problem } from '../model/problem';
import { ImportFileError, planImport, serializeObjects } from './objectTransfer';
import type { ImportPlan } from './objectTransfer';

const NONE: ReadonlySet<string> = new Set();
const a = newCustomObject({
  name: '3C 295',
  ra_deg: 212.8355,
  dec_deg: 52.2028,
  kind: 'radio_galaxy',
  flux_jy_1400: 22.7,
});
const b = newCustomObject({ name: 'My Source', ra_deg: 10.5, dec_deg: -20.25, description: 'Found in a survey.' });

const accepted = (plan: ImportPlan) => plan.accepted.map((entry) => entry.object);

function fileErrorOf(text: string): Problem {
  try {
    planImport(text, NONE);
  } catch (e) {
    if (e instanceof ImportFileError) return e.problem;
    throw e;
  }
  throw new Error('expected an ImportFileError');
}

const fileOf = (objects: unknown[]): string =>
  JSON.stringify({ format: 'sky-tracker/custom-objects', version: 1, objects });

describe('serializeObjects', () => {
  it('writes a versioned, readable file', () => {
    const text = serializeObjects([a]);
    expect(JSON.parse(text)).toEqual({ format: 'sky-tracker/custom-objects', version: 1, objects: [a] });
    expect(text).toContain('\n  "objects": [\n');
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('round-trips through planImport', () => {
    expect(planImport(serializeObjects([a, b]), NONE)).toEqual({
      accepted: [
        { position: 1, object: a },
        { position: 2, object: b },
      ],
      skipped: [],
    });
    expect(planImport(serializeObjects([]), NONE)).toEqual({ accepted: [], skipped: [] });
  });
});

describe('planImport', () => {
  it('accepts a minimal entry and applies the defaults', () => {
    const plan = planImport(fileOf([{ name: ' Bare ', ra_deg: 1, dec_deg: 2 }]), NONE);
    expect(accepted(plan)).toEqual([newCustomObject({ name: 'Bare', ra_deg: 1, dec_deg: 2 })]);
  });

  it('derives the id from the name, whatever id the file states', () => {
    const plan = planImport(fileOf([{ ...a, id: 'cas-a', aliases: ['Cassiopeia A'] }]), NONE);
    expect(accepted(plan)).toEqual([a]);
  });

  it('skips what exists already, in the app or earlier in the file, and never replaces it', () => {
    const plan = planImport(fileOf([a, { ...b, name: 'my source' }, b, { ...a, ra_deg: 1 }]), new Set([a.id]));
    expect(plan.accepted).toEqual([{ position: 2, object: { ...b, name: 'my source' } }]);
    expect(plan.skipped).toEqual([
      { position: 1, name: '3C 295', reason: { code: 'entry_exists' } },
      { position: 3, name: 'My Source', reason: { code: 'entry_repeats', earlier: 2 } },
      { position: 4, name: '3C 295', reason: { code: 'entry_exists' } },
    ]);
  });

  it('skips invalid entries with the reason and keeps the valid ones', () => {
    const plan = planImport(
      fileOf([
        'Cas A',
        { ra_deg: 1, dec_deg: 2 },
        { ...a, source: 'builtin' },
        { name: 'No position', ra_deg: null, dec_deg: 2 },
        { name: 'Odd kind', ra_deg: 1, dec_deg: 2, kind: 'comet' },
        { name: 'Odd text', ra_deg: 1, dec_deg: 2, description: 5 },
        { name: 'Odd flux', ra_deg: 1, dec_deg: 2, flux_jy_1400: 'bright' },
        { name: 'Far north', ra_deg: 1, dec_deg: 91 },
        { name: '***', ra_deg: 1, dec_deg: 2 },
        { name: 'Dim', ra_deg: 1, dec_deg: 2, flux_jy_1400: -3 },
        { name: 'My Moon', ra_deg: 1, dec_deg: 2, kind: 'moon' },
        b,
      ]),
      NONE,
    );
    expect(plan.accepted).toEqual([{ position: 12, object: b }]);
    expect(plan.skipped).toEqual([
      { position: 1, name: null, reason: { code: 'entry_not_object' } },
      { position: 2, name: null, reason: { code: 'entry_no_name' } },
      { position: 3, name: '3C 295', reason: { code: 'entry_not_custom' } },
      { position: 4, name: 'No position', reason: { code: 'entry_no_coordinates' } },
      { position: 5, name: 'Odd kind', reason: { code: 'entry_unknown_kind' } },
      { position: 6, name: 'Odd text', reason: { code: 'entry_description_not_text' } },
      { position: 7, name: 'Odd flux', reason: { code: 'entry_flux_not_number' } },
      { position: 8, name: 'Far north', reason: { code: 'object_dec_range' } },
      { position: 9, name: '***', reason: { code: 'object_name_no_letter' } },
      { position: 10, name: 'Dim', reason: { code: 'object_flux_invalid' } },
      { position: 11, name: 'My Moon', reason: { code: 'object_kind_moving' } },
    ]);
  });

  it('refuses a file that is not an export as a whole', () => {
    expect(fileErrorOf('not json')).toEqual({ code: 'file_not_json' });
    expect(fileErrorOf('{"objects":[]}')).toEqual({ code: 'file_not_export' });
    expect(fileErrorOf('"text"')).toEqual({ code: 'file_not_export' });
    // A bare list of objects is not the export format either.
    expect(fileErrorOf(JSON.stringify([a, b]))).toEqual({ code: 'file_not_export' });
    expect(fileErrorOf(JSON.stringify({ format: 'sky-tracker/custom-objects', version: 1 }))).toEqual({
      code: 'file_no_objects',
    });
  });

  it('refuses another version of the format, and one that names no version', () => {
    const versionError = (fields: object) =>
      fileErrorOf(JSON.stringify({ format: 'sky-tracker/custom-objects', objects: [], ...fields }));
    expect(versionError({ version: 2 })).toEqual({ code: 'file_version', found: '2', supported: 1 });
    expect(versionError({ version: 'one' })).toEqual({ code: 'file_version', found: '"one"', supported: 1 });
    expect(versionError({})).toEqual({ code: 'file_version', found: null, supported: 1 });
  });
});

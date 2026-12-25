// Regression test of the sky service. `fixtures/regression/` holds its frozen expected outputs for
// a varied set of sites, dates and windows; they pin its behaviour against unintended change. See
// `fixtures/compareResults.ts` for what counts as the same output.

import { describe, expect, it } from 'vitest';
import { compareResults, emptyComparison } from './fixtures/compareResults';
import type { Comparison } from './fixtures/compareResults';
import { decodeCase, decodeObjects } from './fixtures/referenceCases';
import type { ReferenceCase } from './fixtures/referenceCases';
import { computePasses, computeSky, computeTrack } from './service';

const OBJECTS_FILE = './fixtures/regression/objects.json';
const FILES = import.meta.glob<unknown>('./fixtures/regression/*.json', { eager: true, import: 'default' });

const objects = decodeObjects(FILES[OBJECTS_FILE]);
const cases = Object.entries(FILES)
  .filter(([file]) => file !== OBJECTS_FILE)
  .map(([file, content]) => decodeCase(file, content));

function answer(reference: ReferenceCase): unknown {
  switch (reference.operation) {
    case 'sky':
      return computeSky(objects, reference.query);
    case 'passes':
      return computePasses(objects, reference.query);
    case 'track': {
      const object = objects.find((candidate) => candidate.id === reference.objectId);
      if (object === undefined) throw new Error(`${reference.file}: no object ${reference.objectId}`);
      return computeTrack(object, reference.query);
    }
  }
}

/** Fields the frozen outputs do not have; `events.test.ts` and `service.test.ts` cover them. */
const FIELDS_NOT_FROZEN: readonly string[] = ['lower_transits', 'next_lower_transit', 'lower_transit_alt_deg'];

/** A result as the frozen outputs have it. */
const withFrozenFields = (result: unknown): unknown =>
  JSON.parse(JSON.stringify(result, (key, value: unknown) => (FIELDS_NOT_FROZEN.includes(key) ? undefined : value)));

function compare(reference: ReferenceCase): Comparison {
  const comparison = emptyComparison();
  compareResults(withFrozenFields(answer(reference)), reference.expected, reference.file, comparison);
  return comparison;
}

describe('the sky service against its frozen expected outputs', () => {
  it('has the whole fixture set to compare with', () => {
    expect(objects).toHaveLength(49);
    expect(objects.filter((object) => object.source === 'solar_system').map((object) => object.id)).toEqual([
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
    const count = (operation: ReferenceCase['operation']): number =>
      cases.filter((reference) => reference.operation === operation).length;
    expect(count('sky')).toBe(21);
    expect(count('passes')).toBe(14);
    expect(count('track')).toBe(10);
  });

  it.each(cases.map((reference) => [reference.file, reference] as const))(
    'answers %s as expected',
    { timeout: 120_000 },
    (_file, reference) => {
      const comparison = compare(reference);
      expect(comparison.mismatches).toEqual([]);
      // Not vacuous: every result holds computed values, and they were compared.
      expect(comparison.compared).toBeGreaterThan(10);
    },
  );
});

describe('compareResults', () => {
  const reference = {
    time: '2026-12-24T12:00:00Z',
    lst_hours: 18.50742,
    positions: [{ object: { id: 'a', ra_deg: 10 }, ra_deg: 359.9999, alt_deg: 12.3456, next_rise: null, is_up: true }],
  };
  const mismatchesOf = (actual: unknown): string[] => {
    const comparison = emptyComparison();
    compareResults(actual, reference, 'r', comparison);
    return comparison.mismatches;
  };
  const withPosition = (changes: Record<string, unknown>): unknown => ({
    ...reference,
    positions: [{ ...reference.positions[0], ...changes }],
  });

  it('accepts an identical result and one that differs by the last reported digit', () => {
    expect(mismatchesOf(structuredClone(reference))).toEqual([]);
    expect(mismatchesOf(withPosition({ alt_deg: 12.3457 }))).toEqual([]);
    // Across the wrap of a circular angle.
    expect(mismatchesOf(withPosition({ ra_deg: 0 }))).toEqual([]);
    expect(mismatchesOf({ ...reference, time: '2026-12-24T12:00:01Z', lst_hours: 18.50743 })).toEqual([]);
  });

  it('rejects anything beyond that', () => {
    expect(mismatchesOf(withPosition({ alt_deg: 12.3458 }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ ra_deg: 0.0001 }))).toHaveLength(1);
    expect(mismatchesOf({ ...reference, time: '2026-12-24T12:00:02Z' })).toHaveLength(1);
    expect(mismatchesOf({ ...reference, time: '2026-12-24T12:00:00.000Z' })).toHaveLength(1);
    expect(mismatchesOf({ ...reference, lst_hours: 18.50744 })).toHaveLength(1);
    expect(mismatchesOf(withPosition({ next_rise: '2026-12-24T13:00:00Z' }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ is_up: false }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ object: { id: 'a', ra_deg: 10.0001 } }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ extra: 1 }))).toHaveLength(1);
    expect(mismatchesOf({ ...reference, positions: [] })).toHaveLength(1);
    expect(mismatchesOf(withPosition({ alt_deg: Number.NaN }))).toHaveLength(1);
  });
});

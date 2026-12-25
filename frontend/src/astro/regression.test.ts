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

const catalogue = decodeObjects(OBJECTS_FILE, FILES[OBJECTS_FILE]);
const cases = Object.entries(FILES)
  .filter(([file]) => file !== OBJECTS_FILE)
  .map(([file, content]) => decodeCase(file, content, catalogue));

function answer(reference: ReferenceCase): unknown {
  switch (reference.operation) {
    case 'sky':
      return computeSky(reference.objects, reference.query);
    case 'passes':
      return computePasses(reference.objects, reference.query);
    case 'track': {
      const object = reference.objects.find((candidate) => candidate.id === reference.objectId);
      if (object === undefined) throw new Error(`${reference.file}: no object ${reference.objectId}`);
      return computeTrack(object, reference.query);
    }
  }
}

function compare(reference: ReferenceCase): Comparison {
  const comparison = emptyComparison();
  compareResults(answer(reference), reference.expected, reference.file, comparison);
  return comparison;
}

describe('the sky service against its frozen expected outputs', () => {
  it('has the whole fixture set to compare with', () => {
    expect(catalogue).toHaveLength(49);
    expect(catalogue.filter((object) => object.source === 'solar_system').map((object) => object.id)).toEqual([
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
    expect(count('sky')).toBe(24);
    expect(count('passes')).toBe(21);
    expect(count('track')).toBe(10);
  });

  it('has the rarer ways through the beam among them, in fixtures with objects of their own', () => {
    const rows = cases.flatMap((reference) =>
      reference.operation === 'passes' && reference.objects !== catalogue
        ? computePasses(reference.objects, reference.query).beam_culminations.map((row) => ({
            ...row,
            isSouthern: reference.query.lat < 0,
          }))
        : [],
    );
    const crossings = rows.filter(({ crossing }) => crossing.kind === 'crossing');
    const ofBodies = crossings.filter(({ object }) => object.source === 'solar_system');
    const lower = crossings.filter(({ culmination }) => culmination === 'lower');
    expect(rows.filter(({ crossing }) => crossing.kind === 'stays').length).toBeGreaterThan(0);
    // Within five degrees of the pole.
    expect(crossings.filter(({ object }) => Math.abs(object.dec_deg ?? 0) > 85).length).toBeGreaterThan(0);
    expect(lower.length).toBeGreaterThan(10);
    expect(lower.filter(({ object }) => object.id === 'moon').length).toBeGreaterThan(0);
    for (const list of [crossings, ofBodies]) {
      expect(list.filter((row) => row.starts_before_window).length).toBeGreaterThan(0);
      expect(list.filter((row) => row.ends_after_window).length).toBeGreaterThan(0);
    }
    expect(crossings.filter((row) => row.isSouthern && row.culmination === 'upper').length).toBeGreaterThan(0);
    expect(crossings.filter((row) => row.isSouthern && row.culmination === 'lower').length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.reaches_min_alt))).toEqual(new Set([true, false]));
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
    expect(mismatchesOf(withPosition({ reaches_min_alt: true }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ object: { id: 'a', ra_deg: 10.0001 } }))).toHaveLength(1);
    expect(mismatchesOf(withPosition({ extra: 1 }))).toHaveLength(1);
    expect(mismatchesOf({ ...reference, positions: [] })).toHaveLength(1);
    expect(mismatchesOf(withPosition({ alt_deg: Number.NaN }))).toHaveLength(1);
  });
});

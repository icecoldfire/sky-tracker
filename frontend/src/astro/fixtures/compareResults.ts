// Comparison of a result of the sky service with the frozen expected output for the same
// query (test support for `regression.test.ts`).
//
// The two must have the same structure — the same fields, the same number of positions, passes,
// transits and points in the same order, `null` in the same places, the same strings and flags.
// Computed numbers may differ by the rounding of the last reported digit, because the sines and
// cosines of two JavaScript engines may differ in their last bit and a value can sit on the edge
// of a rounding step: one unit of the fourth decimal for angles, of the fifth for the sidereal
// time, and one second for timestamps. Anything else must be identical.

import { FULL_TURN_DEG } from '../angles';
import { HOURS_PER_DAY, MS_PER_SECOND } from '../time';

/** How the values of a field are compared. */
interface Quantity {
  /** Name of the unit, for reports. */
  readonly unit: string;
  /** Number of reported steps per unit: 10⁴ for angles in degrees with four decimals. */
  readonly stepsPerUnit: number;
  /** Length of the circle the value lives on, in its unit; `null` for a value that does not wrap. */
  readonly period: number | null;
}

/** Largest difference allowed, in reported steps (and in seconds for timestamps). */
const TOLERANCE_STEPS = 1;

const ANGLE: Quantity = { unit: '°', stepsPerUnit: 1e4, period: null };
const CIRCULAR_ANGLE: Quantity = { unit: '°', stepsPerUnit: 1e4, period: FULL_TURN_DEG };
const SIDEREAL_HOURS: Quantity = { unit: 'h', stepsPerUnit: 1e5, period: HOURS_PER_DAY };

/** The computed numeric fields of the results. Every other number must be identical. */
const QUANTITIES: ReadonlyMap<string, Quantity> = new Map([
  ['ra_deg', CIRCULAR_ANGLE],
  ['dec_deg', ANGLE],
  ['alt_deg', ANGLE],
  ['az_deg', CIRCULAR_ANGLE],
  ['hour_angle_deg', CIRCULAR_ANGLE],
  ['transit_alt_deg', ANGLE],
  ['transit_az_deg', CIRCULAR_ANGLE],
  ['lower_transit_alt_deg', ANGLE],
  ['lower_transit_az_deg', CIRCULAR_ANGLE],
  ['offset_deg', ANGLE],
  ['max_alt_deg', ANGLE],
  ['lst_hours', SIDEREAL_HOURS],
]);

/** The fields that hold a timestamp. */
const TIME_FIELDS: ReadonlySet<string> = new Set([
  'time',
  'from',
  'to',
  'start',
  'end',
  'next_transit',
  'next_lower_transit',
  'entry',
  'exit',
  'next_rise',
  'next_set',
]);

/** The field that holds a catalogue object, passed through unchanged. */
const OBJECT_FIELD = 'object';

/** A UTC timestamp with whole seconds, as the service writes it. */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The outcome of comparing one or more results. */
export interface Comparison {
  /** Every place where the two differ by more than rounding, as `path: what`. Empty when they agree. */
  readonly mismatches: string[];
  /** The largest difference seen per computed field, keyed by `field (unit)`. */
  readonly worst: Map<string, number>;
  /** Number of computed values (angles, sidereal times, timestamps) that were compared. */
  compared: number;
}

export function emptyComparison(): Comparison {
  return { mismatches: [], worst: new Map(), compared: 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  return JSON.stringify(value);
}

function record(into: Comparison, label: string, difference: number): void {
  into.compared += 1;
  into.worst.set(label, Math.max(into.worst.get(label) ?? 0, difference));
}

function compareQuantity(
  actual: number,
  reference: number,
  field: string,
  quantity: Quantity,
  path: string,
  into: Comparison,
): void {
  const direct = Math.abs(actual - reference);
  const difference = quantity.period === null ? direct : Math.min(direct, quantity.period - direct);
  record(into, `${field} (${quantity.unit})`, difference);
  if (!(Math.round(difference * quantity.stepsPerUnit) <= TOLERANCE_STEPS)) {
    into.mismatches.push(`${path}: ${actual} differs from ${reference} by ${difference} ${quantity.unit}`);
  }
}

function compareTimestamps(actual: string, reference: string, field: string, path: string, into: Comparison): void {
  if (!TIMESTAMP.test(actual) || !TIMESTAMP.test(reference)) {
    into.mismatches.push(`${path}: ${describe(actual)} or ${describe(reference)} is not a whole-second UTC timestamp`);
    return;
  }
  const seconds = Math.abs(Date.parse(actual) - Date.parse(reference)) / MS_PER_SECOND;
  record(into, `${field} (s)`, seconds);
  if (!(seconds <= TOLERANCE_STEPS)) {
    into.mismatches.push(`${path}: ${actual} differs from ${reference} by ${seconds} s`);
  }
}

/** Whether two JSON values are identical throughout (the two zeros count as the same number). */
function identical(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => identical(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && identical(a[key], b[key]));
  }
  return a === b;
}

function compareValues(actual: unknown, reference: unknown, field: string, path: string, into: Comparison): void {
  if (field === OBJECT_FIELD) {
    if (!identical(actual, reference)) into.mismatches.push(`${path}: the objects differ`);
    return;
  }
  if (Array.isArray(actual) && Array.isArray(reference)) {
    if (actual.length !== reference.length) {
      into.mismatches.push(`${path}: ${actual.length} items instead of ${reference.length}`);
      return;
    }
    actual.forEach((item, index) => {
      compareValues(item, reference[index], field, `${path}[${index}]`, into);
    });
    return;
  }
  if (isRecord(actual) && isRecord(reference)) {
    const actualKeys = Object.keys(actual).sort();
    const referenceKeys = Object.keys(reference).sort();
    if (!identical(actualKeys, referenceKeys)) {
      into.mismatches.push(`${path}: fields ${actualKeys.join(',')} instead of ${referenceKeys.join(',')}`);
      return;
    }
    for (const key of referenceKeys) {
      compareValues(actual[key], reference[key], key, `${path}.${key}`, into);
    }
    return;
  }
  const quantity = QUANTITIES.get(field);
  if (quantity !== undefined && typeof actual === 'number' && typeof reference === 'number') {
    compareQuantity(actual, reference, field, quantity, path, into);
    return;
  }
  if (TIME_FIELDS.has(field) && typeof actual === 'string' && typeof reference === 'string') {
    compareTimestamps(actual, reference, field, path, into);
    return;
  }
  // Everything else — flags, visibility, a `null` against a timestamp, echoed parameters — must
  // be the same value.
  if (actual !== reference) into.mismatches.push(`${path}: ${describe(actual)} instead of ${describe(reference)}`);
}

/**
 * Compare a result of the service (`actual`) with the expected one (`reference`), adding what
 * is found to `into`. `path` names the result in the reported mismatches.
 */
export function compareResults(actual: unknown, reference: unknown, path: string, into: Comparison): void {
  compareValues(actual, reference, '', path, into);
}

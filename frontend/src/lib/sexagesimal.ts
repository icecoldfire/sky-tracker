// Parsing of user-typed coordinates.
//
// Right ascension: a single plain number is decimal DEGREES ("350.85"); two or three numbers, or
// one marked "h", are sexagesimal HOURS ("23 23 24", "23h23m24s", "23:23:24.5").
// Declination: decimal degrees ("58.8", "-5.39") or sexagesimal degrees ("+58 48 54",
// "-05° 23′ 28″", "−5:23:28"). The decimal mark is a point or a comma, whatever the language of
// the page; hours may be marked "h" or, as in Dutch, "u".

import { DEG_PER_HOUR, FULL_TURN_DEG, fromSexagesimal, MAX_DEC_DEG } from '../astro/angles';
import { HOURS_PER_DAY } from '../astro/time';
import type { Problem } from '../model/problem';

export type ParseResult = { ok: true; value: number } | { ok: false; error: Problem };

const fail = (error: Problem): ParseResult => ({ ok: false, error });

const MAX_FIELD = 60;
const TYPED_MINUS = /^[\u2212\u2013\u2014]/;

/** What the first field counts. */
type WholeUnit = 'hours' | 'degrees';

/** Place of a field: whole hours or degrees, minutes, seconds. */
const WHOLE = 0;
const MINUTES = 1;
const SECONDS = 2;

/** One number with the mark behind it, if any; the double apostrophe comes before the single one. */
const FIELD = /(\d+(?:[.,]\d*)?|[.,]\d+)\s*(''|[a-z\u00b0\u2032\u2033'":])?\s*/iy;

/** The marks a field can carry, with the place in the coordinate each stands for. */
const PLACE_OF_MARK: ReadonlyMap<string, number> = new Map([
  ['h', WHOLE],
  ['u', WHOLE],
  ['d', WHOLE],
  ['\u00b0', WHOLE],
  ['m', MINUTES],
  ['\u2032', MINUTES],
  ["'", MINUTES],
  ['s', SECONDS],
  ['\u2033', SECONDS],
  ['"', SECONDS],
  ["''", SECONDS],
]);
const WHOLE_UNIT_OF_MARK: ReadonlyMap<string, WholeUnit> = new Map([
  ['h', 'hours'],
  ['u', 'hours'],
  ['d', 'degrees'],
  ['\u00b0', 'degrees'],
]);
const SEPARATOR = ':';

interface Fields {
  negative: boolean;
  /** Whole hours or degrees, minutes and seconds; zero for a place that is not given. */
  values: [whole: number, minutes: number, seconds: number];
  /** How many numbers were given. */
  count: number;
  /** What the mark on the first number says it counts, or null when it has none. */
  unit: WholeUnit | null;
}

/**
 * Reads "\u00b1a b c", where each number may carry a mark for its place and only the last may have
 * decimals. The places must come in order, starting with whole hours or degrees: "23m" alone and
 * "5s 3h" are no coordinates. Null for anything else.
 */
function readFields(input: string): Fields | null {
  const text = input.trim().replace(TYPED_MINUS, '-');
  const signed = /^[+-]/.test(text);
  const body = (signed ? text.slice(1) : text).trim();
  const values: Fields['values'] = [0, 0, 0];
  let unit: WholeUnit | null = null;
  let count = 0;
  let nextPlace = WHOLE;
  let decimals = false;
  let open = true;
  FIELD.lastIndex = 0;
  while (FIELD.lastIndex < body.length) {
    const match = FIELD.exec(body);
    if (match === null || decimals) return null;
    const [, digits = '', mark = ''] = match;
    const key = mark.toLowerCase();
    const place = key === '' || key === SEPARATOR ? nextPlace : PLACE_OF_MARK.get(key);
    if (place === undefined || place < nextPlace || place > SECONDS || (count === 0 && place !== WHOLE)) return null;
    if (count === 0) unit = WHOLE_UNIT_OF_MARK.get(key) ?? null;
    values[place] = Number(digits.replace(',', '.'));
    decimals = /[.,]/.test(digits);
    open = key === SEPARATOR;
    nextPlace = place + 1;
    count += 1;
  }
  // Nothing at all, or a colon with nothing behind it.
  if (open) return null;
  return { negative: text.startsWith('-'), values, count, unit };
}

/** The decimal value of the fields, or null when the minutes or seconds are not below 60. */
function combine([whole, minutes, seconds]: Fields['values']): number | null {
  return minutes < MAX_FIELD && seconds < MAX_FIELD ? fromSexagesimal(whole, minutes, seconds) : null;
}

/** Parses a right ascension; returns decimal degrees in [0, 360). */
export function parseRa(input: string): ParseResult {
  if (input.trim() === '') return fail({ code: 'ra_required' });
  const fields = readFields(input);
  if (fields === null) return fail({ code: 'ra_format' });
  if (fields.negative) return fail({ code: 'ra_negative' });
  const combined = combine(fields.values);
  if (combined === null) return fail({ code: 'ra_minutes' });

  // Without a mark to tell, one number is in degrees and several are in hours.
  const unit = fields.unit ?? (fields.count === 1 ? 'degrees' : 'hours');
  if (unit === 'hours') {
    return combined < HOURS_PER_DAY ? { ok: true, value: combined * DEG_PER_HOUR } : fail({ code: 'ra_hours_range' });
  }
  return combined < FULL_TURN_DEG ? { ok: true, value: combined } : fail({ code: 'ra_degrees_range' });
}

/** Parses a declination; returns decimal degrees in [-90, 90]. */
export function parseDec(input: string): ParseResult {
  if (input.trim() === '') return fail({ code: 'dec_required' });
  const fields = readFields(input);
  if (fields === null || fields.unit === 'hours') return fail({ code: 'dec_format' });
  const combined = combine(fields.values);
  if (combined === null) return fail({ code: 'dec_minutes' });
  if (combined > MAX_DEC_DEG) return fail({ code: 'dec_range' });
  return { ok: true, value: fields.negative && combined !== 0 ? -combined : combined };
}

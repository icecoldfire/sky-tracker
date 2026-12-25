// Times and angles written in digits, the same in every language, and the instants behind them.
// What depends on the language (decimal mark, names of days, words) is in `../i18n/formatter`.

import { HOURS_PER_DAY, MINUTES_PER_DAY, SECONDS_PER_DAY } from '../astro/time';
import { MINUTES_PER_HOUR } from './duration';

export type TimeZoneMode = 'utc' | 'local';

export const DASH = '\u2014';
export const MINUS = '\u2212';

const SECONDS_PER_HOUR = SECONDS_PER_DAY / HOURS_PER_DAY;
const SECONDS_PER_MINUTE = SECONDS_PER_DAY / MINUTES_PER_DAY;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Whether there is a number to show. */
export const isNumber = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined && Number.isFinite(value);

export interface Sexagesimal {
  negative: boolean;
  whole: number;
  minutes: number;
  seconds: number;
}

/** Splits |value| into whole / minutes / seconds, with seconds rounded to `secDigits` and carried. */
export function toSexagesimal(value: number, secDigits: number): Sexagesimal {
  const scale = 10 ** secDigits;
  const totalUnits = Math.round(Math.abs(value) * SECONDS_PER_HOUR * scale);
  const perWhole = SECONDS_PER_HOUR * scale;
  const perMinute = SECONDS_PER_MINUTE * scale;
  const whole = Math.floor(totalUnits / perWhole);
  const rest = totalUnits - whole * perWhole;
  const minutes = Math.floor(rest / perMinute);
  return { negative: value < 0 && totalUnits > 0, whole, minutes, seconds: (rest - minutes * perMinute) / scale };
}

/** Declination in degrees → "+58° 48′ 54″". */
export function formatDec(decDeg: number | null | undefined): string {
  if (!isNumber(decDeg)) return DASH;
  const { negative, whole, minutes, seconds } = toSexagesimal(decDeg, 0);
  return `${negative ? MINUS : '+'}${pad2(whole)}° ${pad2(minutes)}′ ${pad2(seconds)}″`;
}

/** Hours of any size brought within one day, 0..24. */
const withinDay = (hours: number): number => ((hours % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;

/** Sidereal time in hours → "14:32:07" (the second it is in, like a clock). */
export function formatLstSeconds(hours: number | null | undefined): string {
  if (!isNumber(hours)) return DASH;
  const total = Math.floor(withinDay(hours) * SECONDS_PER_HOUR) % SECONDS_PER_DAY;
  const minutes = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  return `${pad2(Math.floor(total / SECONDS_PER_HOUR))}:${pad2(minutes)}:${pad2(total % SECONDS_PER_MINUTE)}`;
}

/** Sidereal time in hours → "14:32" (rounded to the minute). */
export function formatLst(hours: number | null | undefined): string {
  if (!isNumber(hours)) return DASH;
  const total = Math.round(withinDay(hours) * MINUTES_PER_HOUR) % MINUTES_PER_DAY;
  return `${pad2(Math.floor(total / MINUTES_PER_HOUR))}:${pad2(total % MINUTES_PER_HOUR)}`;
}

/** An instant as the app writes it: ISO-8601 UTC with whole seconds, "2026-12-24T18:30:00Z". */
export function toInstant(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

export function toDate(value: string | Date | number): Date {
  return value instanceof Date ? value : new Date(value);
}

export const isValidDate = (date: Date): boolean => !Number.isNaN(date.getTime());

type PartReader = (type: Intl.DateTimeFormatPartTypes) => string;

/** Making an `Intl.DateTimeFormat` is slow and an animation needs some every frame, so they are kept. */
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * The parts of an instant as a locale writes them, on a 24-hour clock. `timeZone` overrides the
 * browser's zone in local mode (used by tests).
 */
export function datePartsIn(
  locale: string,
  date: Date,
  mode: TimeZoneMode,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
): PartReader {
  const zone = mode === 'utc' ? 'UTC' : timeZone;
  const key = JSON.stringify([locale, zone, options]);
  let format = dateFormats.get(key);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale, {
      ...options,
      hourCycle: 'h23',
      ...(zone === undefined ? {} : { timeZone: zone }),
    });
    dateFormats.set(key, format);
  }
  const parts = format.formatToParts(date);
  return (type) => parts.find((part) => part.type === type)?.value ?? '';
}

/** The locale used where only digits are asked for, which are the same in all of the app's languages. */
const DIGITS_LOCALE = 'en-GB';

/** "19:42". */
export function formatClock(
  value: string | Date | number | null | undefined,
  mode: TimeZoneMode,
  timeZone?: string,
): string {
  if (value === null || value === undefined) return DASH;
  const date = toDate(value);
  if (!isValidDate(date)) return DASH;
  const part = datePartsIn(DIGITS_LOCALE, date, mode, { hour: '2-digit', minute: '2-digit' }, timeZone);
  return `${part('hour')}:${part('minute')}`;
}

/** "19:42:07". */
export function formatClockSeconds(value: Date, mode: TimeZoneMode, timeZone?: string): string {
  if (!isValidDate(value)) return DASH;
  const options = { hour: '2-digit', minute: '2-digit', second: '2-digit' } as const;
  const part = datePartsIn(DIGITS_LOCALE, value, mode, options, timeZone);
  return `${part('hour')}:${part('minute')}:${part('second')}`;
}

/** Calendar-day key ("2026-12-24") in the given zone; used to detect day changes. */
export function dayKey(value: string | Date | number, mode: TimeZoneMode, timeZone?: string): string {
  const date = toDate(value);
  if (!isValidDate(date)) return '';
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  const part = datePartsIn(DIGITS_LOCALE, date, mode, options, timeZone);
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Value for `<input type="datetime-local">` in the given zone: "2026-12-24T19:42". */
export function toDateTimeInputValue(date: Date, mode: TimeZoneMode): string {
  if (!isValidDate(date)) return '';
  if (mode === 'utc') return date.toISOString().slice(0, 16);
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  );
}

const DATE_TIME_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Parses a `datetime-local` value as UTC or browser-local time. Returns null for anything else and
 * for a date or time that does not exist (31 February, 24:00). A local time that is skipped when
 * summer time starts does count: it is read as the same moment after the change.
 */
export function fromDateTimeInputValue(value: string, mode: TimeZoneMode): Date | null {
  const match = DATE_TIME_INPUT.exec(value);
  if (match === null) return null;
  // The seconds are optional, and then their group is undefined.
  const fields: (string | undefined)[] = match.slice(1);
  const [year = 0, month = 0, day = 0, hours = 0, minutes = 0, seconds = 0] = fields.map((field) => Number(field ?? 0));
  const utc = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds));
  // A field out of its range carries over into the next one: the date then reads back differently.
  const exists =
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day &&
    utc.getUTCHours() === hours &&
    utc.getUTCMinutes() === minutes &&
    utc.getUTCSeconds() === seconds;
  if (!exists) return null;
  return mode === 'utc' ? utc : new Date(year, month - 1, day, hours, minutes, seconds);
}

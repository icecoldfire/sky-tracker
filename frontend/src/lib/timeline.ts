// The planned window drawn along an axis: bars, rows and ticks; and the schedule of its transits.

import { HOURS_PER_DAY } from '../astro/time';
import type { CulminationKind, Pass, SkyObject, Transit, WindowCulmination } from '../model/types';
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from './duration';
import type { TimeZoneMode } from './format';

/** Position of an instant inside [from, to] as a 0..1 fraction (unclamped; NaN-safe → 0). */
export function timeToFraction(timeMs: number, fromMs: number, toMs: number): number {
  const span = toMs - fromMs;
  if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(timeMs)) return 0;
  return (timeMs - fromMs) / span;
}

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

interface BarGeometry {
  /** Left edge, 0..1. */
  left: number;
  /** Width, 0..1. */
  width: number;
}

export function passGeometry(pass: Pass, fromMs: number, toMs: number): BarGeometry {
  const start = clamp01(timeToFraction(Date.parse(pass.start), fromMs, toMs));
  const end = clamp01(timeToFraction(Date.parse(pass.end), fromMs, toMs));
  return { left: start, width: Math.max(0, end - start) };
}

interface TimelineRow {
  object: SkyObject;
  passes: Pass[];
  /**
   * Earliest transit of the passes, ms since epoch; without passes the earliest culmination from
   * which the object is in the beam. Null when no pass contains a transit.
   */
  firstTransitMs: number | null;
}

/**
 * Groups passes per object and orders the rows by the earliest transit in the window of any of
 * the object's passes. Objects whose passes contain no transit come last, ordered by first pass
 * start; ties fall back to the name. An object that has no pass but does cross the beam, below the
 * minimum altitude, has a row for that: `culminations` are those that matter for the beam.
 */
export function buildTimelineRows(
  passes: readonly Pass[],
  culminations: readonly WindowCulmination[] = [],
): TimelineRow[] {
  const byId = new Map<string, TimelineRow & { firstStartMs: number }>();
  for (const pass of passes) {
    const startMs = Date.parse(pass.start);
    const firstTransit = pass.transits[0];
    const transitMs = firstTransit === undefined ? null : Date.parse(firstTransit.time);
    const row = byId.get(pass.object.id);
    if (!row) {
      byId.set(pass.object.id, {
        object: pass.object,
        passes: [pass],
        firstTransitMs: transitMs,
        firstStartMs: startMs,
      });
      continue;
    }
    row.passes.push(pass);
    row.firstStartMs = Math.min(row.firstStartMs, startMs);
    if (transitMs !== null && (row.firstTransitMs === null || transitMs < row.firstTransitMs)) {
      row.firstTransitMs = transitMs;
    }
  }
  for (const { object, transit, crossing } of culminations) {
    if (crossing.kind === 'miss' || byId.has(object.id)) continue;
    // They come in time order, so the first of an object is its earliest.
    const transitMs = Date.parse(transit.time);
    byId.set(object.id, { object, passes: [], firstTransitMs: transitMs, firstStartMs: transitMs });
  }
  return [...byId.values()]
    .sort((a, b) => {
      if (a.firstTransitMs !== null && b.firstTransitMs !== null) {
        if (a.firstTransitMs !== b.firstTransitMs) return a.firstTransitMs - b.firstTransitMs;
      } else if (a.firstTransitMs !== null) {
        return -1;
      } else if (b.firstTransitMs !== null) {
        return 1;
      } else if (a.firstStartMs !== b.firstStartMs) {
        return a.firstStartMs - b.firstStartMs;
      }
      return a.object.name.localeCompare(b.object.name);
    })
    .map(({ object, passes: p, firstTransitMs }) => ({
      object,
      passes: [...p].sort((x, y) => Date.parse(x.start) - Date.parse(y.start)),
      firstTransitMs,
    }));
}

export interface ScheduleEntry {
  object: SkyObject;
  transit: Transit;
  /** Whether the transit is the upper passage of the meridian or the one below the pole. */
  culmination: CulminationKind;
  /** The pass the transit belongs to; null when it belongs to none in the window. */
  pass: Pass | null;
}

/** Order of the schedule: by time, then by name. */
export function compareEntries(a: ScheduleEntry, b: ScheduleEntry): number {
  return Date.parse(a.transit.time) - Date.parse(b.transit.time) || a.object.name.localeCompare(b.object.name);
}

/** One entry per upper transit of every pass (passes without one contribute none), by time. */
export function buildTransitSchedule(passes: readonly Pass[]): ScheduleEntry[] {
  return passes
    .flatMap((pass) =>
      pass.transits.map((transit) => ({ object: pass.object, transit, culmination: 'upper' as const, pass })),
    )
    .sort(compareEntries);
}

/** Steps within a day; each divides it, so that every day has its ticks at the same hours. */
const HOUR_STEPS = [1, 2, 3, 6, 12] as const;
const DEFAULT_MAX_TICKS = 8;

/**
 * Smallest tick step in hours, one of `HOUR_STEPS` or a whole number of days, that yields at most
 * `maxTicks` ticks for the span wherever it starts. Both ends may carry a tick, so a span of n
 * steps has room for n + 1.
 */
export function tickStepHours(spanMs: number, maxTicks = DEFAULT_MAX_TICKS): number {
  const fits = (step: number): boolean => Math.floor(spanMs / (step * MS_PER_HOUR)) + 1 <= maxTicks;
  return HOUR_STEPS.find(fits) ?? (Math.floor(spanMs / MS_PER_DAY / maxTicks) + 1) * HOURS_PER_DAY;
}

export interface AxisTick {
  timeMs: number;
  /** The tick marks the start of a calendar day. */
  dayStart: boolean;
}

/** A calendar day as its number since the epoch, whatever the zone: one more is the next day. */
function calendarDay(timeMs: number, tz: TimeZoneMode): number {
  const date = new Date(timeMs);
  const midnightUtc =
    tz === 'utc'
      ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      : Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return midnightUtc / MS_PER_DAY;
}

/**
 * The instant of a round `hour` on a calendar day, or null when the clock skips it because summer
 * time starts. Hour 0 stands for the start of the day: where the clock goes forward at midnight
 * that is the instant it reads 01:00, which is then not given again for hour 1. An hour that
 * comes twice, when summer time ends, gives the first.
 */
function clockHour(day: number, hour: number, tz: TimeZoneMode): number | null {
  const date = new Date(day * MS_PER_DAY);
  const [year, month, dayOfMonth] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
  if (tz === 'utc') return Date.UTC(year, month, dayOfMonth, hour);
  const dayStart = new Date(year, month, dayOfMonth);
  // A place that changes sides of the date line skips a whole day: it has no start and no hours.
  if (dayStart.getDate() !== dayOfMonth) return null;
  if (hour === 0) return dayStart.getTime();
  const local = new Date(year, month, dayOfMonth, hour);
  const exists = local.getHours() === hour && local.getMinutes() === 0;
  return exists && local.getTime() > dayStart.getTime() ? local.getTime() : null;
}

/**
 * The time from `fromMs` to `toMs`, with what the clock skips in between counted in: a night in
 * which summer time starts has an hour less, but as many round hours to mark. A change at `fromMs`
 * itself counts, because the start of the day may be there.
 */
function spanOnClock(fromMs: number, toMs: number, tz: TimeZoneMode): number {
  if (tz === 'utc') return toMs - fromMs;
  const skippedMinutes = new Date(fromMs - 1).getTimezoneOffset() - new Date(toMs).getTimezoneOffset();
  return toMs - fromMs + Math.max(0, skippedMinutes) * MS_PER_MINUTE;
}

/**
 * Ticks inside [from, to] at round clock hours of the zone, taken from the calendar day by day, so
 * that they stay on round hours and on midnight across a change to or from summer time. There are at
 * most `maxTicks`, in order and each at an instant of its own.
 */
export function axisTicks(
  fromMs: number,
  toMs: number,
  tz: TimeZoneMode,
  maxTicks = DEFAULT_MAX_TICKS,
): AxisTick[] {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return [];
  const stepHours = tickStepHours(spanOnClock(fromMs, toMs, tz), maxTicks);
  const stepDays = Math.max(1, stepHours / HOURS_PER_DAY);
  const ticks: AxisTick[] = [];
  for (let day = calendarDay(fromMs, tz); day <= calendarDay(toMs, tz); day++) {
    if (day % stepDays !== 0) continue;
    for (let hour = 0; hour < HOURS_PER_DAY; hour += stepHours) {
      const timeMs = clockHour(day, hour, tz);
      if (timeMs !== null && timeMs >= fromMs && timeMs <= toMs) ticks.push({ timeMs, dayStart: hour === 0 });
    }
  }
  return ticks;
}

/**
 * The part of [startMs, endMs] that lies inside [fromMs, toMs], as `left` and `width` fractions
 * of that outer span; null when they do not overlap or the outer span is empty.
 */
export function intervalWithin(
  startMs: number,
  endMs: number,
  fromMs: number,
  toMs: number,
): { left: number; width: number } | null {
  if (toMs <= fromMs || endMs < fromMs || startMs > toMs) return null;
  const left = clamp01(timeToFraction(startMs, fromMs, toMs));
  const right = clamp01(timeToFraction(endMs, fromMs, toMs));
  return { left, width: right - left };
}

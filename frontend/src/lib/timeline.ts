// The planned window drawn along an axis: bars, rows and ticks; and the schedule of its transits.

import { HOURS_PER_DAY } from '../astro/time';
import type { Pass, SkyObject, Transit } from '../model/types';
import { MS_PER_DAY, MS_PER_HOUR } from './duration';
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
  /** Earliest transit in the window, ms since epoch; null when no pass contains a transit. */
  firstTransitMs: number | null;
}

/**
 * Groups passes per object and orders the rows by the earliest transit in the window of any of
 * the object's passes. Objects whose passes contain no transit come last, ordered by first pass
 * start; ties fall back to the name.
 */
export function buildTimelineRows(passes: readonly Pass[]): TimelineRow[] {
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
  culmination: 'upper' | 'lower';
  /** The pass the transit belongs to. */
  pass: Pass;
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

const LARGEST_TICK_STEP_H = 168;
const TICK_STEPS_H = [1, 2, 3, 6, 12, 24, 48, 72, LARGEST_TICK_STEP_H] as const;
const DEFAULT_MAX_TICKS = 8;

/** Tick step in hours that yields at most `maxTicks` ticks for the span. */
export function tickStepHours(spanMs: number, maxTicks = DEFAULT_MAX_TICKS): number {
  return TICK_STEPS_H.find((step) => spanMs / (step * MS_PER_HOUR) <= maxTicks) ?? LARGEST_TICK_STEP_H;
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
 * The instant the clock reads `hour` on a calendar day, or null when it skips that hour because
 * summer time starts. Hour 0 always gives an instant, the start of the day. An hour that comes
 * twice, when summer time ends, gives the first.
 */
function clockHour(day: number, hour: number, tz: TimeZoneMode): number | null {
  const date = new Date(day * MS_PER_DAY);
  const [year, month, dayOfMonth] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
  if (tz === 'utc') return Date.UTC(year, month, dayOfMonth, hour);
  const local = new Date(year, month, dayOfMonth, hour);
  return hour === 0 || local.getHours() === hour ? local.getTime() : null;
}

/**
 * Ticks inside [from, to] at round clock hours of the zone, taken from the calendar day by day, so
 * that they stay on round hours and on midnight across a change to or from summer time.
 */
export function axisTicks(
  fromMs: number,
  toMs: number,
  tz: TimeZoneMode,
  maxTicks = DEFAULT_MAX_TICKS,
): AxisTick[] {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return [];
  const stepHours = tickStepHours(toMs - fromMs, maxTicks);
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

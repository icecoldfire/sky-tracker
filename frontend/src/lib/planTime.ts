// The time the page plans for, and moving it by days.

import { fromDateTimeInputValue, toDateTimeInputValue } from './format';
import type { TimeZoneMode } from './format';
import { MS_PER_DAY, MS_PER_MINUTE } from './duration';
import { PICKER_MAX, PICKER_MIN } from './settings';

/** A reading of the clock, whatever the day. */
interface TimeOfDay {
  readonly hours: number;
  readonly minutes: number;
}

/**
 * A moment planned for. It remembers the time of day it was chosen as: on the night summer time
 * starts a chosen 02:30 does not exist and `instant` is an hour later, but a step to another day
 * goes to 02:30 again.
 */
export interface PlannedTime {
  readonly instant: Date;
  readonly timeOfDay: TimeOfDay;
  /** The zone `timeOfDay` was read in; in another one it means nothing. */
  readonly tz: TimeZoneMode;
}

const timeOfDayAt = (instant: Date, tz: TimeZoneMode): TimeOfDay =>
  tz === 'utc'
    ? { hours: instant.getUTCHours(), minutes: instant.getUTCMinutes() }
    : { hours: instant.getHours(), minutes: instant.getMinutes() };

/** The moment `instant`, at the time of day the clock of the zone shows then. */
export function plannedAt(instant: Date, tz: TimeZoneMode): PlannedTime {
  return { instant, timeOfDay: timeOfDayAt(instant, tz), tz };
}

/** The moment a date-time field stands for in the given zone, or null when it holds no valid one. */
export function plannedFromInput(value: string, tz: TimeZoneMode): PlannedTime | null {
  const instant = fromDateTimeInputValue(value, tz);
  // Read as UTC, where every time exists, the fields come back as they were typed.
  const typed = fromDateTimeInputValue(value, 'utc');
  return instant === null || typed === null ? null : { instant, timeOfDay: timeOfDayAt(typed, 'utc'), tz };
}

/** The instants the date-time picker accepts, read in the given zone. */
function pickerRange(tz: TimeZoneMode): { min: number; max: number } {
  const min = fromDateTimeInputValue(PICKER_MIN, tz);
  const max = fromDateTimeInputValue(PICKER_MAX, tz);
  if (min === null || max === null) throw new Error('PICKER_MIN / PICKER_MAX are not valid date-times');
  return { min: min.getTime(), max: max.getTime() };
}

/** `instant` moved by calendar days in the given zone, to the time of day given; the seconds stay. */
function moveDays(instant: Date, days: number, { hours, minutes }: TimeOfDay, tz: TimeZoneMode): Date {
  const moved = new Date(instant.getTime());
  if (tz === 'utc') {
    moved.setUTCDate(moved.getUTCDate() + days);
    moved.setUTCHours(hours, minutes);
  } else {
    moved.setDate(moved.getDate() + days);
    moved.setHours(hours, minutes);
  }
  return moved;
}

/**
 * The same clock time `days` calendar days later (or earlier) in the given zone, so that steps
 * across a change of the clock keep to the hour that was chosen, also when they stop on a night
 * that does not have it. The result is clamped to the range the picker accepts.
 */
export function stepDays(from: PlannedTime, days: number, tz: TimeZoneMode): PlannedTime {
  const timeOfDay = from.tz === tz ? from.timeOfDay : timeOfDayAt(from.instant, tz);
  const instant = moveDays(from.instant, days, timeOfDay, tz);
  const { min, max } = pickerRange(tz);
  if (instant.getTime() < min) return plannedAt(new Date(min), tz);
  if (instant.getTime() > max) return plannedAt(new Date(max), tz);
  return { instant, timeOfDay, tz };
}

/**
 * Whether the clock shows the same date and time once more after `instant`, because summer time
 * ends in between. A chosen local time always means the first of the two.
 */
export function comesTwice(instant: Date, tz: TimeZoneMode): boolean {
  if (tz === 'utc') return false;
  const dayLater = new Date(instant.getTime() + MS_PER_DAY);
  const turnedBackMinutes = dayLater.getTimezoneOffset() - instant.getTimezoneOffset();
  if (turnedBackMinutes <= 0) return false;
  const again = new Date(instant.getTime() + turnedBackMinutes * MS_PER_MINUTE);
  return toDateTimeInputValue(again, tz) === toDateTimeInputValue(instant, tz);
}

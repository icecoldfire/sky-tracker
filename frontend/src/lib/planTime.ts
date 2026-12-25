// Moving the page's reference time when planning ahead.

import { fromDateTimeInputValue } from './format';
import type { TimeZoneMode } from './format';
import { PICKER_MAX, PICKER_MIN } from './settings';

/** The instants the date-time picker accepts, read in the given zone. */
function pickerRange(tz: TimeZoneMode): { min: number; max: number } {
  const min = fromDateTimeInputValue(PICKER_MIN, tz);
  const max = fromDateTimeInputValue(PICKER_MAX, tz);
  if (min === null || max === null) throw new Error('PICKER_MIN / PICKER_MAX are not valid date-times');
  return { min: min.getTime(), max: max.getTime() };
}

/**
 * The same clock time `days` calendar days later (or earlier) in the given zone, so that a step
 * across a daylight-saving change still lands on the same wall-clock hour. The result is clamped
 * to the range the picker accepts.
 */
export function stepDays(time: Date, days: number, tz: TimeZoneMode): Date {
  const stepped = new Date(time.getTime());
  if (tz === 'utc') stepped.setUTCDate(stepped.getUTCDate() + days);
  else stepped.setDate(stepped.getDate() + days);
  const { min, max } = pickerRange(tz);
  return new Date(Math.min(max, Math.max(min, stepped.getTime())));
}

// Lengths of time in milliseconds, the unit of JavaScript's clock.

import { HOURS_PER_DAY, MINUTES_PER_DAY, MS_PER_SECOND, SECONDS_PER_DAY } from '../astro/time';

export { MS_PER_SECOND };
export const MINUTES_PER_HOUR = MINUTES_PER_DAY / HOURS_PER_DAY;
export const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;
export const MS_PER_HOUR = MS_PER_DAY / HOURS_PER_DAY;
export const MS_PER_MINUTE = MS_PER_HOUR / MINUTES_PER_HOUR;

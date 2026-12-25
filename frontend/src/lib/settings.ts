// Application-level constants shared by the controls and the calculations they ask for.

import { MS_PER_MINUTE } from './duration';

export const MIN_ALT_MIN = 0;
export const MIN_ALT_MAX = 60;
export const MIN_ALT_DEFAULT = 20;

/** How long the min-altitude slider must rest before the sky is worked out for its value. */
export const SLIDER_DEBOUNCE_MS = 250;

/** How often the "Now" view advances its clock (and therefore works the sky out anew). */
export const LIVE_REFRESH_MS = MS_PER_MINUTE;

/** How long the animated time must rest before the lists and the table are worked out for it. */
export const SETTLE_MS = 250;

/**
 * How long a calculation may take before the page says that it is under way. It is several times
 * what one takes, so that an indication does not flash by at every change of a setting.
 */
export const SLOW_CALCULATION_MS = 400;

/** Lengths of the planned window to choose from, in hours. */
export const PASS_WINDOWS_H = [12, 24, 48, 72, 168] as const;
export const PASS_WINDOW_DEFAULT_HOURS = 24;

/**
 * Bounds for the date-time picker. Positions are computed for the years 1800–2049; the picker
 * stays a day inside that range so the limit holds whichever zone (UTC or local) the value is
 * read in.
 */
export const PICKER_MIN = '1800-01-02T00:00';
export const PICKER_MAX = '2049-12-30T23:59';

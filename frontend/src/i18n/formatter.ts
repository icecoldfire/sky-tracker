// Numbers, angles, durations and dates the way a language writes them.

import { DEG_PER_HOUR, FULL_TURN_DEG, norm360 } from '../astro/angles';
import { HOURS_PER_DAY, MINUTES_PER_DAY, SIDEREAL_DAY_MS } from '../astro/time';
import { sideFromAzimuth } from '../astro/pointing';
import { MINUTES_PER_HOUR, MS_PER_MINUTE } from '../lib/duration';
import {
  DASH,
  datePartsIn,
  dayKey,
  formatClock,
  isNumber,
  isValidDate,
  pad2,
  toDate,
  toSexagesimal,
} from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { numberText } from '../lib/numberText';
import type { ParametersOf } from './messageKeys';
import type { Translator } from './translate';

type Instant = string | Date | number;

/** Time elapsed per degree of hour angle, at the rate of the stars. */
const MS_PER_HOUR_ANGLE_DEG = SIDEREAL_DAY_MS / FULL_TURN_DEG;
/** This close to the meridian an object is "at transit". */
const AT_TRANSIT_MS = MS_PER_MINUTE / 2;
const DEFAULT_DEGREE_DIGITS = 1;
const RA_SECOND_DIGITS = 1;
const COORDINATE_DIGITS = 3;
/** From this many jansky on a flux is written without decimals, and from the second with one. */
const WHOLE_JANSKY_FROM = 10;
const TENTHS_OF_JANSKY_FROM = 1;
/** Windows of up to this many hours are named in hours, longer ones in days. */
const LONGEST_WINDOW_IN_HOURS = 72;

/** The eight points of the compass clockwise from north, as they are called in the messages. */
const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
type CompassPoint = (typeof COMPASS)[number];

function compassPointOf(azDeg: number): CompassPoint {
  return COMPASS[Math.round((norm360(azDeg) / FULL_TURN_DEG) * COMPASS.length) % COMPASS.length] ?? 'n';
}

/**
 * Signed time relative to the upper transit in ms: negative before it, positive after. Before the
 * transit the exact `nextTransit` is used when it is given; otherwise the hour angle is converted
 * at the sidereal rate (slightly off for the Moon, which is fine for a label).
 */
function timeFromTransitMs(hourAngleDeg: number, time?: string, nextTransit?: string): number {
  if (hourAngleDeg < 0 && time !== undefined && nextTransit !== undefined) {
    const until = Date.parse(nextTransit) - Date.parse(time);
    if (Number.isFinite(until) && until >= 0) return -until;
  }
  return hourAngleDeg * MS_PER_HOUR_ANGLE_DEG;
}

export interface Formatter {
  /** A number with exactly `digits` decimals and no grouping, as it is typed into a field: "4,5814". */
  fixed: (value: number, digits: number) => string;
  /** "62.1°", "−4.0°"; `alwaysSign` also marks positive values. What rounds to zero has no sign. */
  deg: (deg: number | null | undefined, digits?: number, alwaysSign?: boolean) => string;
  /** Right ascension in degrees → "23h 23m 24.0s". */
  ra: (raDeg: number | null | undefined) => string;
  /** "1,800 Jy", "45 Jy", "8.6 Jy", "0.20 Jy". */
  flux: (jy: number | null | undefined) => string;
  /** Duration rounded to the minute: "<1m", "14m", "2h 14m", "3d 4h". */
  duration: (ms: number) => string;
  /** Length of a planned window: "24 h", "7 d". */
  windowLength: (hours: number) => string;
  /** "transit in 2h 14m", "transited 1h 03m ago", "at transit". */
  transitPhrase: (hourAngleDeg: number, time?: string, nextTransit?: string) => string;
  /** The nearest of the eight points of the compass: "NE". */
  compass: (azDeg: number) => string;
  /** The side of the zenith something culminates on, as a point of the compass: "S" or "N". */
  culminationSide: (azDeg: number) => string;
  /** "51.190° N, 4.581° E". */
  latLon: (lat: number, lon: number) => string;
  /** "Thu 24 Dec". */
  day: (value: Instant, mode: TimeZoneMode, timeZone?: string) => string;
  /** "Thu 24 Dec 19:42". */
  dateTime: (value: Instant, mode: TimeZoneMode, timeZone?: string) => string;
  /** "Thu 24 Dec 2026 19:42": with the year, for times that may lie far from today. */
  fullDateTime: (value: Instant, mode: TimeZoneMode, timeZone?: string) => string;
  /** "19:42", or "Fri 03:10" when that is another calendar day than the one of `reference`. */
  clockRelative: (
    value: string | null | undefined,
    reference: Instant,
    mode: TimeZoneMode,
    timeZone?: string,
  ) => string;
  /** Short name of the zone in use: "UTC" or, say, "CET". */
  zone: (mode: TimeZoneMode, at: Date, timeZone?: string) => string;
}

export function createFormatter({ locale, t }: Pick<Translator, 'locale' | 't'>): Formatter {
  const numberFormats = new Map<string, Intl.NumberFormat>();
  const decimal = (value: number, digits: number, options: Intl.NumberFormatOptions = {}): string => {
    const key = JSON.stringify([digits, options]);
    let format = numberFormats.get(key);
    if (format === undefined) {
      format = new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        ...options,
      });
      numberFormats.set(key, format);
    }
    // Rounded first, and zero added, so that a negative value that rounds to zero has no sign.
    return numberText(format, Number(value.toFixed(digits)) + 0);
  };
  const fixed = (value: number, digits: number): string => decimal(value, digits, { useGrouping: false });

  const dayParts = (date: Date, mode: TimeZoneMode, timeZone?: string): ParametersOf<'format.day'> => {
    const part = datePartsIn(locale, date, mode, { weekday: 'short', day: 'numeric', month: 'short' }, timeZone);
    return { weekday: part('weekday'), day: part('day'), month: part('month') };
  };

  const duration = (ms: number): string => {
    if (!Number.isFinite(ms)) return DASH;
    const total = Math.round(Math.abs(ms) / MS_PER_MINUTE);
    if (total < 1) return t('format.underMinute');
    const days = Math.floor(total / MINUTES_PER_DAY);
    const hours = Math.floor((total % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
    const minutes = total % MINUTES_PER_HOUR;
    if (days > 0) return hours > 0 ? t('format.daysHours', { days, hours }) : t('format.days', { days });
    if (hours > 0) return t('format.hours', { hours, minutes: pad2(minutes) });
    return t('format.minutes', { minutes });
  };

  return {
    fixed,
    deg: (deg, digits = DEFAULT_DEGREE_DIGITS, alwaysSign = false) =>
      isNumber(deg)
        ? `${decimal(deg, digits, { useGrouping: false, signDisplay: alwaysSign ? 'exceptZero' : 'auto' })}°`
        : DASH,
    ra: (raDeg) => {
      if (!isNumber(raDeg)) return DASH;
      const { whole, minutes, seconds } = toSexagesimal(norm360(raDeg) / DEG_PER_HOUR, RA_SECOND_DIGITS);
      return t('format.rightAscension', {
        hours: pad2(whole % HOURS_PER_DAY),
        minutes: pad2(minutes),
        seconds: decimal(seconds, RA_SECOND_DIGITS, { minimumIntegerDigits: 2 }),
      });
    },
    flux: (jy) => {
      if (!isNumber(jy)) return DASH;
      const size = Math.abs(jy);
      const digits = size >= WHOLE_JANSKY_FROM ? 0 : size >= TENTHS_OF_JANSKY_FROM ? 1 : 2;
      return `${decimal(jy, digits)} Jy`;
    },
    duration,
    windowLength: (hours) =>
      hours > LONGEST_WINDOW_IN_HOURS
        ? t('format.windowDays', { days: hours / HOURS_PER_DAY })
        : t('format.windowHours', { hours }),
    transitPhrase: (hourAngleDeg, time, nextTransit) => {
      const ms = timeFromTransitMs(hourAngleDeg, time, nextTransit);
      if (Math.abs(ms) < AT_TRANSIT_MS) return t('meridian.at');
      return t(ms < 0 ? 'meridian.before' : 'meridian.after', { duration: duration(ms) });
    },
    compass: (azDeg) => t(`compass.${compassPointOf(azDeg)}`),
    culminationSide: (azDeg) => t(sideFromAzimuth(azDeg) === 'south' ? 'compass.s' : 'compass.n'),
    latLon: (lat, lon) =>
      t('format.place', {
        latitude: t(lat < 0 ? 'format.latitudeSouth' : 'format.latitudeNorth', {
          degrees: fixed(Math.abs(lat), COORDINATE_DIGITS),
        }),
        longitude: t(lon < 0 ? 'format.longitudeWest' : 'format.longitudeEast', {
          degrees: fixed(Math.abs(lon), COORDINATE_DIGITS),
        }),
      }),
    day: (value, mode, timeZone) => {
      const date = toDate(value);
      return isValidDate(date) ? t('format.day', dayParts(date, mode, timeZone)) : DASH;
    },
    dateTime: (value, mode, timeZone) => {
      const date = toDate(value);
      if (!isValidDate(date)) return DASH;
      return t('format.dayTime', { ...dayParts(date, mode, timeZone), time: formatClock(date, mode, timeZone) });
    },
    fullDateTime: (value, mode, timeZone) => {
      const date = toDate(value);
      if (!isValidDate(date)) return DASH;
      const year = datePartsIn(locale, date, mode, { year: 'numeric' }, timeZone)('year');
      return t('format.fullDayTime', {
        ...dayParts(date, mode, timeZone),
        year,
        time: formatClock(date, mode, timeZone),
      });
    },
    clockRelative: (value, reference, mode, timeZone) => {
      if (value === null || value === undefined) return DASH;
      const date = toDate(value);
      if (!isValidDate(date)) return DASH;
      const time = formatClock(date, mode, timeZone);
      if (dayKey(date, mode, timeZone) === dayKey(reference, mode, timeZone)) return time;
      const weekday = datePartsIn(locale, date, mode, { weekday: 'short' }, timeZone)('weekday');
      return t('format.weekdayTime', { weekday, time });
    },
    zone: (mode, at, timeZone) => {
      if (mode === 'utc') return t('topBar.utc');
      const name = datePartsIn(locale, at, 'local', { timeZoneName: 'short' }, timeZone)('timeZoneName');
      return name === '' ? t('format.localZone') : name;
    },
  };
}

// The sky service: the sky at an instant, the passes of a window and the track of one object,
// computed here, synchronously and without any I/O.
//
// Every parameter is validated first. The answers have the shapes of `../model/types`: angles
// rounded to four decimals, timestamps as UTC strings with whole seconds.

import type {
  BeamCrossing as BeamCrossingResult,
  BeamCulmination as BeamCulminationResult,
  Pass,
  PassesResult,
  Position,
  PositionBeam,
  SkyObject,
  SkyResult,
  TrackPoint,
  TrackResult,
  Transit as TransitResult,
  WindowCulmination,
} from '../model/types';
import { DEG_PER_HOUR, FULL_TURN_DEG } from './angles';
import { beamAround, beamCulminations, beamTrack } from './beamCrossings';
import type { BeamCrossing, BeamCulmination } from './beamCrossings';
import { BODIES } from './body';
import type { Body } from './body';
import { formatJd } from './clock';
import { MEAN_OF_DATE } from './coords';
import { events, passes } from './events';
import type { Events, PassInterval, Transit } from './events';
import { roundHalfAwayFromZero, totalCompare } from './numeric';
import { BEAM_WIDTH_RANGE, beamOffset, ELEVATION_RANGE, sideFromAzimuth } from './pointing';
import type { Pointing } from './pointing';
import { bodyTarget, createSampler, fixedJ2000, rememberingSampler, sampleTarget } from './target';
import type { Observer, Sample, SampleAt, Target } from './target';
import {
  HOURS_PER_DAY,
  MINUTES_PER_DAY,
  MS_PER_SECOND,
  SECONDS_PER_DAY,
  jdFromUnixSeconds,
  localSiderealDeg,
} from './time';

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

/** The values of a query that carry a name of their own in the messages. */
type AstroNumberField = 'lat' | 'lon' | 'min_alt' | 'hours' | 'elevation' | 'beam_width';
type AstroTimeField = 'time' | 'from';

/**
 * Why a value of a query is not valid, for callers that word the fault themselves (in another
 * language, say). The message of the error says the same in English.
 */
export type AstroInputReason =
  | { readonly code: 'number_range'; readonly field: AstroNumberField; readonly min: number; readonly max: number }
  | { readonly code: 'elevation_not_finite' }
  | { readonly code: 'bad_timestamp'; readonly field: AstroTimeField }
  | { readonly code: 'year_range'; readonly field: AstroTimeField; readonly min: number; readonly max: number }
  | { readonly code: 'step_range'; readonly min: number; readonly max: number }
  | { readonly code: 'unknown_body'; readonly id: string }
  | { readonly code: 'no_coordinates'; readonly id: string };

/** A value of a query is not valid. */
export class AstroInputError extends Error {
  readonly reason: AstroInputReason;

  constructor(message: string, reason: AstroInputReason) {
    super(message);
    this.name = 'AstroInputError';
    this.reason = reason;
  }
}

/**
 * A fault of the computation itself, which no valid input should be able to cause. (A moving body
 * without a culmination is reported by the equally typed `NoCulminationFoundError` of
 * `events.ts`.)
 */
export class AstroInternalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AstroInternalError';
  }
}

// ---------------------------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------------------------

/** Where the observer is. */
interface SiteQuery {
  /** Latitude in degrees, positive north, −90..90. */
  readonly lat: number;
  /** Longitude in degrees, positive east, −180..180. */
  readonly lon: number;
  /** Height above the ellipsoid in metres; it only enters the diurnal parallax. */
  readonly elevationM: number;
}

export interface SkyQuery extends SiteQuery {
  /** Minimum altitude for "observable", degrees, 0..89. */
  readonly minAlt: number;
  /** Where the dishes point, for the crossings of their beam; null when that is not asked. */
  readonly pointing: Pointing | null;
  /** The instant; a fraction of a second is dropped. Years 1800–2049. */
  readonly time: Date;
}

export interface PassesQuery extends SiteQuery {
  /** Minimum altitude for "observable", degrees, 0..89. */
  readonly minAlt: number;
  /** Where the dishes point, for the crossings of their beam; null when that is not asked. */
  readonly pointing: Pointing | null;
  /** Start of the window; a fraction of a second is dropped. Years 1800–2049. */
  readonly from: Date;
  /** Length of the window in hours, 1..168 (fractions allowed). */
  readonly hours: number;
}

export interface TrackQuery extends SiteQuery {
  /** Start of the window; a fraction of a second is dropped. Years 1800–2049. */
  readonly from: Date;
  /** Length of the window in hours, 1..168 (fractions allowed). */
  readonly hours: number;
  /** Spacing of the points in whole minutes, 1..60. */
  readonly stepMin: number;
}

export interface PositionsQuery extends SiteQuery {
  /** The instant, used to the millisecond. Years 1800–2049. */
  readonly time: Date;
}

/** Where one object is at one instant: the positional fields of `Position`, rounded alike. */
export interface InstantPosition {
  id: string;
  ra_deg: number;
  dec_deg: number;
  alt_deg: number;
  az_deg: number;
  /** −180..180, negative = east of the meridian. */
  hour_angle_deg: number;
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

/** An inclusive range of valid values. */
interface Range {
  readonly min: number;
  readonly max: number;
}

const LATITUDE_RANGE: Range = { min: -90, max: 90 };
const LONGITUDE_RANGE: Range = { min: -180, max: 180 };
const MIN_ALT_RANGE: Range = { min: 0, max: 89 };
const HOURS_RANGE: Range = { min: 1, max: 168 };
const STEP_MIN_RANGE: Range = { min: 1, max: 60 };
/** Years for which the embedded VSOP87 series were truncated and verified (1800 AD – 2050 AD). */
const YEAR_RANGE: Range = { min: 1800, max: 2049 };

function contains(range: Range, value: number): boolean {
  return value >= range.min && value <= range.max;
}

/** A number within `range` (which excludes NaN and the infinities). */
function numberInRange(name: AstroNumberField, value: number, range: Range): number {
  if (!contains(range, value)) {
    throw new AstroInputError(`${name} must be a number between ${range.min} and ${range.max}`, {
      code: 'number_range',
      field: name,
      ...range,
    });
  }
  return value;
}

function observerOf(query: SiteQuery): Observer {
  const latDeg = numberInRange('lat', query.lat, LATITUDE_RANGE);
  const lonDeg = numberInRange('lon', query.lon, LONGITUDE_RANGE);
  if (!Number.isFinite(query.elevationM)) {
    throw new AstroInputError('elevation_m must be a finite number', { code: 'elevation_not_finite' });
  }
  return { latDeg, lonDeg, elevationM: query.elevationM };
}

function minAltOf(minAlt: number): number {
  return numberInRange('min_alt', minAlt, MIN_ALT_RANGE);
}

function pointingOf(pointing: Pointing | null): Pointing | null {
  if (pointing === null) return null;
  return {
    elevationDeg: numberInRange('elevation', pointing.elevationDeg, ELEVATION_RANGE),
    direction: pointing.direction,
    beamWidthDeg: numberInRange('beam_width', pointing.beamWidthDeg, BEAM_WIDTH_RANGE),
  };
}

/** Unix time in seconds of an instant within the supported years. */
function unixSecondsOf(name: AstroTimeField, instant: Date): number {
  const milliseconds = instant.getTime();
  if (Number.isNaN(milliseconds)) {
    throw new AstroInputError(`${name} must be an RFC 3339 timestamp such as 2026-12-24T18:30:00Z`, {
      code: 'bad_timestamp',
      field: name,
    });
  }
  if (!contains(YEAR_RANGE, instant.getUTCFullYear())) {
    throw new AstroInputError(`${name} must lie between the years ${YEAR_RANGE.min} and ${YEAR_RANGE.max}`, {
      code: 'year_range',
      field: name,
      ...YEAR_RANGE,
    });
  }
  return milliseconds / MS_PER_SECOND;
}

/**
 * The Julian date of an instant, cut down to the whole second: that is the resolution of every
 * timestamp in the results. The fraction is dropped towards the past, also before 1970.
 */
function wholeSecondJd(name: AstroTimeField, instant: Date): number {
  return jdFromUnixSeconds(Math.floor(unixSecondsOf(name, instant)));
}

/** `hours`, the length of a window, converted to days. */
function windowDays(hours: number): number {
  return numberInRange('hours', hours, HOURS_RANGE) / HOURS_PER_DAY;
}

function stepMinOf(stepMin: number): number {
  if (!Number.isInteger(stepMin) || !contains(STEP_MIN_RANGE, stepMin)) {
    throw new AstroInputError(
      `step_min must be a whole number between ${STEP_MIN_RANGE.min} and ${STEP_MIN_RANGE.max}`,
      { code: 'step_range', ...STEP_MIN_RANGE },
    );
  }
  return stepMin;
}

// ---------------------------------------------------------------------------------------------
// Objects
// ---------------------------------------------------------------------------------------------

/** The ids of the solar-system objects are the names of their bodies. */
function bodyOf(id: string): Body | undefined {
  return BODIES.find((body) => body === id);
}

/**
 * The target to track: a solar-system body, recognised by its source and id, or a fixed source
 * whose J2000 coordinates are reduced to the apparent place at `jd`.
 */
function targetOf(object: SkyObject, jd: number): Target {
  if (object.source === 'solar_system') {
    const body = bodyOf(object.id);
    if (body === undefined) {
      throw new AstroInputError(`'${object.id}' is not a known solar-system body`, {
        code: 'unknown_body',
        id: object.id,
      });
    }
    return bodyTarget(body);
  }
  if (object.ra_deg === null || object.dec_deg === null) {
    throw new AstroInputError(`object '${object.id}' has no coordinates`, { code: 'no_coordinates', id: object.id });
  }
  return fixedJ2000({ raDeg: object.ra_deg, decDeg: object.dec_deg }, jd);
}

// ---------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------

/** Angles are reported with four decimals (0.36″), far below the accuracy of the ephemerides. */
const ANGLE_SCALE = 1e4;
/** Sidereal time is reported in hours with five decimals (0.04 s). */
const HOURS_SCALE = 1e5;

/** Round an angle to the four reported decimals, halves away from zero. */
export function roundAngle(deg: number): number {
  return roundHalfAwayFromZero(deg * ANGLE_SCALE) / ANGLE_SCALE;
}

/** Round an angle that lives in 0..360, keeping it below 360 after rounding. */
export function roundCircular(deg: number): number {
  const rounded = roundAngle(deg);
  return rounded >= FULL_TURN_DEG ? 0 : rounded;
}

function timestamp(jd: number): string {
  const formatted = formatJd(jd);
  if (formatted === null) throw new AstroInternalError(`Julian date ${jd} is not a timestamp`);
  return formatted;
}

/** The positional fields shared by `Position` and {@link InstantPosition}. */
function roundedSample(sample: Sample): Omit<InstantPosition, 'id'> {
  return {
    ra_deg: roundCircular(sample.raDeg),
    dec_deg: roundAngle(sample.decDeg),
    alt_deg: roundAngle(sample.altDeg),
    az_deg: roundCircular(sample.azDeg),
    hour_angle_deg: roundAngle(sample.hourAngleDeg),
  };
}

function positionOf(
  object: SkyObject,
  sample: Sample,
  next: Events,
  beam: PositionBeam | null,
  minAltDeg: number,
): Position {
  return {
    object,
    ...roundedSample(sample),
    is_up: sample.altDeg >= minAltDeg,
    visibility: next.visibility,
    transit_alt_deg: roundAngle(next.nextTransit.altDeg),
    transit_az_deg: next.nextTransit.azDeg,
    next_transit: timestamp(next.nextTransit.jd),
    lower_transit_alt_deg: roundAngle(next.nextLowerTransit.altDeg),
    lower_transit_az_deg: next.nextLowerTransit.azDeg,
    next_lower_transit: timestamp(next.nextLowerTransit.jd),
    next_rise: next.nextRise === null ? null : timestamp(next.nextRise),
    next_set: next.nextSet === null ? null : timestamp(next.nextSet),
    beam,
  };
}

function transitOf(transit: Transit): TransitResult {
  return { time: timestamp(transit.jd), alt_deg: roundAngle(transit.altDeg), az_deg: transit.azDeg };
}

function passOf(object: SkyObject, pass: PassInterval): Pass {
  return {
    object,
    start: timestamp(pass.start),
    end: timestamp(pass.end),
    starts_before_window: pass.startsBeforeWindow,
    ends_after_window: pass.endsAfterWindow,
    transits: pass.transits.map(transitOf),
    lower_transits: pass.lowerTransits.map(transitOf),
    max_alt_deg: roundAngle(pass.maxAltDeg),
  };
}

function crossingOf(crossing: BeamCrossing): BeamCrossingResult {
  return crossing.kind === 'crossing'
    ? { kind: 'crossing', entry: timestamp(crossing.entry), exit: timestamp(crossing.exit) }
    : { kind: crossing.kind };
}

function beamCulminationOf(
  { culmination, transit, crossing }: BeamCulmination,
  pointing: Pointing,
  minAltDeg: number,
): BeamCulminationResult {
  const { distanceDeg, direction } = beamOffset(
    { altDeg: transit.altDeg, side: sideFromAzimuth(transit.azDeg) },
    pointing,
  );
  return {
    culmination,
    transit: transitOf(transit),
    offset_deg: roundAngle(distanceDeg),
    offset_direction: direction,
    below_min_alt: transit.altDeg < minAltDeg,
    crossing: crossingOf(crossing),
  };
}

function trackPoint(jd: number, sample: Sample): TrackPoint {
  return { time: timestamp(jd), alt_deg: roundAngle(sample.altDeg), az_deg: roundCircular(sample.azDeg) };
}

/** Local mean sidereal time in hours with five decimals, kept in 0..24 even when rounding lands on 24. */
function lstHours(lstDeg: number): number {
  const hours = roundHalfAwayFromZero((lstDeg / DEG_PER_HOUR) * HOURS_SCALE) / HOURS_SCALE;
  return hours >= FULL_TURN_DEG / DEG_PER_HOUR ? 0 : hours;
}

/**
 * Order of two strings by their Unicode code points, which is also the order of their UTF-8
 * bytes. JavaScript's `<` compares UTF-16 code units instead, which puts
 * characters beyond the Basic Multilingual Plane before U+E000–U+FFFF.
 */
export function compareCodePoints(a: string, b: string): number {
  const left = a[Symbol.iterator]();
  const right = b[Symbol.iterator]();
  for (;;) {
    const x = left.next();
    const y = right.next();
    if (x.done === true || y.done === true) return Number(y.done === true) - Number(x.done === true);
    const difference = (x.value.codePointAt(0) ?? 0) - (y.value.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
}

// ---------------------------------------------------------------------------------------------
// The service
// ---------------------------------------------------------------------------------------------

/**
 * Slack when deciding whether the last track point still falls inside the window, days (1 ms);
 * absorbs rounding in the repeated-step arithmetic.
 */
const TRACK_END_SLACK_DAYS = 1e-3 / SECONDS_PER_DAY;

/**
 * The sampler that all searches of one query for a target share. The search for the beam goes over
 * the instants of the one for the passes or the events again, so with a pointing they are remembered.
 */
function querySampler(target: Target, observer: Observer, pointing: Pointing | null): SampleAt {
  const sample = createSampler(target, observer);
  return pointing === null ? sample : rememberingSampler(sample);
}

/** How a target relates to the beam at `jd`. */
function positionBeamOf(
  target: Target,
  observer: Observer,
  pointing: Pointing,
  minAltDeg: number,
  jd: number,
  sample: SampleAt,
): PositionBeam {
  const { nextTransit, culmination } = beamAround(beamTrack(target, observer, pointing, sample), jd);
  return { next_transit: crossingOf(nextTransit), culmination: beamCulminationOf(culmination, pointing, minAltDeg) };
}

/**
 * The culminations of an object that matter for the beam during `[from, to]`, with their instants
 * (JD). `reachesMinAlt` says whether the object has a pass in that window.
 */
function windowCulminationsOf(
  object: SkyObject,
  target: Target,
  observer: Observer,
  pointing: Pointing,
  minAltDeg: number,
  from: number,
  to: number,
  sample: SampleAt,
  reachesMinAlt: boolean,
): { readonly jd: number; readonly culmination: WindowCulmination }[] {
  return beamCulminations(beamTrack(target, observer, pointing, sample), minAltDeg, from, to).map((entry) => {
    const { transit, crossing } = entry;
    return {
      jd: transit.jd,
      culmination: {
        object,
        ...beamCulminationOf(entry, pointing, minAltDeg),
        starts_before_window: crossing.kind === 'stays' || (crossing.kind === 'crossing' && crossing.entry < from),
        ends_after_window: crossing.kind === 'stays' || (crossing.kind === 'crossing' && crossing.exit > to),
        reaches_min_alt: reachesMinAlt,
      },
    };
  });
}

/**
 * The sky: where every object is at `time`, with its next transit, rise and set and, with a
 * pointing, how it relates to the beam; sorted by altitude, highest first.
 *
 * @throws {AstroInputError} if a value of the query is not valid.
 */
export function computeSky(objects: readonly SkyObject[], query: SkyQuery): SkyResult {
  const observer = observerOf(query);
  const minAlt = minAltOf(query.minAlt);
  const pointing = pointingOf(query.pointing);
  const jd = wholeSecondJd('time', query.time);

  const rows = objects.map((object) => {
    const target = targetOf(object, jd);
    const now = sampleTarget(target, jd, observer);
    const sample = querySampler(target, observer, pointing);
    const next = events(target, observer, minAlt, jd, sample);
    const beam = pointing && positionBeamOf(target, observer, pointing, minAlt, jd, sample);
    return { altDeg: now.altDeg, position: positionOf(object, now, next, beam, minAlt) };
  });
  // `Array.prototype.sort` is stable: objects at the same altitude keep their order.
  rows.sort((a, b) => totalCompare(b.altDeg, a.altDeg));

  return {
    time: timestamp(jd),
    site: { lat: observer.latDeg, lon: observer.lonDeg },
    min_alt: minAlt,
    lst_hours: lstHours(localSiderealDeg(jd, observer.lonDeg, MEAN_OF_DATE)),
    pointing,
    positions: rows.map((row) => row.position),
  };
}

/**
 * The passes: every stretch above `minAlt` of every object within the window, sorted by start, then
 * by object name; and, with a pointing, the culminations that matter for the beam, sorted by time,
 * then by object name.
 *
 * @throws {AstroInputError} if a value of the query is not valid.
 */
export function computePasses(objects: readonly SkyObject[], query: PassesQuery): PassesResult {
  const observer = observerOf(query);
  const minAlt = minAltOf(query.minAlt);
  const pointing = pointingOf(query.pointing);
  const from = wholeSecondJd('from', query.from);
  const to = from + windowDays(query.hours);

  const found = objects.map((object) => {
    const target = targetOf(object, from);
    const sample = querySampler(target, observer, pointing);
    const intervals = passes(target, observer, minAlt, from, to, sample);
    return {
      rows: intervals.map((pass) => ({ start: pass.start, pass: passOf(object, pass) })),
      culminations:
        pointing === null
          ? []
          : windowCulminationsOf(object, target, observer, pointing, minAlt, from, to, sample, intervals.length > 0),
    };
  });
  const rows = found.flatMap((of) => of.rows);
  rows.sort((a, b) => totalCompare(a.start, b.start) || compareCodePoints(a.pass.object.name, b.pass.object.name));
  const culminations = found.flatMap((of) => of.culminations);
  culminations.sort(
    (a, b) => totalCompare(a.jd, b.jd) || compareCodePoints(a.culmination.object.name, b.culmination.object.name),
  );

  return {
    from: timestamp(from),
    to: timestamp(to),
    site: { lat: observer.latDeg, lon: observer.lonDeg },
    min_alt: minAlt,
    passes: rows.map((row) => row.pass),
    pointing,
    beam_culminations: culminations.map((row) => row.culmination),
  };
}

/**
 * The track: the altitude/azimuth curve of one object over the window.
 *
 * @throws {AstroInputError} if a value of the query is not valid.
 */
export function computeTrack(object: SkyObject, query: TrackQuery): TrackResult {
  const observer = observerOf(query);
  const from = wholeSecondJd('from', query.from);
  const to = from + windowDays(query.hours);
  const stepMin = stepMinOf(query.stepMin);

  const sample = createSampler(targetOf(object, from), observer);
  const stepDays = stepMin / MINUTES_PER_DAY;
  const points: TrackPoint[] = [];
  for (let index = 0; ; index += 1) {
    const jd = from + index * stepDays;
    if (jd > to + TRACK_END_SLACK_DAYS) break;
    points.push(trackPoint(jd, sample(jd)));
  }
  return { object, from: timestamp(from), to: timestamp(to), step_min: stepMin, points };
}

/**
 * Where every object is at `time`, in the order given: the positional part of
 * {@link computeSky} without the search for transits, rises and sets, cheap enough to call for
 * every frame of an animation. Unlike `computeSky` it uses the instant to the millisecond, so
 * that an animation moves smoothly; for an instant on a whole second the two agree.
 *
 * @throws {AstroInputError} if a value of the query is not valid.
 */
export function computePositions(objects: readonly SkyObject[], query: PositionsQuery): InstantPosition[] {
  const observer = observerOf(query);
  const jd = jdFromUnixSeconds(unixSecondsOf('time', query.time));
  return objects.map((object) => ({
    id: object.id,
    ...roundedSample(sampleTarget(targetOf(object, jd), jd, observer)),
  }));
}

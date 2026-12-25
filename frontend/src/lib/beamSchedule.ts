// Applies the dish pointing to the computed culminations: which ones cross the beam, and when. The
// times and altitudes of the lower culminations are computed like those of the upper transits, for
// the bodies of the solar system as well, whose own motion shifts them from half a sidereal day.

import type { Pass, Position, Transit } from '../model/types';
import { beamCrossing, isBelowPole, pointingTarget, sideFromAzimuth, sideFromDeclination, sideOfPole } from './beam';
import type { BeamCrossing, MeridianPoint, Pointing } from './beam';
import { compareEntries } from './timeline';
import type { ScheduleEntry } from './timeline';

/** The pointing together with the latitude it is used at. */
export interface Beam {
  pointing: Pointing;
  latDeg: number;
}

/** Where on the meridian a transit of a pass culminates, be it an upper or a lower one. */
export function transitPoint(transit: Transit): MeridianPoint {
  return { altDeg: transit.alt_deg, side: sideFromAzimuth(transit.az_deg) };
}

/**
 * Where on the meridian an object's next transit culminates. A position gives the transit
 * altitude but no azimuth; the side follows from the declination of date.
 */
export function positionTransitPoint(position: Position, latDeg: number): MeridianPoint {
  return { altDeg: position.transit_alt_deg, side: sideFromDeclination(position.dec_deg, latDeg) };
}

export function transitCrossing(transit: Transit, beam: Beam): BeamCrossing {
  return beamCrossing(transitPoint(transit), Date.parse(transit.time), beam.pointing, beam.latDeg);
}

/** Beam crossing of the object's next transit. */
export function positionCrossing(position: Position, beam: Beam): BeamCrossing {
  return beamCrossing(
    positionTransitPoint(position, beam.latDeg),
    Date.parse(position.next_transit),
    beam.pointing,
    beam.latDeg,
  );
}

export const crossesBeam = (crossing: BeamCrossing): boolean => crossing.kind !== 'miss';

/** One culmination of an object, where on the meridian it is, and how it relates to the beam. */
export interface Culmination {
  culmination: ScheduleEntry['culmination'];
  point: MeridianPoint;
  crossing: BeamCrossing;
}

/** The object's next upper transit, seen from the beam. */
export function upperCulmination(position: Position, beam: Beam): Culmination {
  return {
    culmination: 'upper',
    point: positionTransitPoint(position, beam.latDeg),
    crossing: positionCrossing(position, beam),
  };
}

/**
 * The object's next upper transit or its next lower culmination, whichever is nearer to where the
 * dishes point. A lower culmination below the horizon does not count.
 */
export function nearestCulmination(position: Position, beam: Beam): Culmination {
  const upper = upperCulmination(position, beam);
  if (position.lower_transit_alt_deg <= 0) return upper;
  const point: MeridianPoint = { altDeg: position.lower_transit_alt_deg, side: sideOfPole(beam.latDeg) };
  const crossing = beamCrossing(point, Date.parse(position.next_lower_transit), beam.pointing, beam.latDeg);
  return Math.abs(crossing.offsetDeg) < Math.abs(upper.crossing.offsetDeg)
    ? { culmination: 'lower', point, crossing }
    : upper;
}

export interface BeamScheduleEntry extends ScheduleEntry {
  crossing: BeamCrossing;
}

/**
 * The culminations of a pass that matter for the beam, each with its crossing: every upper
 * transit, and the lower culminations when the dishes point below the pole or the beam reaches
 * that far. A source that never leaves the beam is not listed a second time for its lower
 * culmination.
 */
export function passCulminations(pass: Pass, beam: Beam): BeamScheduleEntry[] {
  const entriesOf = (transits: readonly Transit[], culmination: ScheduleEntry['culmination']): BeamScheduleEntry[] =>
    transits.map((transit) => ({
      object: pass.object,
      transit,
      culmination,
      pass,
      crossing: transitCrossing(transit, beam),
    }));
  const upper = entriesOf(pass.transits, 'upper');
  if (upper.some(({ crossing }) => crossing.kind === 'stays')) return upper;
  const lower = entriesOf(pass.lower_transits, 'lower');
  return [
    ...upper,
    ...(isBelowPole(pointingTarget(beam.pointing), beam.latDeg) ? lower : lower.filter(({ crossing }) => crossesBeam(crossing))),
  ];
}

/** The culminations of all passes that matter for the beam (see `passCulminations`), by time. */
export function buildBeamSchedule(passes: readonly Pass[], beam: Beam): BeamScheduleEntry[] {
  return passes.flatMap((pass) => passCulminations(pass, beam)).sort(compareEntries);
}

/**
 * The schedule entries that are in the beam at or after `afterMs`, in time order: one still
 * crossing at that moment counts, one that has already left does not.
 */
export function upcomingInBeam(entries: readonly BeamScheduleEntry[], afterMs: number): BeamScheduleEntry[] {
  return entries.filter(
    ({ crossing }) => crossing.kind === 'stays' || (crossing.kind === 'crossing' && crossing.exitMs >= afterMs),
  );
}

/** The schedule entries whose transit is at or after `afterMs`. */
export function upcomingTransits<T extends ScheduleEntry>(entries: readonly T[], afterMs: number): T[] {
  return entries.filter((entry) => Date.parse(entry.transit.time) >= afterMs);
}

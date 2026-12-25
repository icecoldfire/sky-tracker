// The data model of the app: the objects of the catalogue and what the sky service
// (`../astro/service`) computes for them. Angles are in degrees; instants are UTC timestamps with
// whole seconds, such as "2026-12-24T18:30:00Z".

import type { CulminationKind, Visibility } from '../astro/events';
import type { OffsetDirection, Pointing } from '../astro/pointing';

export type { CulminationKind } from '../astro/events';

export type ObjectKind =
  | 'sun'
  | 'moon'
  | 'planet'
  | 'supernova_remnant'
  | 'radio_galaxy'
  | 'quasar'
  | 'pulsar'
  | 'hii_region'
  | 'galactic_center'
  | 'galaxy'
  | 'other';

export type ObjectSource = 'builtin' | 'solar_system' | 'custom';

export interface SkyObject {
  /** Stable slug, e.g. "cas-a", "sun", "jupiter", "custom-<slug>". */
  id: string;
  name: string;
  aliases: string[];
  kind: ObjectKind;
  source: ObjectSource;
  /** ICRS/J2000; null for solar-system bodies, which have no fixed place. */
  ra_deg: number | null;
  dec_deg: number | null;
  /** Approx. flux density at 1.4 GHz in Jy; null when unknown/variable. */
  flux_jy_1400: number | null;
  description: string;
}

export interface Site {
  name: string;
  lat: number;
  lon: number;
  elevation_m: number;
}

/** An object at one instant. */
export interface Position {
  object: SkyObject;
  /**
   * Apparent place of date (precession, aberration and nutation applied), topocentric for every
   * solar-system body. `object.ra_deg` stays J2000.
   */
  ra_deg: number;
  dec_deg: number;
  alt_deg: number;
  az_deg: number;
  /** -180..180, negative = east of meridian (rising side). */
  hour_angle_deg: number;
  /** alt_deg >= min_alt */
  is_up: boolean;
  /** With respect to min_alt at this latitude; for sun/moon/planets: over the coming 48 h. */
  visibility: Visibility;
  /** Altitude at the next upper culmination. */
  transit_alt_deg: number;
  /** Azimuth at the next upper culmination: 0 north of the zenith, 180 south of it or exactly at it. */
  transit_az_deg: number;
  /** Next upper culmination at or after `time`. */
  next_transit: string;
  /** Altitude at the next lower culmination; negative when that is below the horizon. */
  lower_transit_alt_deg: number;
  /** Azimuth at the next lower culmination, 0 or 180. */
  lower_transit_az_deg: number;
  /** Next lower culmination (hour angle ±180°) at or after `time`. */
  next_lower_transit: string;
  /**
   * Next upward crossing of min_alt; null if never/always. For sun/moon/planets with
   * "rises_and_sets" it is also null when the crossing is more than 30 days away.
   */
  next_rise: string | null;
  /** Next downward crossing of min_alt; same null rules as `next_rise`. */
  next_set: string | null;
  /** How the object relates to the beam; null when the query has no pointing. */
  beam: PositionBeam | null;
}

/** One passage of the meridian: an upper culmination (hour angle 0) or a lower one (±180°). */
export interface Transit {
  time: string;
  alt_deg: number;
  /** 180 if it culminates south of the zenith or exactly at it, 0 if north. */
  az_deg: number;
}

/**
 * What an object does around one of its culminations, seen from the beam of the dishes. The instants
 * follow from its own motion, not from the sidereal rate alone.
 */
export type BeamCrossing =
  /** It passes outside the beam, or is below the horizon all the time it is inside. */
  | { kind: 'miss' }
  /** It drifts through the beam from `entry` to `exit`. */
  | { kind: 'crossing'; entry: string; exit: string }
  /** So close to the pole that it circles inside the beam and never leaves it. */
  | { kind: 'stays' };

/** One culmination of an object, compared with the beam. */
export interface BeamCulmination {
  culmination: CulminationKind;
  transit: Transit;
  /**
   * Angle on the sky between the culmination and the centre of the beam, 0..180. It is far more than
   * the beam width for an object that culminates deep below the opposite horizon.
   */
  offset_deg: number;
  /** Which way from the centre that is. */
  offset_direction: OffsetDirection;
  /** The object culminates below min_alt. */
  below_min_alt: boolean;
  crossing: BeamCrossing;
}

/** How an object relates to the beam at one instant. */
export interface PositionBeam {
  /** What it does at `next_transit`. */
  next_transit: BeamCrossing;
  /**
   * The culmination to compare with the beam: the one it is in the beam from, else the next. It is
   * the lower one when the dishes point below the pole, unless the object is not up around it.
   */
  culmination: BeamCulmination;
}

/** A culmination that matters for the beam during a window (see `PassesResult.beam_culminations`). */
export interface WindowCulmination extends BeamCulmination {
  object: SkyObject;
  /** The crossing began before the window. */
  starts_before_window: boolean;
  /** The crossing goes on after the window. */
  ends_after_window: boolean;
  /**
   * The object is at or above min_alt at some moment of the window: it has at least one pass in
   * `PassesResult.passes` of the same answer. It is about the window alone, so it is false for a
   * source that reaches min_alt every day, but not during a window shorter than that; and also when
   * a crossing under way in the window culminates above min_alt outside it.
   */
  reaches_min_alt: boolean;
}

/** One continuous stretch above min_alt, clipped to the window. */
export interface Pass {
  object: SkyObject;
  /** Clipped to window start. */
  start: string;
  /** Clipped to window end. */
  end: string;
  starts_before_window: boolean;
  ends_after_window: boolean;
  /**
   * Every upper culmination inside [start, end], in time order; empty when the pass is clipped
   * before/after its culmination. A circumpolar source has one per sidereal day of the window.
   */
  transits: Transit[];
  /**
   * Every lower culmination inside [start, end], in time order: only a source that stays above
   * min_alt all day has any.
   */
  lower_transits: Transit[];
  /** Highest altitude reached inside [start, end]. */
  max_alt_deg: number;
}

/** Observer position. A type alias (not an interface) so it can be spread into parameter records. */
type LatLon = {
  lat: number;
  lon: number;
};

export interface SkyResult {
  time: string;
  site: LatLon;
  min_alt: number;
  /**
   * Local mean sidereal time in hours, 0..24. It differs from the apparent sidereal time used for
   * the hour angles by the equation of the equinoxes, at most about 1.1 s.
   */
  lst_hours: number;
  /** The pointing of the query. */
  pointing: Pointing | null;
  /** Every object, sorted by alt_deg descending. */
  positions: Position[];
}

export interface PassesResult {
  from: string;
  to: string;
  site: LatLon;
  min_alt: number;
  /** Sorted by start, then object name. */
  passes: Pass[];
  /** The pointing of the query. */
  pointing: Pointing | null;
  /**
   * The culminations that matter for the beam, by time, then object name; empty without a pointing.
   * They are every crossing of the beam that is under way at some moment of the window with the
   * object above the horizon, whatever min_alt; and the culminations inside the window that miss
   * the beam but reach min_alt (the lower ones only when the dishes point below the pole). An
   * object that never leaves the beam has a single entry.
   */
  beam_culminations: WindowCulmination[];
}

export interface TrackPoint {
  time: string;
  alt_deg: number;
  az_deg: number;
}

export interface TrackResult {
  object: SkyObject;
  from: string;
  to: string;
  step_min: number;
  points: TrackPoint[];
}

export interface LookupResult {
  /** As queried. */
  name: string;
  /** Main identifier from SIMBAD, tidied ("NAME " prefix dropped, "M  87" → "M 87"). */
  resolved_name: string;
  ra_deg: number;
  dec_deg: number;
  /** SIMBAD otype, if available. */
  object_type: string | null;
}

export interface NewObject {
  name: string;
  ra_deg: number;
  dec_deg: number;
  kind?: ObjectKind;
  description?: string;
  flux_jy_1400?: number | null;
}

// ---- Parameters of the sky, passes and track operations ----

/** Where the calculations are done for. */
export type Observer = LatLon & {
  /** Height above sea level in metres. */
  elevation_m: number;
};

/** `pointing` is where the dishes point; null leaves everything about the beam out of the answer. */
export type SkyParams = Observer & { min_alt: number; time: string; pointing: Pointing | null };

export type PassesParams = Observer & { min_alt: number; from: string; hours: number; pointing: Pointing | null };

export type TrackParams = Observer & {
  id: string;
  from: string;
  hours: number;
  step_min: number;
};

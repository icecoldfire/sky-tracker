// The one doorway between the user interface and everything that produces its data: the
// catalogue, the user's own objects, the positions and passes, and the name lookup. Components
// and hooks depend on this interface only (through `useSkyData`), never on an implementation.

import type { Problem } from '../model/problem';
import type {
  NewObject,
  Observer,
  PassesParams,
  PassesResult,
  LookupResult,
  Site,
  SkyObject,
  SkyParams,
  SkyResult,
  TrackParams,
  TrackResult,
} from '../model/types';
import type { InstantPosition } from '../astro/service';
import type { StorageStatus } from '../catalog/customObjectStore';
import type { ImportReport } from '../catalog/objectTransfer';

export type SkyDataErrorKind =
  /** The worker that does the calculations failed or could not be started; a retry starts it anew. */
  | 'engine'
  /** What was asked for is outside what the app can handle (a date, a coordinate, a name). */
  | 'invalid_input'
  /** There is no object with that id. */
  | 'not_found'
  /** An object with that name exists already. */
  | 'duplicate'
  /** The object ships with the app and cannot be changed. */
  | 'builtin'
  /** The browser's storage refused, or what it holds is unreadable. */
  | 'storage'
  /** The import file as a whole is not usable. */
  | 'import_file'
  /** The name resolver knows no object of that name. */
  | 'lookup_not_found'
  /** The name resolver could not be reached or answered something unusable. */
  | 'lookup_failed'
  /** Anything else. */
  | 'failed';

/**
 * What every operation of `SkyData` rejects with (apart from the abort error of an aborted call).
 * `kind` says what sort of failure it is, for the code that reacts to it; `problem` says exactly
 * what went wrong, for the sentence the user reads (its code is also the error's message).
 */
export class SkyDataError extends Error {
  readonly kind: SkyDataErrorKind;
  readonly problem: Problem;

  constructor(kind: SkyDataErrorKind, problem: Problem) {
    super(problem.code);
    this.name = 'SkyDataError';
    this.kind = kind;
    this.problem = problem;
  }
}

/** Normalises anything thrown by an operation (abort errors must be filtered out first). */
export function toSkyDataError(e: unknown): SkyDataError {
  if (e instanceof SkyDataError) return e;
  const detail = e instanceof Error && e.message !== '' ? e.message : null;
  return new SkyDataError('failed', { code: 'unexpected', detail });
}

/** The custom objects as the text of an export file. */
export interface ObjectExport {
  text: string;
  /** Number of objects in the file. */
  count: number;
}

/** An instant at an observer's place. */
export type InstantParams = Observer & { time: Date };

/**
 * Every asynchronous operation takes the AbortSignal of its caller and may answer later (the
 * heavy work happens off the main thread); an aborted call rejects with an abort error or not
 * at all.
 */
export interface SkyData {
  /** The observer used until the user chooses another location. */
  readonly defaultSite: Site;

  /** Built-in radio sources, then the solar-system bodies, then the custom objects. */
  objects: (signal: AbortSignal) => Promise<SkyObject[]>;
  /** Every object at one instant. */
  sky: (params: SkyParams, signal: AbortSignal) => Promise<SkyResult>;
  /** The stretches above the altitude limit inside a window. */
  passes: (params: PassesParams, signal: AbortSignal) => Promise<PassesResult>;
  /** Altitude and azimuth of one object over a window. */
  track: (params: TrackParams, signal: AbortSignal) => Promise<TrackResult>;

  /**
   * Where `objects` are at one instant (used to the millisecond), in the order given: what an
   * animation asks for every frame. Rejects with `invalid_input` for an instant or place the app
   * does not cover.
   */
  positions: (objects: readonly SkyObject[], params: InstantParams, signal: AbortSignal) => Promise<InstantPosition[]>;
  /** Local mean sidereal time in hours, 0..24, at a longitude (degrees east) and instant, at once. */
  siderealHoursAt: (lonDeg: number, time: Date) => number;

  /** Looks a name up at CDS (Strasbourg): the only operation that contacts another party. */
  resolve: (name: string, signal: AbortSignal) => Promise<LookupResult>;

  /** Adds a custom object; rejects with `invalid_input`, `duplicate` or `storage`. */
  createObject: (object: NewObject, signal: AbortSignal) => Promise<SkyObject>;
  /**
   * Deletes a custom object; rejects with `builtin`, `not_found` or `storage`. It cannot be aborted:
   * the user has confirmed it.
   */
  deleteObject: (id: string) => Promise<void>;
  exportObjects: (signal: AbortSignal) => Promise<ObjectExport>;
  /**
   * Adds the valid, not yet existing entries of an export file and reports the rest; existing
   * objects are never replaced. Rejects with `import_file` when the text is not such a file.
   */
  importObjects: (text: string, signal: AbortSignal) => Promise<ImportReport>;

  /** Whether the custom objects can be kept, and if not, why. */
  storageStatus: (signal: AbortSignal) => Promise<StorageStatus>;
  /** Deletes stored custom objects that are unreadable, so that new ones can be stored. */
  discardUnreadableObjects: (signal: AbortSignal) => Promise<void>;
}

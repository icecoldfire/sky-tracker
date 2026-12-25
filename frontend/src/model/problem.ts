// What went wrong, as data: a code with the values the sentence about it needs. The modules that
// find a fault (validation, storage, import, name lookup, the calculations) say which one it is;
// the user interface words it in the language in use (`i18n/problemText`). Only the language files
// hold the text of a fault.

import type { AstroInputReason } from '../astro/service';

/** A number field of a form that is given in degrees. */
export type DegreeField = 'elevation' | 'beam_width';

/** Why a new object of the user's is not acceptable. */
export type ObjectProblem =
  | { readonly code: 'object_name_length'; readonly max: number }
  | { readonly code: 'object_name_no_letter' }
  | { readonly code: 'object_ra_range' }
  | { readonly code: 'object_dec_range' }
  /** Sun, Moon or planet, for an object with fixed coordinates. */
  | { readonly code: 'object_kind_moving' }
  | { readonly code: 'object_flux_invalid' }
  | { readonly code: 'object_description_length'; readonly max: number };

/** Why one entry of an import file was not added. */
export type EntryProblem =
  | ObjectProblem
  | { readonly code: 'entry_not_object' }
  | { readonly code: 'entry_no_name' }
  | { readonly code: 'entry_not_custom' }
  | { readonly code: 'entry_no_coordinates' }
  | { readonly code: 'entry_unknown_kind' }
  | { readonly code: 'entry_description_not_text' }
  | { readonly code: 'entry_flux_not_number' }
  | { readonly code: 'entry_exists' }
  | { readonly code: 'entry_repeats'; readonly earlier: number };

/** Why the custom objects stored in the browser cannot be read. */
export type StoredProblem =
  | { readonly code: 'stored_not_json' }
  /** A field of the stored data does not have the form it should have; `path` names it. */
  | { readonly code: 'stored_shape'; readonly path: string }
  | { readonly code: 'stored_not_custom'; readonly id: string }
  | { readonly code: 'stored_no_coordinates'; readonly id: string }
  | { readonly code: 'stored_invalid'; readonly id: string; readonly problem: ObjectProblem }
  | { readonly code: 'stored_id_mismatch'; readonly id: string; readonly name: string }
  | { readonly code: 'stored_twice'; readonly id: string };

/** Why a name lookup gave no usable answer. */
export type LookupFailure =
  | { readonly code: 'format' }
  | { readonly code: 'coordinates' }
  | { readonly code: 'no_name' }
  | { readonly code: 'timeout' }
  | { readonly code: 'request' }
  | { readonly code: 'http'; readonly status: number };

export type Problem =
  | EntryProblem
  | StoredProblem
  // What the user types into a form.
  | { readonly code: 'name_required' }
  | { readonly code: 'description_too_long'; readonly max: number; readonly count: number }
  | { readonly code: 'flux_not_number' }
  | { readonly code: 'flux_negative' }
  | { readonly code: 'ra_required' }
  | { readonly code: 'ra_format' }
  | { readonly code: 'ra_negative' }
  | { readonly code: 'ra_minutes' }
  | { readonly code: 'ra_hours_range' }
  | { readonly code: 'ra_degrees_range' }
  | { readonly code: 'dec_required' }
  | { readonly code: 'dec_format' }
  | { readonly code: 'dec_minutes' }
  | { readonly code: 'dec_range' }
  | { readonly code: 'degrees_required'; readonly field: DegreeField }
  | { readonly code: 'degrees_not_number'; readonly field: DegreeField }
  | { readonly code: 'degrees_range'; readonly field: DegreeField; readonly min: number; readonly max: number }
  | { readonly code: 'site_name_required' }
  | { readonly code: 'latitude_range' }
  | { readonly code: 'longitude_range' }
  | { readonly code: 'site_elevation_range'; readonly min: number; readonly max: number }
  // The objects and where they are kept.
  | { readonly code: 'object_exists' }
  | { readonly code: 'object_not_found'; readonly id: string }
  | { readonly code: 'object_builtin' }
  | { readonly code: 'stored_unreadable' }
  /** The browser refused to store or remove the objects; `detail` is what it said, if anything. */
  | { readonly code: 'storage_refused'; readonly detail: string | null }
  // An import file as a whole.
  | { readonly code: 'file_not_json' }
  | { readonly code: 'file_not_export' }
  /** `found` is the version as the file has it, null when it names none. */
  | { readonly code: 'file_version'; readonly found: string | null; readonly supported: number }
  | { readonly code: 'file_no_objects' }
  | { readonly code: 'file_too_large'; readonly maxMegabytes: number }
  // The name lookup.
  | { readonly code: 'lookup_name_required' }
  | { readonly code: 'lookup_name_length'; readonly max: number }
  | { readonly code: 'lookup_not_found' }
  | { readonly code: 'lookup_failed'; readonly failure: LookupFailure }
  // The calculations.
  | { readonly code: 'calculation_input'; readonly reason: AstroInputReason }
  /** The calculation itself failed; `detail` is the technical message, in English. */
  | { readonly code: 'calculation_failed'; readonly detail: string }
  /** The worker that calculates failed or could not be started; `detail` is what the browser said. */
  | { readonly code: 'engine_failed'; readonly detail: string | null }
  /** Anything else; `detail` is the message of what was thrown, if it had one. */
  | { readonly code: 'unexpected'; readonly detail: string | null };

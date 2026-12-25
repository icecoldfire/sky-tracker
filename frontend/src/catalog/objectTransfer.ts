// Moving custom objects between browsers: the export file and what importing one would do.

import type { EntryProblem, Problem } from '../model/problem';
import type { NewObject, SkyObject } from '../model/types';
import { isRecord } from '../lib/shape';
import { newCustomObject, ObjectInputError } from './customObject';
import type { CustomObject } from './customObject';
import { OBJECT_KINDS } from './objectShape';

const EXPORT_FORMAT = 'sky-tracker/custom-objects';
const EXPORT_VERSION = 1;
const EXPORT_INDENT = 2;
export const EXPORT_FILE_NAME = 'sky-tracker-custom-objects.json';
export const EXPORT_MIME_TYPE = 'application/json';
/** Larger files are refused unread; a thousand objects take about a quarter of this. */
export const IMPORT_MAX_BYTES = 1_000_000;

/** The text of an export file holding `objects`. */
export function serializeObjects(objects: readonly SkyObject[]): string {
  return `${JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, objects }, null, EXPORT_INDENT)}\n`;
}

/** The file as a whole cannot be imported. */
export class ImportFileError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.code);
    this.name = 'ImportFileError';
    this.problem = problem;
  }
}

/** An entry of an import file does not describe an object that can be added. */
class EntryError extends Error {
  readonly problem: EntryProblem;

  constructor(problem: EntryProblem) {
    super(problem.code);
    this.problem = problem;
  }
}

/** An entry of an import file that was not added. */
export interface SkippedEntry {
  /** Position in the file, counted from 1. */
  position: number;
  /** The entry's name, when it has one. */
  name: string | null;
  reason: EntryProblem;
}

/** An entry of an import file that can be added. */
export interface AcceptedEntry {
  /** Position in the file, counted from 1. */
  position: number;
  object: CustomObject;
}

export interface ImportPlan {
  /** Valid objects that do not exist yet, in file order. */
  accepted: AcceptedEntry[];
  skipped: SkippedEntry[];
}

/** What an import did. */
export interface ImportReport {
  added: SkyObject[];
  skipped: SkippedEntry[];
}

/** The entries of an import file, which must be an export file of this app. */
function entriesOf(text: string): unknown[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportFileError({ code: 'file_not_json' });
  }
  if (!isRecord(json) || json.format !== EXPORT_FORMAT) {
    throw new ImportFileError({ code: 'file_not_export' });
  }
  if (json.version !== EXPORT_VERSION) {
    const found = json.version === undefined ? null : JSON.stringify(json.version);
    throw new ImportFileError({ code: 'file_version', found, supported: EXPORT_VERSION });
  }
  if (!Array.isArray(json.objects)) throw new ImportFileError({ code: 'file_no_objects' });
  return json.objects;
}

/** Reads one entry as the description of a new object; throws EntryError with the reason. */
function newObjectOf(entry: Record<string, unknown>): NewObject {
  const { name, source, ra_deg, dec_deg, kind, description, flux_jy_1400 } = entry;
  if (typeof name !== 'string') throw new EntryError({ code: 'entry_no_name' });
  if (source !== undefined && source !== 'custom') throw new EntryError({ code: 'entry_not_custom' });
  if (typeof ra_deg !== 'number' || typeof dec_deg !== 'number') throw new EntryError({ code: 'entry_no_coordinates' });
  const newObject: NewObject = { name, ra_deg, dec_deg };
  if (kind !== undefined) {
    const known = OBJECT_KINDS.find((k) => k === kind);
    if (known === undefined) throw new EntryError({ code: 'entry_unknown_kind' });
    newObject.kind = known;
  }
  if (description !== undefined) {
    if (typeof description !== 'string') throw new EntryError({ code: 'entry_description_not_text' });
    newObject.description = description;
  }
  if (flux_jy_1400 !== undefined && flux_jy_1400 !== null) {
    if (typeof flux_jy_1400 !== 'number') throw new EntryError({ code: 'entry_flux_not_number' });
    newObject.flux_jy_1400 = flux_jy_1400;
  }
  return newObject;
}

/**
 * Works out what importing `text` would add, given the ids that exist already. Every entry is
 * validated like a newly entered object and gets its id from its name; an entry that is not
 * valid, or whose id exists already (in the app or earlier in the file), is skipped with the
 * reason. Nothing existing is ever replaced.
 *
 * @throws ImportFileError when the text as a whole is not an importable file.
 */
export function planImport(text: string, existingIds: ReadonlySet<string>): ImportPlan {
  const accepted: AcceptedEntry[] = [];
  const skipped: SkippedEntry[] = [];
  /** Id → position in the file of the entry that claimed it. */
  const claimed = new Map<string, number>();

  entriesOf(text).forEach((entry: unknown, index) => {
    const position = index + 1;
    const name = isRecord(entry) && typeof entry.name === 'string' ? entry.name : null;
    const skip = (reason: EntryProblem) => {
      skipped.push({ position, name, reason });
    };
    if (!isRecord(entry)) {
      skip({ code: 'entry_not_object' });
      return;
    }
    let object: CustomObject;
    try {
      object = newCustomObject(newObjectOf(entry));
    } catch (e) {
      if (!(e instanceof ObjectInputError || e instanceof EntryError)) throw e;
      skip(e.problem);
      return;
    }
    const earlier = claimed.get(object.id);
    if (existingIds.has(object.id)) skip({ code: 'entry_exists' });
    else if (earlier !== undefined) skip({ code: 'entry_repeats', earlier });
    else {
      claimed.set(object.id, position);
      accepted.push({ position, object });
    }
  });
  return { accepted, skipped };
}

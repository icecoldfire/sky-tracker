// The user's own objects, kept in the browser's localStorage as a JSON array of objects.
//
// The stored text is the single source of truth: it is read again for every operation, so two
// tabs of the app never overwrite each other's additions. Text that cannot be read is reported and
// left alone until the user discards it; no object is ever dropped silently. Two things are tidied in
// reading: white space around names and descriptions, by the rules for new objects, and the kinds
// Sun, Moon and planet, which an object with fixed coordinates cannot be and which become "other".
// The tidied form is stored with the next change.

import type { Problem, StoredProblem } from '../model/problem';
import type { SkyObject } from '../model/types';
import { arrayOf, ShapeError } from '../lib/shape';
import { messageOfThrown } from '../lib/thrown';
import { DEFAULT_KIND, newCustomObject, ObjectInputError } from './customObject';
import type { CustomObject } from './customObject';
import { isFixedKind, parseSkyObject } from './objectShape';

/** Versioned: a later format gets a new key and an explicit migration, never a reinterpretation. */
export const CUSTOM_OBJECTS_KEY = 'sky-tracker.custom-objects.v1';
const STORED_PATH = 'objects';

/** The part of the Web Storage interface the store uses. */
export type ObjectStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type StorageStatus =
  /** Objects are read from and written to the browser's storage. */
  | { kind: 'ok' }
  /**
   * The browser offers no storage; objects live in memory until the page is closed. `detail` is
   * what the browser said when it refused, if it said anything.
   */
  | { kind: 'unavailable'; detail: string | null }
  /** The stored text is not a list of custom objects; it is left untouched. */
  | { kind: 'unreadable'; problem: StoredProblem; raw: string };

type StoreErrorKind = 'duplicate' | 'not_found' | 'unreadable' | 'write_failed';

export class StoreError extends Error {
  readonly kind: StoreErrorKind;
  readonly problem: Problem;

  constructor(kind: StoreErrorKind, problem: Problem) {
    super(problem.code);
    this.name = 'StoreError';
    this.kind = kind;
    this.problem = problem;
  }
}

export interface CustomObjectStore {
  status: () => StorageStatus;
  /** The custom objects, in the order they were added; empty while the stored text is unreadable. */
  list: () => readonly CustomObject[];
  /** @throws StoreError `duplicate` when an object with that id exists; nothing changes then. */
  add: (object: CustomObject) => void;
  /** Adds all of `objects` or, when one of them is a duplicate, none. */
  addAll: (objects: readonly CustomObject[]) => void;
  /** @throws StoreError `not_found` when there is no such object. */
  remove: (id: string) => void;
  /** Deletes stored text that is unreadable, after which the store is empty and usable again. */
  discardUnreadable: () => void;
}

type Parsed = { ok: true; objects: CustomObject[] } | { ok: false; problem: StoredProblem };

/** The stored text is not a list of custom objects; `problem` says why. */
class Unreadable extends Error {
  readonly problem: StoredProblem;

  constructor(problem: StoredProblem) {
    super(problem.code);
    this.problem = problem;
  }
}

/** One stored object, checked against the rules for custom objects; throws Unreadable otherwise. */
function checked(object: SkyObject): CustomObject {
  if (object.source !== 'custom') throw new Unreadable({ code: 'stored_not_custom', id: object.id });
  if (object.ra_deg === null || object.dec_deg === null) {
    throw new Unreadable({ code: 'stored_no_coordinates', id: object.id });
  }
  let rebuilt: CustomObject;
  try {
    const kind = isFixedKind(object.kind) ? object.kind : DEFAULT_KIND;
    rebuilt = newCustomObject({ ...object, kind, ra_deg: object.ra_deg, dec_deg: object.dec_deg });
  } catch (e) {
    if (e instanceof ObjectInputError)
      throw new Unreadable({ code: 'stored_invalid', id: object.id, problem: e.problem });
    throw e;
  }
  if (rebuilt.id !== object.id) throw new Unreadable({ code: 'stored_id_mismatch', id: object.id, name: object.name });
  return { ...rebuilt, aliases: object.aliases };
}

/**
 * Reads the stored text: a JSON array of objects, each of them a valid custom object (source
 * "custom", coordinates in range, id derived from its name) and no id twice.
 */
export function parseStoredObjects(text: string): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: { code: 'stored_not_json' } };
  }
  try {
    const objects = arrayOf(parseSkyObject)(json, STORED_PATH).map(checked);
    const ids = new Set<string>();
    for (const { id } of objects) {
      if (ids.has(id)) throw new Unreadable({ code: 'stored_twice', id });
      ids.add(id);
    }
    return { ok: true, objects };
  } catch (e) {
    if (e instanceof Unreadable) return { ok: false, problem: e.problem };
    if (e instanceof ShapeError) return { ok: false, problem: { code: 'stored_shape', path: e.path } };
    throw e;
  }
}

interface Contents {
  status: StorageStatus;
  objects: readonly CustomObject[];
}

/** Objects kept in memory because the browser's storage cannot be used. */
interface Memory {
  detail: string | null;
  objects: readonly CustomObject[];
}

const NO_OBJECTS: readonly CustomObject[] = [];
const EMPTY: Contents = { status: { kind: 'ok' }, objects: NO_OBJECTS };

const inMemory = ({ detail, objects }: Memory): Contents => ({ status: { kind: 'unavailable', detail }, objects });

/**
 * A store on `storage`, or one that only lasts as long as the page when `storage` is null or
 * turns out not to be readable.
 */
export function createCustomObjectStore(storage: ObjectStorage | null): CustomObjectStore {
  /** Set once the browser's storage proved unusable; holds the objects from then on. */
  let memory: Memory | null = storage === null ? { detail: null, objects: NO_OBJECTS } : null;
  /** Last stored text and what it parsed to, so unchanged text is not parsed again. */
  let cache: { raw: string; contents: Contents } | null = null;

  const interpret = (raw: string): Contents => {
    if (cache?.raw === raw) return cache.contents;
    const parsed = parseStoredObjects(raw);
    const contents: Contents = parsed.ok
      ? { status: { kind: 'ok' }, objects: parsed.objects }
      : { status: { kind: 'unreadable', problem: parsed.problem, raw }, objects: NO_OBJECTS };
    cache = { raw, contents };
    return contents;
  };

  const read = (): Contents => {
    if (memory !== null) return inMemory(memory);
    let raw: string | null;
    try {
      raw = storage?.getItem(CUSTOM_OBJECTS_KEY) ?? null;
    } catch (e) {
      memory = { detail: messageOfThrown(e), objects: NO_OBJECTS };
      return inMemory(memory);
    }
    return raw === null ? EMPTY : interpret(raw);
  };

  const write = (objects: readonly CustomObject[]): void => {
    if (memory !== null) {
      memory = { ...memory, objects };
      return;
    }
    try {
      storage?.setItem(CUSTOM_OBJECTS_KEY, JSON.stringify(objects));
    } catch (e) {
      throw new StoreError('write_failed', { code: 'storage_refused', detail: messageOfThrown(e) });
    }
  };

  /** The current objects, for an operation that is about to change them. */
  const writable = (): readonly CustomObject[] => {
    const { status, objects } = read();
    if (status.kind === 'unreadable') {
      throw new StoreError('unreadable', { code: 'stored_unreadable' });
    }
    return objects;
  };

  const addAll = (added: readonly CustomObject[]): void => {
    const objects = writable();
    const ids = new Set(objects.map((o) => o.id));
    for (const object of added) {
      if (ids.has(object.id)) throw new StoreError('duplicate', { code: 'object_exists' });
      ids.add(object.id);
    }
    write([...objects, ...added]);
  };

  return {
    status: () => read().status,
    list: () => read().objects,
    add: (object) => {
      addAll([object]);
    },
    addAll,
    remove: (id) => {
      const objects = writable();
      if (!objects.some((o) => o.id === id)) throw new StoreError('not_found', { code: 'object_not_found', id });
      write(objects.filter((o) => o.id !== id));
    },
    discardUnreadable: () => {
      if (read().status.kind !== 'unreadable') return;
      try {
        storage?.removeItem(CUSTOM_OBJECTS_KEY);
      } catch (e) {
        throw new StoreError('write_failed', { code: 'storage_refused', detail: messageOfThrown(e) });
      }
    },
  };
}

/** The page's localStorage, or null where the browser withholds it (it may throw on access). */
export function browserStorage(): ObjectStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

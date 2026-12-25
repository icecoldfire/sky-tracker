import { describe, expect, it } from 'vitest';
import { newCustomObject } from './customObject';
import type { CustomObject } from './customObject';
import {
  browserStorage,
  createCustomObjectStore,
  CUSTOM_OBJECTS_KEY,
  parseStoredObjects,
  StoreError,
} from './customObjectStore';
import type { ObjectStorage } from './customObjectStore';
import type { StoredProblem } from '../model/problem';

const object = (name: string, overrides: Partial<CustomObject> = {}): CustomObject => ({
  ...newCustomObject({ name, ra_deg: 212.8355, dec_deg: 52.2028, kind: 'radio_galaxy', flux_jy_1400: 22.7 }),
  ...overrides,
});

function storeErrorOf(run: () => void): StoreError {
  try {
    run();
  } catch (e) {
    if (e instanceof StoreError) return e;
    throw e;
  }
  throw new Error('expected a StoreError');
}

/** A storage whose operations fail on demand, the way a full or blocked localStorage does. */
function faultyStorage(fail: { read?: boolean; write?: boolean; remove?: boolean }): ObjectStorage {
  return {
    getItem: (key) => {
      if (fail.read === true) throw new DOMException('The operation is insecure.', 'SecurityError');
      return localStorage.getItem(key);
    },
    setItem: (key, value) => {
      if (fail.write === true) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      localStorage.setItem(key, value);
    },
    removeItem: (key) => {
      if (fail.remove === true) throw new DOMException('The operation is insecure.', 'SecurityError');
      localStorage.removeItem(key);
    },
  };
}

const stored = (): unknown => JSON.parse(localStorage.getItem(CUSTOM_OBJECTS_KEY) ?? 'null');

describe('custom object store on localStorage', () => {
  it('starts empty and stores nothing until an object is added', () => {
    const store = createCustomObjectStore(localStorage);
    expect(store.list()).toEqual([]);
    expect(store.status()).toEqual({ kind: 'ok' });
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBeNull();
  });

  it('adds, lists in insertion order, removes and survives a reload', () => {
    const store = createCustomObjectStore(localStorage);
    store.add(object('3C 295'));
    store.add(object('My Source'));
    expect(store.list().map((o) => o.id)).toEqual(['custom-3c-295', 'custom-my-source']);

    const reloaded = createCustomObjectStore(localStorage);
    expect(reloaded.list()).toEqual([object('3C 295'), object('My Source')]);

    reloaded.remove('custom-3c-295');
    expect(createCustomObjectStore(localStorage).list()).toEqual([object('My Source')]);
    expect(stored()).toEqual([object('My Source')]);
  });

  it('refuses a duplicate id and leaves the list as it was', () => {
    const store = createCustomObjectStore(localStorage);
    store.add(object('3C 295'));
    const error = storeErrorOf(() => {
      store.add(object('3c-295', { description: 'another one' }));
    });
    expect(error.kind).toBe('duplicate');
    expect(error.problem).toEqual({ code: 'object_exists' });
    expect(store.list()).toEqual([object('3C 295')]);
  });

  it('adds several objects together or not at all', () => {
    const store = createCustomObjectStore(localStorage);
    store.add(object('A'));
    expect(
      storeErrorOf(() => {
        store.addAll([object('B'), object('A')]);
      }).kind,
    ).toBe('duplicate');
    expect(
      storeErrorOf(() => {
        store.addAll([object('C'), object('c')]);
      }).kind,
    ).toBe('duplicate');
    expect(store.list().map((o) => o.name)).toEqual(['A']);
    store.addAll([object('B'), object('C')]);
    expect(store.list().map((o) => o.name)).toEqual(['A', 'B', 'C']);
  });

  it('says so when the object to remove does not exist', () => {
    const store = createCustomObjectStore(localStorage);
    const error = storeErrorOf(() => {
      store.remove('custom-nope');
    });
    expect(error.kind).toBe('not_found');
    expect(error.problem).toEqual({ code: 'object_not_found', id: 'custom-nope' });
  });

  it('sees what another tab stored in the meantime and does not overwrite it', () => {
    const here = createCustomObjectStore(localStorage);
    const otherTab = createCustomObjectStore(localStorage);
    here.add(object('A'));
    otherTab.add(object('B'));
    here.add(object('C'));
    expect(here.list().map((o) => o.name)).toEqual(['A', 'B', 'C']);
    expect(
      storeErrorOf(() => {
        here.add(object('B'));
      }).kind,
    ).toBe('duplicate');
  });
});

describe('stored text that is not a list of custom objects', () => {
  const unreadable: ReadonlyArray<readonly [string, string, StoredProblem]> = [
    ['not JSON', 'not json', { code: 'stored_not_json' }],
    ['not a list', '{"objects":[]}', { code: 'stored_shape', path: 'objects' }],
    [
      'a built-in object',
      JSON.stringify([{ ...object('X'), source: 'builtin' }]),
      { code: 'stored_not_custom', id: 'custom-x' },
    ],
    [
      'no coordinates',
      JSON.stringify([{ ...object('X'), ra_deg: null }]),
      { code: 'stored_no_coordinates', id: 'custom-x' },
    ],
    [
      'a wrong field',
      JSON.stringify([{ ...object('X'), dec_deg: '52' }]),
      { code: 'stored_shape', path: 'objects[0].dec_deg' },
    ],
    [
      'an out-of-range coordinate',
      JSON.stringify([{ ...object('X'), ra_deg: 400 }]),
      { code: 'stored_invalid', id: 'custom-x', problem: { code: 'object_ra_range' } },
    ],
    [
      'an id that is not the name',
      JSON.stringify([{ ...object('X'), id: 'cas-a' }]),
      { code: 'stored_id_mismatch', id: 'cas-a', name: 'X' },
    ],
    ['the same object twice', JSON.stringify([object('X'), object('X')]), { code: 'stored_twice', id: 'custom-x' }],
  ];

  it.each(unreadable)('reports %s and leaves the text alone', (_label, raw, problem) => {
    localStorage.setItem(CUSTOM_OBJECTS_KEY, raw);
    const store = createCustomObjectStore(localStorage);
    expect(store.status()).toEqual({ kind: 'unreadable', problem, raw });
    expect(store.list()).toEqual([]);
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBe(raw);
  });

  it('refuses to add or remove until the unreadable text is discarded', () => {
    localStorage.setItem(CUSTOM_OBJECTS_KEY, 'not json');
    const store = createCustomObjectStore(localStorage);
    const error = storeErrorOf(() => {
      store.add(object('A'));
    });
    expect(error.kind).toBe('unreadable');
    expect(
      storeErrorOf(() => {
        store.remove('custom-a');
      }).kind,
    ).toBe('unreadable');
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBe('not json');

    store.discardUnreadable();
    expect(store.status()).toEqual({ kind: 'ok' });
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBeNull();
    store.add(object('A'));
    expect(store.list()).toEqual([object('A')]);
  });

  it('discards nothing while the stored objects are readable', () => {
    const store = createCustomObjectStore(localStorage);
    store.add(object('A'));
    store.discardUnreadable();
    expect(store.list()).toEqual([object('A')]);
  });

  it.each(['sun', 'moon', 'planet'] as const)(
    'reads an object stored with the kind "%s" as one of kind "other"',
    (kind) => {
      const kept = object('My Source', { kind: 'other' });
      expect(parseStoredObjects(JSON.stringify([{ ...kept, kind }]))).toEqual({ ok: true, objects: [kept] });
    },
  );

  it('keeps aliases that a stored object carries', () => {
    const withAlias = { ...object('X'), aliases: ['Ex'] };
    expect(parseStoredObjects(JSON.stringify([withAlias]))).toEqual({ ok: true, objects: [withAlias] });
  });
});

describe('storage that cannot be used', () => {
  it('keeps objects in memory when the browser offers no storage, and says so', () => {
    const store = createCustomObjectStore(null);
    expect(store.status()).toEqual({ kind: 'unavailable', detail: null });
    store.add(object('A'));
    store.add(object('B'));
    store.remove('custom-a');
    expect(store.list()).toEqual([object('B')]);
    expect(
      storeErrorOf(() => {
        store.add(object('B'));
      }).kind,
    ).toBe('duplicate');
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBeNull();
  });

  it('falls back to memory when reading is refused', () => {
    const store = createCustomObjectStore(faultyStorage({ read: true }));
    expect(store.status()).toEqual({ kind: 'unavailable', detail: 'The operation is insecure.' });
    store.add(object('A'));
    expect(store.list()).toEqual([object('A')]);
  });

  it('reports a refused write and changes nothing', () => {
    createCustomObjectStore(localStorage).add(object('A'));
    const store = createCustomObjectStore(faultyStorage({ write: true }));
    const error = storeErrorOf(() => {
      store.add(object('B'));
    });
    expect(error.kind).toBe('write_failed');
    expect(error.problem).toEqual({ code: 'storage_refused', detail: 'The quota has been exceeded.' });
    expect(store.list()).toEqual([object('A')]);
    expect(store.status()).toEqual({ kind: 'ok' });
  });

  it('reports a refused discard', () => {
    localStorage.setItem(CUSTOM_OBJECTS_KEY, 'not json');
    const store = createCustomObjectStore(faultyStorage({ remove: true }));
    expect(
      storeErrorOf(() => {
        store.discardUnreadable();
      }).kind,
    ).toBe('write_failed');
    expect(store.status().kind).toBe('unreadable');
  });
});

describe('browserStorage', () => {
  it("is the page's localStorage", () => {
    expect(browserStorage()).toBe(window.localStorage);
  });

  it('is null where the browser throws on access', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    if (descriptor === undefined) throw new Error('window has no localStorage property to replace');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
    try {
      expect(browserStorage()).toBeNull();
    } finally {
      Object.defineProperty(window, 'localStorage', descriptor);
    }
  });
});

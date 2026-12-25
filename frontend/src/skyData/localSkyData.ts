// SkyData within the browser: the catalogue ships with the app, the user's own objects live in the
// browser's storage and every position is computed by the engine. Only a name lookup leaves
// the browser.

import { DEG_PER_HOUR } from '../astro/angles';
import { MEAN_OF_DATE } from '../astro/coords';
import { MS_PER_SECOND, jdFromUnixSeconds, localSiderealDeg } from '../astro/time';
import type { Catalog } from '../catalog/catalog';
import { newCustomObject, ObjectInputError } from '../catalog/customObject';
import { StoreError } from '../catalog/customObjectStore';
import type { CustomObjectStore } from '../catalog/customObjectStore';
import { ImportFileError, planImport, serializeObjects } from '../catalog/objectTransfer';
import { DEFAULT_SITE } from '../catalog/site';
import { LookupError } from '../lookup/sesame';
import type { LookupResult, SkyObject } from '../model/types';
import type { SkyEngine } from './engine';
import { SkyDataError } from './skyData';
import type { SkyData, SkyDataErrorKind } from './skyData';

export interface LocalSkyDataParts {
  catalog: Catalog;
  store: CustomObjectStore;
  engine: SkyEngine;
  /** Looks a name up at CDS; rejects with a `LookupError`. */
  resolveName: (name: string, signal: AbortSignal) => Promise<LookupResult>;
}

const KIND_BY_STORE_ERROR = {
  duplicate: 'duplicate',
  not_found: 'not_found',
  unreadable: 'storage',
  write_failed: 'storage',
} as const satisfies Record<StoreError['kind'], SkyDataErrorKind>;

const KIND_BY_LOOKUP_ERROR = {
  invalid_name: 'invalid_input',
  not_found: 'lookup_not_found',
  failed: 'lookup_failed',
} as const satisfies Record<LookupError['kind'], SkyDataErrorKind>;

/** The `SkyDataError` for an error of one of the parts; anything else is returned as it is. */
function translate(e: unknown): unknown {
  if (e instanceof ObjectInputError) return new SkyDataError('invalid_input', e.problem);
  if (e instanceof StoreError) return new SkyDataError(KIND_BY_STORE_ERROR[e.kind], e.problem);
  if (e instanceof ImportFileError) return new SkyDataError('import_file', e.problem);
  if (e instanceof LookupError) return new SkyDataError(KIND_BY_LOOKUP_ERROR[e.kind], e.problem);
  return e;
}

/** Runs `operation` as an asynchronous one whose failures are `SkyDataError`s. */
async function attempt<T>(operation: () => T | Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (e) {
    throw translate(e);
  }
}

export function createLocalSkyData({ catalog, store, engine, resolveName }: LocalSkyDataParts): SkyData {
  const allObjects = (): SkyObject[] => [...catalog.objects, ...store.list()];
  const allIds = (): Set<string> => new Set(allObjects().map((object) => object.id));

  return {
    defaultSite: DEFAULT_SITE,
    objects: () => attempt(allObjects),
    sky: (params, signal) => engine.sky({ objects: allObjects(), params }, signal),
    passes: (params, signal) => engine.passes({ objects: allObjects(), params }, signal),
    track: (params, signal) =>
      attempt(() => {
        const object = allObjects().find((candidate) => candidate.id === params.id);
        if (object === undefined) throw new SkyDataError('not_found', { code: 'object_not_found', id: params.id });
        return engine.track({ object, params }, signal);
      }),

    positions: (objects, { time, ...observer }, signal) =>
      engine.positions({ objects, params: { ...observer, timeMs: time.getTime() } }, signal),
    siderealHoursAt: (lonDeg, time) => {
      const jd = jdFromUnixSeconds(time.getTime() / MS_PER_SECOND);
      return localSiderealDeg(jd, lonDeg, MEAN_OF_DATE) / DEG_PER_HOUR;
    },

    resolve: (name, signal) => attempt(() => resolveName(name, signal)),

    createObject: (body) =>
      attempt(() => {
        const object = newCustomObject(body);
        if (catalog.contains(object.id)) throw new SkyDataError('duplicate', { code: 'object_exists' });
        store.add(object);
        return object;
      }),
    deleteObject: (id) =>
      attempt(() => {
        if (catalog.contains(id)) throw new SkyDataError('builtin', { code: 'object_builtin' });
        store.remove(id);
      }),

    exportObjects: () =>
      attempt(() => {
        const custom = store.list();
        return { text: serializeObjects(custom), count: custom.length };
      }),
    importObjects: (text) =>
      attempt(() => {
        const { accepted, skipped } = planImport(text, allIds());
        const added = accepted.map((entry) => entry.object);
        if (added.length > 0) store.addAll(added);
        return { added, skipped };
      }),

    storageStatus: () => attempt(() => store.status()),
    discardUnreadableObjects: () =>
      attempt(() => {
        store.discardUnreadable();
      }),
  };
}

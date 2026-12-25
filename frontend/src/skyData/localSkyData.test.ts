import { describe, expect, it, vi } from 'vitest';
import { loadCatalog } from '../catalog/catalog';
import { CUSTOM_OBJECTS_KEY, createCustomObjectStore } from '../catalog/customObjectStore';
import { DEFAULT_SITE } from '../catalog/site';
import { LookupError } from '../lookup/sesame';
import type { Problem } from '../model/problem';
import type { LookupResult } from '../model/types';
import { CUSTOM_SOURCE, storeCustomObject } from '../test/localData';
import type { SkyEngine } from './engine';
import { createDirectEngine } from '../test/directEngine';
import { createLocalSkyData } from './localSkyData';
import { SkyDataError } from './skyData';

const catalog = loadCatalog();
const SITE = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };
const TIME = '2026-12-24T18:00:00Z';
const RESOLVED: LookupResult = {
  name: 'm31',
  resolved_name: 'M 31',
  ra_deg: 10.684708,
  dec_deg: 41.26875,
  object_type: 'AGN',
};
const WHY: Problem = { code: 'lookup_name_required' };
const live = (): AbortSignal => new AbortController().signal;

function setup(storage: Storage | null = localStorage, engine: SkyEngine = createDirectEngine()) {
  const resolveName = vi.fn<(name: string, signal: AbortSignal) => Promise<LookupResult>>(() =>
    Promise.resolve(RESOLVED),
  );
  const skyData = createLocalSkyData({ catalog, store: createCustomObjectStore(storage), engine, resolveName });
  return { skyData, resolveName };
}
/** The rejection of `promise`, which must be a SkyDataError. */
async function failure(promise: Promise<unknown>): Promise<SkyDataError> {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof SkyDataError)) throw new Error(`expected a SkyDataError, got ${String(error)}`);
  return error;
}
/** An engine that notes what it is asked and answers nothing. */
function silentEngine() {
  const asked: unknown[] = [];
  const never = <T>(job: unknown): Promise<T> => {
    asked.push(job);
    return new Promise<T>(() => undefined);
  };
  const engine: SkyEngine = { sky: never, passes: never, track: never, positions: never };
  return { engine, asked };
}

describe('local SkyData: the catalogue', () => {
  it('uses the station as the default site', () => {
    expect(setup().skyData.defaultSite).toBe(DEFAULT_SITE);
  });

  it('lists the built-in objects, then the custom ones', async () => {
    const custom = storeCustomObject(CUSTOM_SOURCE);
    const objects = await setup().skyData.objects(live());
    expect(objects).toHaveLength(catalog.objects.length + 1);
    expect(objects.slice(0, catalog.objects.length)).toEqual(catalog.objects);
    expect(objects.at(-1)).toEqual(custom);
  });
});

describe('local SkyData: calculations', () => {
  it('works out the sky for every object, custom ones included, for the place that is asked for', () => {
    storeCustomObject(CUSTOM_SOURCE);
    const { engine, asked } = silentEngine();
    const { skyData } = setup(localStorage, engine);
    void skyData.sky({ ...SITE, min_alt: 20, pointing: null, time: TIME }, live());
    void skyData.passes({ ...SITE, min_alt: 20, pointing: null, from: TIME, hours: 24 }, live());
    expect(asked).toMatchObject([
      { params: { ...SITE, min_alt: 20, pointing: null, time: TIME } },
      { params: { ...SITE, min_alt: 20, pointing: null, from: TIME, hours: 24 } },
    ]);
    expect(
      asked.map((job) =>
        job !== null && typeof job === 'object' && 'objects' in job && Array.isArray(job.objects)
          ? job.objects.length
          : 0,
      ),
    ).toEqual([catalog.objects.length + 1, catalog.objects.length + 1]);
  });

  it('answers with the sky, the passes and the track of the engine', async () => {
    const { skyData } = setup();
    const sky = await skyData.sky({ ...SITE, min_alt: 20, pointing: null, time: TIME }, live());
    expect(sky.positions).toHaveLength(catalog.objects.length);
    expect(sky.site).toMatchObject({ lat: SITE.lat, lon: SITE.lon });
    const passes = await skyData.passes({ ...SITE, min_alt: 20, pointing: null, from: TIME, hours: 12 }, live());
    expect(passes.to).toBe('2026-12-25T06:00:00Z');
    const track = await skyData.track({ ...SITE, id: 'cas-a', from: TIME, hours: 1, step_min: 30 }, live());
    expect(track.object.id).toBe('cas-a');
    expect(track.points).toHaveLength(3);
  });

  it('tracks a custom object by its id', async () => {
    const custom = storeCustomObject(CUSTOM_SOURCE);
    const track = await setup().skyData.track({ ...SITE, id: custom.id, from: TIME, hours: 1, step_min: 30 }, live());
    expect(track.object).toEqual(custom);
  });

  it('rejects the track of an object it does not have with "not_found"', async () => {
    const error = await failure(
      setup().skyData.track({ ...SITE, id: 'ghost', from: TIME, hours: 1, step_min: 30 }, live()),
    );
    expect(error).toMatchObject({ kind: 'not_found', problem: { code: 'object_not_found', id: 'ghost' } });
  });

  it('rejects what the service does not accept with "invalid_input"', async () => {
    const error = await failure(
      setup().skyData.sky({ ...SITE, min_alt: 20, pointing: null, time: '2050-06-01T12:00:00Z' }, live()),
    );
    expect(error).toMatchObject({
      kind: 'invalid_input',
      problem: { code: 'calculation_input', reason: { code: 'year_range' } },
    });
  });
});

describe('local SkyData: one instant', () => {
  it('gives the positions of the objects asked for, in their order, in agreement with the sky', async () => {
    const { skyData } = setup();
    const sky = await skyData.sky({ ...SITE, min_alt: 20, pointing: null, time: TIME }, live());
    const wanted = [sky.positions[5], sky.positions[2]].flatMap((position) => (position ? [position] : []));
    const instant = await skyData.positions(
      wanted.map((position) => position.object),
      { ...SITE, time: new Date(TIME) },
      live(),
    );
    expect(instant.map((position) => position.id)).toEqual(wanted.map((position) => position.object.id));
    instant.forEach((position, index) => {
      expect(position.alt_deg).toBeCloseTo(wanted[index]?.alt_deg ?? Number.NaN, 9);
      expect(position.az_deg).toBeCloseTo(wanted[index]?.az_deg ?? Number.NaN, 9);
    });
  });

  it('rejects an instant outside the years that are covered with "invalid_input"', async () => {
    const { skyData } = setup();
    const error = await failure(
      skyData.positions(catalog.objects, { ...SITE, time: new Date('2050-06-01T12:00:00Z') }, live()),
    );
    expect(error.kind).toBe('invalid_input');
  });

  it('gives local mean sidereal time in hours', () => {
    const { skyData } = setup();
    // At the J2000 epoch Greenwich mean sidereal time was 18 h 41 min 50.5 s.
    const j2000 = new Date('2000-01-01T12:00:00Z');
    expect(skyData.siderealHoursAt(0, j2000)).toBeCloseTo(18 + 41 / 60 + 50.548 / 3600, 4);
    // Fifteen degrees east is one hour later; the result stays within one day.
    expect(skyData.siderealHoursAt(15, j2000)).toBeCloseTo(19 + 41 / 60 + 50.548 / 3600, 4);
    expect(skyData.siderealHoursAt(90, j2000)).toBeCloseTo(41 / 60 + 50.548 / 3600, 4);
  });
});

describe('local SkyData: name lookup', () => {
  it('passes the name and the signal to the resolver and its answer back', async () => {
    const { skyData, resolveName } = setup();
    const signal = live();
    expect(await skyData.resolve('m31', signal)).toBe(RESOLVED);
    expect(resolveName).toHaveBeenCalledExactlyOnceWith('m31', signal);
  });

  it.each([
    ['invalid_name', 'invalid_input'],
    ['not_found', 'lookup_not_found'],
    ['failed', 'lookup_failed'],
  ] as const)('translates a lookup that fails with "%s" to "%s"', async (lookupKind, kind) => {
    const { skyData, resolveName } = setup();
    resolveName.mockRejectedValueOnce(new LookupError(lookupKind, WHY));
    expect(await failure(skyData.resolve('x', live()))).toMatchObject({ kind, problem: WHY });
  });

  it('lets an abort through as it is', async () => {
    const { skyData, resolveName } = setup();
    const abort = new DOMException('gone', 'AbortError');
    resolveName.mockRejectedValueOnce(abort);
    await expect(skyData.resolve('x', live())).rejects.toBe(abort);
  });
});

describe('local SkyData: custom objects', () => {
  it('adds an object to the browser storage and returns it', async () => {
    const { skyData } = setup();
    const created = await skyData.createObject(CUSTOM_SOURCE, live());
    expect(created).toMatchObject({ id: 'custom-garden-source', source: 'custom', name: 'Garden Source' });
    expect(JSON.parse(localStorage.getItem(CUSTOM_OBJECTS_KEY) ?? '[]')).toEqual([created]);
    expect(await skyData.objects(live())).toContainEqual(created);
  });

  it('rejects an object that does not pass validation with "invalid_input"', async () => {
    const error = await failure(setup().skyData.createObject({ ...CUSTOM_SOURCE, dec_deg: 95 }, live()));
    expect(error).toMatchObject({ kind: 'invalid_input', problem: { code: 'object_dec_range' } });
  });

  it('rejects a second object of the same name with "duplicate"', async () => {
    const { skyData } = setup();
    await skyData.createObject(CUSTOM_SOURCE, live());
    const error = await failure(skyData.createObject({ ...CUSTOM_SOURCE, name: 'garden source' }, live()));
    expect(error.kind).toBe('duplicate');
  });

  it('reports a browser that refuses to store with "storage"', async () => {
    const { skyData } = setup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    const error = await failure(skyData.createObject(CUSTOM_SOURCE, live()));
    expect(error.kind).toBe('storage');
    expect(error.problem).toEqual({ code: 'storage_refused', detail: 'The quota has been exceeded.' });
  });

  it('deletes a custom object, and only a custom one', async () => {
    const custom = storeCustomObject(CUSTOM_SOURCE);
    const { skyData } = setup();
    expect(await failure(skyData.deleteObject('cas-a'))).toMatchObject({
      kind: 'builtin',
      problem: { code: 'object_builtin' },
    });
    expect((await failure(skyData.deleteObject('custom-ghost'))).kind).toBe('not_found');

    await skyData.deleteObject(custom.id);
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBe('[]');
  });

  it('exports the custom objects as the text of a file, with their number', async () => {
    const custom = storeCustomObject(CUSTOM_SOURCE);
    const { text, count } = await setup().skyData.exportObjects(live());
    expect(count).toBe(1);
    expect(JSON.parse(text)).toMatchObject({ format: 'sky-tracker/custom-objects', version: 1, objects: [custom] });
  });

  it('imports what is new from such a file and reports the rest', async () => {
    storeCustomObject(CUSTOM_SOURCE);
    const { skyData } = setup();
    const { text } = await skyData.exportObjects(live());
    const file = JSON.stringify({
      format: 'sky-tracker/custom-objects',
      version: 1,
      objects: [
        { name: 'New One', ra_deg: 40, dec_deg: 60 },
        { name: 'Garden Source', ra_deg: 1, dec_deg: 2 },
      ],
    });
    const report = await skyData.importObjects(file, live());
    expect(report.added.map((object) => object.id)).toEqual(['custom-new-one']);
    expect(report.skipped).toMatchObject([{ position: 2, name: 'Garden Source' }]);
    expect((await skyData.exportObjects(live())).count).toBe(2);

    // Importing what is there already adds nothing and writes nothing.
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    expect((await skyData.importObjects(text, live())).added).toEqual([]);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('rejects a text that is not such a file with "import_file"', async () => {
    const error = await failure(setup().skyData.importObjects('{"format":"something else"}', live()));
    expect(error).toMatchObject({ kind: 'import_file', problem: { code: 'file_not_export' } });
  });
});

describe('local SkyData: storage', () => {
  it('says that the storage works', async () => {
    expect(await setup().skyData.storageStatus(live())).toEqual({ kind: 'ok' });
  });

  it('says that there is none, and keeps objects for as long as the page lives', async () => {
    const { skyData } = setup(null);
    expect((await skyData.storageStatus(live())).kind).toBe('unavailable');
    const created = await skyData.createObject(CUSTOM_SOURCE, live());
    expect(await skyData.objects(live())).toContainEqual(created);
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBeNull();
  });

  it('reports unreadable stored objects, refuses to write over them, and discards them only on request', async () => {
    localStorage.setItem(CUSTOM_OBJECTS_KEY, '{not json');
    const { skyData } = setup();
    expect(await skyData.storageStatus(live())).toMatchObject({ kind: 'unreadable', raw: '{not json' });
    expect((await failure(skyData.createObject(CUSTOM_SOURCE, live()))).kind).toBe('storage');
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBe('{not json');

    await skyData.discardUnreadableObjects(live());
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBeNull();
    expect(await skyData.storageStatus(live())).toEqual({ kind: 'ok' });
    await skyData.createObject(CUSTOM_SOURCE, live());
  });
});

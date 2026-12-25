// The app's own SkyData for tests: the real catalogue and calculations, run in place, with the
// custom objects in jsdom's localStorage and a stand-in for the CDS name resolver.
import { vi } from 'vitest';
import { loadCatalog } from '../catalog/catalog';
import { newCustomObject } from '../catalog/customObject';
import type { CustomObject } from '../catalog/customObject';
import { createCustomObjectStore } from '../catalog/customObjectStore';
import { resolveName } from '../lookup/sesame';
import type { NewObject } from '../model/types';
import type { EngineJob, SkyEngine } from '../skyData/engine';
import { createDirectEngine } from './directEngine';
import { createLocalSkyData } from '../skyData/localSkyData';
import { SkyDataError } from '../skyData/skyData';
import type { SkyData } from '../skyData/skyData';
import { fakeSesame, isSesameUrl } from './sesame';

const catalog = loadCatalog();

/** Objects on the page when the user has added none: the radio sources and solar-system bodies that ship with the app. */
export const CATALOGUE_SIZE = catalog.objects.length;

export interface TestData {
  skyData: SkyData;
  /** Every calculation asked of the engine so far, in order. */
  jobs: () => readonly EngineJob[];
  /** Every address fetched so far. Only name lookups are answered; anything else fails. */
  fetched: () => string[];
  /**
   * Makes every calculation fail the way a crashed worker does, with `detail` as the reason,
   * until it is called with null.
   */
  breakEngine: (detail: string | null) => void;
  /** Keeps every calculation from here on waiting, until the returned function lets them all go. */
  holdEngine: () => () => void;
}

interface EngineControl {
  jobs: EngineJob[];
  /** Resolves when the calculations may go on; null while nothing holds them. */
  held: Promise<void> | null;
  brokenBy: string | null;
}

/** The engine that runs in place, which notes every job, and waits or fails on demand. */
function testEngine(control: EngineControl): SkyEngine {
  const engine = createDirectEngine();
  const admit = async (job: EngineJob): Promise<void> => {
    control.jobs.push(job);
    if (control.held !== null) await control.held;
    if (control.brokenBy !== null) {
      throw new SkyDataError('engine', { code: 'engine_failed', detail: control.brokenBy });
    }
  };
  return {
    sky: async (job, signal) => {
      await admit({ kind: 'sky', ...job });
      return engine.sky(job, signal);
    },
    passes: async (job, signal) => {
      await admit({ kind: 'passes', ...job });
      return engine.passes(job, signal);
    },
    track: async (job, signal) => {
      await admit({ kind: 'track', ...job });
      return engine.track(job, signal);
    },
    positions: async (job, signal) => {
      await admit({ kind: 'positions', ...job });
      return engine.positions(job, signal);
    },
  };
}

const addressOf = (input: string | URL | Request): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

/** Replaces `fetch` by the stand-in name resolver and returns the addresses it is asked for. */
function installSesame(): () => string[] {
  const fetchMock = vi.fn<(input: string | URL | Request) => Promise<Response>>((input) => {
    const url = addressOf(input);
    return isSesameUrl(url) ? fakeSesame(url) : Promise.reject(new TypeError(`the app must not fetch ${url}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  return () => fetchMock.mock.calls.map(([input]) => addressOf(input));
}

/** The local SkyData on jsdom's localStorage, reading whatever a test stored there before. */
export function installTestData(): TestData {
  const control: EngineControl = { jobs: [], held: null, brokenBy: null };
  const fetched = installSesame();
  const skyData = createLocalSkyData({
    catalog,
    store: createCustomObjectStore(localStorage),
    engine: testEngine(control),
    resolveName: (name, signal) => resolveName(name, signal),
  });
  return {
    skyData,
    jobs: () => control.jobs,
    fetched,
    breakEngine: (detail) => {
      control.brokenBy = detail;
    },
    holdEngine: () => {
      let letGo = (): void => undefined;
      control.held = new Promise((resolve) => {
        letGo = resolve;
      });
      return () => {
        control.held = null;
        letGo();
      };
    },
  };
}

/** Puts a custom object in localStorage, as if the user had added it on an earlier visit. */
export function storeCustomObject(source: NewObject): CustomObject {
  const object = newCustomObject(source);
  createCustomObjectStore(localStorage).add(object);
  return object;
}

/** A source that is not in the catalogue; the custom object most tests use. */
export const CUSTOM_SOURCE: NewObject = {
  name: 'Garden Source',
  ra_deg: 212.8355,
  dec_deg: 52.2028,
  kind: 'radio_galaxy',
  flux_jy_1400: 22.7,
};

import { loadCatalog } from '../catalog/catalog';
import { browserStorage, createCustomObjectStore } from '../catalog/customObjectStore';
import { resolveName } from '../lookup/sesame';
import { createWorkerEngine } from './engineClient';
import { openEngineWorker } from './engineWorkerPort';
import { createLocalSkyData } from './localSkyData';
import type { SkyData } from './skyData';

/**
 * The SkyData of the app in a browser: the built-in catalogue, the custom objects in
 * localStorage, the calculations in a worker and name lookups at CDS.
 */
export function createBrowserSkyData(): SkyData {
  return createLocalSkyData({
    catalog: loadCatalog(),
    store: createCustomObjectStore(browserStorage()),
    engine: createWorkerEngine(openEngineWorker),
    resolveName: (name, signal) => resolveName(name, signal),
  });
}

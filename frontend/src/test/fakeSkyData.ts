// A SkyData for tests of single components: only the operations a test supplies do anything.
import { DEFAULT_SITE } from '../catalog/site';
import { SkyDataError } from '../skyData/skyData';
import type { SkyData } from '../skyData/skyData';

const unexpected = (operation: string) => (): Promise<never> =>
  Promise.reject(
    new SkyDataError('failed', { code: 'unexpected', detail: `${operation} was not expected in this test` }),
  );

export function fakeSkyData(operations: Partial<SkyData> = {}): SkyData {
  return {
    defaultSite: DEFAULT_SITE,
    objects: unexpected('objects'),
    sky: unexpected('sky'),
    passes: unexpected('passes'),
    track: unexpected('track'),
    positions: unexpected('positions'),
    siderealHoursAt: () => 0,
    resolve: unexpected('resolve'),
    createObject: unexpected('createObject'),
    deleteObject: unexpected('deleteObject'),
    exportObjects: unexpected('exportObjects'),
    importObjects: unexpected('importObjects'),
    storageStatus: () => Promise.resolve({ kind: 'ok' }),
    discardUnreadableObjects: unexpected('discardUnreadableObjects'),
    ...operations,
  };
}

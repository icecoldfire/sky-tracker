// Persistence of the user's own observing location in localStorage.

import type { Problem } from '../model/problem';
import { readSetting, writeSetting } from './settingStorage';
import { isRecord } from './shape';

export interface SiteOverride {
  name: string;
  lat: number;
  lon: number;
  /** Height above sea level in metres. */
  elevationM: number;
}

export const SITE_STORAGE_KEY = 'sky-tracker.site.v1';

const MAX_LATITUDE_DEG = 90;
const MAX_LONGITUDE_DEG = 180;
/** Every place on land lies between these heights: the Dead Sea shore and the top of Everest. */
export const SITE_ELEVATION_MIN_M = -500;
export const SITE_ELEVATION_MAX_M = 9000;
/** Height of a new location until the user says otherwise. */
export const DEFAULT_SITE_ELEVATION_M = 0;

/** What is wrong with a location, or null when it can be used. NaN is out of every range. */
export function validateSite({ name, lat, lon, elevationM }: SiteOverride): Problem | null {
  if (name.trim() === '') return { code: 'site_name_required' };
  if (!(Math.abs(lat) <= MAX_LATITUDE_DEG)) return { code: 'latitude_range' };
  if (!(Math.abs(lon) <= MAX_LONGITUDE_DEG)) return { code: 'longitude_range' };
  if (!(elevationM >= SITE_ELEVATION_MIN_M && elevationM <= SITE_ELEVATION_MAX_M)) {
    return { code: 'site_elevation_range', min: SITE_ELEVATION_MIN_M, max: SITE_ELEVATION_MAX_M };
  }
  return null;
}

export function parseSiteOverride(raw: string | null): SiteOverride | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { name, lat, lon, elevationM } = value;
    if (typeof name !== 'string' || typeof lat !== 'number' || typeof lon !== 'number') return null;
    if (typeof elevationM !== 'number') return null;
    const site: SiteOverride = { name, lat, lon, elevationM };
    return validateSite(site) === null ? site : null;
  } catch {
    return null;
  }
}

export function loadSiteOverride(): SiteOverride | null {
  return parseSiteOverride(readSetting(SITE_STORAGE_KEY));
}

export function saveSiteOverride(site: SiteOverride | null): void {
  writeSetting(SITE_STORAGE_KEY, site === null ? null : JSON.stringify(site));
}

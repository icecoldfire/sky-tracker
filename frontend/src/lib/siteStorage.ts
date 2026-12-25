// Persistence of the user's own observing location in localStorage.

import type { Problem } from '../model/problem';
import { readSetting, writeSetting } from './settingStorage';
import type { SaveResult } from './settingStorage';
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

export type SiteField = keyof SiteOverride;

/** What is wrong with each field of a location; empty when it can be used. NaN is out of every range. */
export function siteProblems({ name, lat, lon, elevationM }: SiteOverride): Partial<Record<SiteField, Problem>> {
  const problems: Partial<Record<SiteField, Problem>> = {};
  if (name.trim() === '') problems.name = { code: 'site_name_required' };
  if (!(Math.abs(lat) <= MAX_LATITUDE_DEG)) problems.lat = { code: 'latitude_range' };
  if (!(Math.abs(lon) <= MAX_LONGITUDE_DEG)) problems.lon = { code: 'longitude_range' };
  if (!(elevationM >= SITE_ELEVATION_MIN_M && elevationM <= SITE_ELEVATION_MAX_M)) {
    problems.elevationM = { code: 'site_elevation_range', min: SITE_ELEVATION_MIN_M, max: SITE_ELEVATION_MAX_M };
  }
  return problems;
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
    return Object.keys(siteProblems(site)).length === 0 ? site : null;
  } catch {
    return null;
  }
}

export function loadSiteOverride(): SiteOverride | null {
  return parseSiteOverride(readSetting(SITE_STORAGE_KEY));
}

export function saveSiteOverride(site: SiteOverride | null): SaveResult {
  return writeSetting(SITE_STORAGE_KEY, site === null ? null : JSON.stringify(site));
}

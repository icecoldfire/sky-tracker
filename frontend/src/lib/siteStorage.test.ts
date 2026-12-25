import { describe, expect, it } from 'vitest';
import {
  SITE_ELEVATION_MAX_M,
  SITE_ELEVATION_MIN_M,
  SITE_STORAGE_KEY,
  loadSiteOverride,
  parseSiteOverride,
  saveSiteOverride,
  validateSite,
} from './siteStorage';
import type { SiteOverride } from './siteStorage';

const HOME: SiteOverride = { name: 'Home', lat: 50.5, lon: 4.1, elevationM: 35 };
const site = (changes: Partial<SiteOverride>): SiteOverride => ({ ...HOME, ...changes });

describe('validateSite', () => {
  it('accepts a named site inside the coordinate ranges', () => {
    expect(validateSite(HOME)).toBeNull();
    expect(validateSite(site({ lat: -90, lon: 180 }))).toBeNull();
    expect(validateSite(site({ elevationM: SITE_ELEVATION_MIN_M }))).toBeNull();
    expect(validateSite(site({ elevationM: SITE_ELEVATION_MAX_M }))).toBeNull();
  });

  it('says what is wrong', () => {
    expect(validateSite(site({ name: '  ' }))).toEqual({ code: 'site_name_required' });
    expect(validateSite(site({ lat: 91 }))).toEqual({ code: 'latitude_range' });
    expect(validateSite(site({ lat: Number.NaN }))).toEqual({ code: 'latitude_range' });
    expect(validateSite(site({ lon: -181 }))).toEqual({ code: 'longitude_range' });
  });

  it.each([SITE_ELEVATION_MIN_M - 1, SITE_ELEVATION_MAX_M + 1, Number.NaN])('refuses a height of %d m', (elevationM) => {
    expect(validateSite(site({ elevationM }))).toEqual({ code: 'site_elevation_range', min: -500, max: 9000 });
  });
});

describe('parseSiteOverride', () => {
  it('reads a stored site', () => {
    expect(parseSiteOverride('{"name":"Home","lat":50.5,"lon":4.1,"elevationM":35}')).toEqual(HOME);
  });

  it.each([
    null,
    '',
    'not json',
    '[]',
    '{"name":"Home"}',
    '{"name":"Home","lat":50.5,"lon":4.1}',
    '{"name":"Home","lat":"50","lon":4,"elevationM":35}',
    '{"name":"Home","lat":500,"lon":4,"elevationM":35}',
    '{"name":"Home","lat":50,"lon":4,"elevationM":"35"}',
    '{"name":"Home","lat":50,"lon":4,"elevationM":35000}',
  ])('rejects %j', (raw) => {
    expect(parseSiteOverride(raw)).toBeNull();
  });
});

describe('localStorage round trip', () => {
  it('saves, loads and clears the override', () => {
    expect(loadSiteOverride()).toBeNull();
    saveSiteOverride(HOME);
    expect(loadSiteOverride()).toEqual(HOME);
    saveSiteOverride(null);
    expect(loadSiteOverride()).toBeNull();
    expect(localStorage.getItem(SITE_STORAGE_KEY)).toBeNull();
  });
});

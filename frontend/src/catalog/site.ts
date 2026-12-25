import type { Site } from '../model/types';

/** The observer used until the user chooses another location. */
export const DEFAULT_SITE: Site = {
  name: 'Urania interferometer',
  lat: 51.190437,
  lon: 4.581456,
  elevation_m: 9,
};

/**
 * The instrument at that site: two fixed dishes on an east–west baseline of 149 wavelengths
 * (31.4 m), observing the 21 cm hydrogen line.
 */
export const INSTRUMENT = { frequencyMhz: 1420.4, baselineWavelengths: 149 } as const;

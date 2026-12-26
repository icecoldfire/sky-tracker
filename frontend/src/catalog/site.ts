import type { Site } from '../model/types';

/** The observer used until the user chooses another location. */
export const DEFAULT_SITE: Site = {
  name: 'Urania interferometer',
  lat: 51.190437,
  lon: 4.581456,
  elevation_m: 9,
};

/**
 * The instrument at that site: two fixed dishes on an east–west baseline of 149 wavelengths,
 * observing at 1415.6 MHz, just below the 1420.4 MHz hydrogen line.
 */
export const INSTRUMENT = { frequencyMhz: 1415.6, baselineWavelengths: 149 } as const;

const SPEED_OF_LIGHT_M_PER_S = 299_792_458;
const HZ_PER_MHZ = 1e6;

/** Wavelength the interferometer observes at, in metres (21.2 cm). */
export const OBSERVING_WAVELENGTH_M = SPEED_OF_LIGHT_M_PER_S / (INSTRUMENT.frequencyMhz * HZ_PER_MHZ);

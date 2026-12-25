import type { ObjectKind } from '../model/types';

// SIMBAD object-type codes (otype) → the app's coarse kinds. Only unambiguous codes are listed;
// anything else leaves the user's choice untouched.
const KIND_BY_OTYPE: Readonly<Record<string, ObjectKind>> = {
  QSO: 'quasar',
  BLL: 'quasar',
  Bla: 'quasar',
  Psr: 'pulsar',
  HII: 'hii_region',
  SNR: 'supernova_remnant',
  rG: 'radio_galaxy',
  Sy1: 'radio_galaxy',
  Sy2: 'radio_galaxy',
  AGN: 'radio_galaxy',
  G: 'galaxy',
  GiG: 'galaxy',
  GiC: 'galaxy',
  Pl: 'planet',
};

/** Suggests a kind for a SIMBAD otype, or null when there is no clear mapping. */
export function kindFromSimbadType(otype: string | null): ObjectKind | null {
  if (otype === null) return null;
  return KIND_BY_OTYPE[otype.trim()] ?? null;
}

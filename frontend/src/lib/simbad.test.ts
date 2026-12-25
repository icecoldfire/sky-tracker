import { describe, expect, it } from 'vitest';
import { kindFromSimbadType } from './simbad';

describe('kindFromSimbadType', () => {
  it('maps unambiguous SIMBAD types', () => {
    expect(kindFromSimbadType('QSO')).toBe('quasar');
    expect(kindFromSimbadType('Psr')).toBe('pulsar');
    expect(kindFromSimbadType(' SNR ')).toBe('supernova_remnant');
    expect(kindFromSimbadType('HII')).toBe('hii_region');
  });

  it('makes no suggestion for unknown or missing types', () => {
    expect(kindFromSimbadType('Star')).toBeNull();
    expect(kindFromSimbadType(null)).toBeNull();
  });
});

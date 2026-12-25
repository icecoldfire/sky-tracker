import { describe, expect, it, vi } from 'vitest';
import type { SkyObject } from '../model/types';
import { AstroInternalError, computePasses, computeSky, computeTrack } from './service';

// A Julian date that cannot be written as a timestamp does not arise from valid input (the
// instants are confined to 1800–2049), so the path is reached here by making the formatter
// refuse everything.
vi.mock('./clock', () => ({ formatJd: (): null => null }));

const SOURCE: SkyObject = {
  id: 'tau-a',
  name: 'Taurus A',
  aliases: [],
  kind: 'supernova_remnant',
  source: 'builtin',
  ra_deg: 83.633,
  dec_deg: 22.0145,
  flux_jy_1400: 930,
  description: '',
};
const SITE = { lat: 51.190_437, lon: 4.581_456, elevationM: 9 };
const NOON = new Date('2026-12-24T12:00:00Z');

describe('a Julian date that is not a timestamp', () => {
  it('is reported as a typed internal error', () => {
    const runs = [
      () => computeSky([SOURCE], { ...SITE, minAlt: 20, pointing: null, time: NOON }),
      () => computePasses([SOURCE], { ...SITE, minAlt: 20, pointing: null, from: NOON, hours: 24 }),
      () => computeTrack(SOURCE, { ...SITE, from: NOON, hours: 24, stepMin: 10 }),
    ];
    for (const run of runs) {
      let thrown: unknown;
      try {
        run();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(AstroInternalError);
      if (!(thrown instanceof AstroInternalError)) continue;
      expect(thrown.name).toBe('AstroInternalError');
      expect(thrown.message).toMatch(/^Julian date 24613\d\d(\.\d+)? is not a timestamp$/);
    }
  });
});

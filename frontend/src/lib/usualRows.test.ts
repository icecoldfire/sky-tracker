import { describe, expect, it } from 'vitest';
import { computePasses } from '../astro/service';
import { loadCatalog } from '../catalog/catalog';
import { DEFAULT_SITE } from '../catalog/site';
import { buildBeamSchedule, crossesBeam } from './beamSchedule';
import { DEFAULT_POINTING } from './pointingStorage';
import { MIN_ALT_DEFAULT, PASS_WINDOW_DEFAULT_HOURS } from './settings';
import { buildTransitSchedule } from './timeline';
import { USUAL_ROWS } from './usualRows';

const { objects } = loadCatalog();
const MONTHS = 12;
/** What moves, the Sun, the Moon and the planets, is up on some days and not on others. */
const MOST_ROWS_OFF = 4;
const sum = (rows: readonly number[]): number => rows.reduce((total, n) => total + n, 0);

describe('USUAL_ROWS', () => {
  it('has the objects of the built-in catalogue', () => {
    expect(objects).toHaveLength(USUAL_ROWS.objects);
    expect(objects.filter((object) => object.aliases.length > 0)).toHaveLength(USUAL_ROWS.aliased);
  });

  it('is close to what a day at the station gives, all year', () => {
    const counts = Array.from({ length: MONTHS }, (_, month) => {
      const answer = computePasses(objects, {
        lat: DEFAULT_SITE.lat,
        lon: DEFAULT_SITE.lon,
        elevationM: DEFAULT_SITE.elevation_m,
        minAlt: MIN_ALT_DEFAULT,
        from: new Date(Date.UTC(2027, month, 10, 18)),
        hours: PASS_WINDOW_DEFAULT_HOURS,
        pointing: DEFAULT_POINTING,
      });
      const inBeam = buildBeamSchedule(answer.passes, answer.beam_culminations).filter((entry) =>
        crossesBeam(entry.crossing),
      );
      return {
        timeline: new Set(answer.passes.map((pass) => pass.object.id)).size,
        schedule: buildTransitSchedule(answer.passes).length,
        scheduleInBeam: inBeam.length,
      };
    });
    const usual = {
      timeline: USUAL_ROWS.timeline,
      schedule: sum(USUAL_ROWS.schedule),
      scheduleInBeam: sum(USUAL_ROWS.scheduleInBeam),
    };
    for (const name of ['timeline', 'schedule', 'scheduleInBeam'] as const)
      for (const count of counts) expect(Math.abs(count[name] - usual[name]), name).toBeLessThanOrEqual(MOST_ROWS_OFF);
  });
});

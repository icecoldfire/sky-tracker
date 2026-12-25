import { describe, expect, it, vi } from 'vitest';
import * as service from '../astro/service';
import { loadCatalog } from '../catalog/catalog';
import { runJob } from './runJob';
import type { EngineJob } from './engine';

const SITE = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };
/** The same place as the service takes it. */
const OBSERVER = { lat: SITE.lat, lon: SITE.lon, elevationM: SITE.elevation_m };
const objects = loadCatalog().objects;
const casA = objects.find((object) => object.id === 'cas-a') ?? objects[0];
if (casA === undefined) throw new Error('the catalogue is empty');

const skyJob = (time: string): EngineJob => ({
  kind: 'sky',
  objects,
  params: { ...SITE, min_alt: 20, pointing: null, time },
});

describe('runJob', () => {
  it('works out the sky for the instant of the job', () => {
    const outcome = runJob(skyJob('2026-12-24T18:00:00Z'));
    expect(outcome).toEqual({
      kind: 'sky',
      value: service.computeSky(objects, {
        ...OBSERVER,
        minAlt: 20,
        pointing: null,
        time: new Date('2026-12-24T18:00:00Z'),
      }),
    });
    expect(outcome.kind === 'sky' && outcome.value.positions).toHaveLength(objects.length);
  });

  it('places the observer at the height of the job', () => {
    const moon = objects.filter((object) => object.id === 'moon');
    const at = (elevation_m: number) => {
      const outcome = runJob({
        kind: 'sky',
        objects: moon,
        params: { ...SITE, elevation_m, min_alt: 20, pointing: null, time: '2026-12-24T18:00:00Z' },
      });
      return outcome.kind === 'sky' ? outcome.value.positions[0]?.alt_deg : undefined;
    };
    // The Moon is near enough for a mountain to matter.
    expect(at(8000)).not.toBe(at(0));
    expect(at(8000)).toBeCloseTo(at(0) ?? Number.NaN, 2);
  });

  it('works out the passes of a window', () => {
    const outcome = runJob({
      kind: 'passes',
      objects: [casA],
      params: { ...SITE, min_alt: 20, pointing: null, from: '2026-12-24T18:00:00Z', hours: 24 },
    });
    expect(outcome).toMatchObject({
      kind: 'passes',
      value: { from: '2026-12-24T18:00:00Z', to: '2026-12-25T18:00:00Z', min_alt: 20 },
    });
    // Cassiopeia A never sets at Broechem: one pass, open at both ends.
    expect(outcome.kind === 'passes' && outcome.value.passes).toMatchObject([
      { object: { id: 'cas-a' }, starts_before_window: true, ends_after_window: true },
    ]);
  });

  it('hands the pointing of the dishes on', () => {
    const pointing = { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 } as const;
    const sky = runJob({
      kind: 'sky',
      objects: [casA],
      params: { ...SITE, min_alt: 20, pointing, time: '2026-12-24T18:00:00Z' },
    });
    expect(sky).toMatchObject({ value: { pointing, positions: [{ beam: { next_transit: { kind: 'crossing' } } }] } });
    const passes = runJob({
      kind: 'passes',
      objects: [casA],
      params: { ...SITE, min_alt: 20, pointing, from: '2026-12-24T18:00:00Z', hours: 24 },
    });
    expect(passes).toMatchObject({ value: { pointing, beam_culminations: [{ crossing: { kind: 'crossing' } }] } });
  });

  it('works out the track of one object', () => {
    const outcome = runJob({
      kind: 'track',
      object: casA,
      params: { ...SITE, id: 'cas-a', from: '2026-12-24T18:00:00Z', hours: 2, step_min: 30 },
    });
    expect(outcome.kind === 'track' && outcome.value.points.map((point) => point.time)).toEqual([
      '2026-12-24T18:00:00Z',
      '2026-12-24T18:30:00Z',
      '2026-12-24T19:00:00Z',
      '2026-12-24T19:30:00Z',
      '2026-12-24T20:00:00Z',
    ]);
  });

  it('works out where the objects are at an instant, to the millisecond', () => {
    const timeMs = Date.parse('2026-12-24T18:00:00.500Z');
    expect(runJob({ kind: 'positions', objects: [casA], params: { ...SITE, timeMs } })).toEqual({
      kind: 'positions',
      value: service.computePositions([casA], { ...OBSERVER, time: new Date(timeMs) }),
    });
  });

  it('answers a value the service does not accept with "invalid_input" and its reason', () => {
    expect(runJob(skyJob('2050-06-01T12:00:00Z'))).toEqual({
      kind: 'error',
      failure: {
        kind: 'invalid_input',
        reason: { code: 'year_range', field: 'time', min: 1800, max: 2049 },
      },
    });
    expect(runJob(skyJob('not a time'))).toMatchObject({ kind: 'error', failure: { kind: 'invalid_input' } });
  });

  it('answers any other error of the service with "failed", and never throws', () => {
    vi.spyOn(service, 'computeSky').mockImplementationOnce(() => {
      throw new service.AstroInternalError('the series did not converge');
    });
    expect(runJob(skyJob('2026-12-24T18:00:00Z'))).toEqual({
      kind: 'error',
      failure: { kind: 'failed', message: 'the series did not converge' },
    });
  });
});

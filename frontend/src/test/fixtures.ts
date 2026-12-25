// Typed builders for the objects of the data model used across the tests.
import type { Pass, Position, SkyObject, Transit } from '../model/types';

export function makeObject(overrides: Partial<SkyObject> = {}): SkyObject {
  return {
    id: 'cas-a',
    name: 'Cassiopeia A',
    aliases: ['Cas A', '3C 461'],
    kind: 'supernova_remnant',
    source: 'builtin',
    ra_deg: 350.85,
    dec_deg: 58.815,
    flux_jy_1400: 1700,
    description: 'Supernova remnant.',
    ...overrides,
  };
}

export function makePosition(object: Partial<SkyObject> = {}, overrides: Partial<Omit<Position, 'object'>> = {}): Position {
  return {
    object: makeObject(object),
    ra_deg: 350.85,
    dec_deg: 58.815,
    alt_deg: 45,
    az_deg: 90,
    hour_angle_deg: -30,
    is_up: true,
    visibility: 'rises_and_sets',
    transit_alt_deg: 82.3,
    next_transit: '2026-12-24T20:00:00Z',
    lower_transit_alt_deg: -5,
    next_lower_transit: '2026-12-25T07:58:02Z',
    next_rise: '2026-12-25T10:00:00Z',
    next_set: '2026-12-25T02:00:00Z',
    ...overrides,
  };
}

export function makeTransit(time: string, overrides: Partial<Omit<Transit, 'time'>> = {}): Transit {
  return { time, alt_deg: 82.3, az_deg: 0, ...overrides };
}

export function makePass(object: Partial<SkyObject> = {}, overrides: Partial<Omit<Pass, 'object'>> = {}): Pass {
  return {
    object: makeObject(object),
    start: '2026-12-24T19:00:00Z',
    end: '2026-12-24T23:00:00Z',
    starts_before_window: false,
    ends_after_window: false,
    transits: [makeTransit('2026-12-24T21:00:00Z')],
    lower_transits: [],
    max_alt_deg: 82.3,
    ...overrides,
  };
}

/**
 * A source at declination +75°, which never sets at 51.2° north: it culminates 66.2° up in the
 * north, and half a sidereal day later 36.2° up, below the pole.
 */
export const CIRCUMPOLAR_PASS: Pass = makePass(
  { id: 'polar', name: 'Polar Source', aliases: [], kind: 'quasar', dec_deg: 75 },
  {
    start: '2026-12-24T18:00:00Z',
    end: '2026-12-25T18:00:00Z',
    starts_before_window: true,
    ends_after_window: true,
    transits: [makeTransit('2026-12-25T08:58:02Z', { alt_deg: 66.2 })],
    lower_transits: [makeTransit('2026-12-24T21:00:00Z', { alt_deg: 36.2 })],
    max_alt_deg: 66.2,
  },
);

/** The instant the test clock is frozen at: 19:00 in Brussels (CET), 18:00 UTC. */
export const TEST_NOW_ISO = '2026-12-24T18:00:00Z';
export const testClock = (): Date => new Date(TEST_NOW_ISO);

// Typed builders for the objects of the data model used across the tests.
import type { BeamCrossing, Pass, Position, SkyObject, Transit, WindowCulmination } from '../model/types';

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

export function makePosition(
  object: Partial<SkyObject> = {},
  overrides: Partial<Omit<Position, 'object'>> = {},
): Position {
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
    transit_az_deg: 0,
    next_transit: '2026-12-24T20:00:00Z',
    lower_transit_alt_deg: -5,
    lower_transit_az_deg: 0,
    next_lower_transit: '2026-12-25T07:58:02Z',
    next_rise: '2026-12-25T10:00:00Z',
    next_set: '2026-12-25T02:00:00Z',
    beam: null,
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

/** A crossing of the beam between two instants. */
export const makeCrossing = (entry: string, exit: string): BeamCrossing => ({ kind: 'crossing', entry, exit });

/** Cassiopeia A crossing a 5° beam 82° up in the north, wholly inside the window of the tests. */
export function makeWindowCulmination(
  object: Partial<SkyObject> = {},
  overrides: Partial<Omit<WindowCulmination, 'object'>> = {},
): WindowCulmination {
  return {
    object: makeObject(object),
    culmination: 'upper',
    transit: makeTransit('2026-12-24T21:00:00Z'),
    offset_deg: 0.3,
    offset_direction: 'higher',
    below_min_alt: false,
    crossing: makeCrossing('2026-12-24T20:40:20Z', '2026-12-24T21:19:40Z'),
    starts_before_window: false,
    ends_after_window: false,
    reaches_min_alt: true,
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

/** The two culminations of `CIRCUMPOLAR_PASS` for dishes 36° up in the north: it crosses at the lower one. */
export const CIRCUMPOLAR_CULMINATIONS: readonly WindowCulmination[] = [
  makeWindowCulmination(CIRCUMPOLAR_PASS.object, {
    culmination: 'lower',
    transit: makeTransit('2026-12-24T21:00:00Z', { alt_deg: 36.2 }),
    offset_deg: 0.2,
    crossing: makeCrossing('2026-12-24T20:21:20Z', '2026-12-24T21:38:40Z'),
  }),
  makeWindowCulmination(CIRCUMPOLAR_PASS.object, {
    transit: makeTransit('2026-12-25T08:58:02Z', { alt_deg: 66.2 }),
    offset_deg: 30.2,
    crossing: { kind: 'miss' },
  }),
];

/** Cassiopeia A ten minutes past its transit when the window of the tests opens, at 18:00 UTC: still in a 5° beam. */
export const PASS_IN_PROGRESS: Pass = makePass(
  {},
  { start: '2026-12-24T18:00:00Z', starts_before_window: true, transits: [] },
);
export const CROSSING_IN_PROGRESS: WindowCulmination = makeWindowCulmination(
  {},
  {
    transit: makeTransit('2026-12-24T17:50:00Z'),
    crossing: makeCrossing('2026-12-24T17:30:20Z', '2026-12-24T18:09:40Z'),
    starts_before_window: true,
  },
);

/** The instant the test clock is frozen at: 19:00 in Brussels (CET), 18:00 UTC. */
export const TEST_NOW_ISO = '2026-12-24T18:00:00Z';
export const testClock = (): Date => new Date(TEST_NOW_ISO);

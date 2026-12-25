import { describe, expect, it } from 'vitest';
import type { SkyObject } from '../model/types';
import { pairwise } from './numeric';
import {
  AstroInputError,
  compareCodePoints,
  computePasses,
  computePositions,
  computeSky,
  computeTrack,
  roundAngle,
  roundCircular,
} from './service';
import type { PassesQuery, PositionsQuery, SkyQuery, TrackQuery } from './service';
import { assertClose, assertSame } from './testUtil';

function fixedObject(id: string, name: string, raDeg: number, decDeg: number): SkyObject {
  return {
    id,
    name,
    aliases: [],
    kind: 'other',
    source: 'builtin',
    ra_deg: raDeg,
    dec_deg: decDeg,
    flux_jy_1400: null,
    description: '',
  };
}

function body(id: string, name: string): SkyObject {
  return {
    id,
    name,
    aliases: [],
    kind: id === 'sun' || id === 'moon' ? id : 'planet',
    source: 'solar_system',
    ra_deg: null,
    dec_deg: null,
    flux_jy_1400: null,
    description: '',
  };
}

const CAS_A = fixedObject('cas-a', 'Cassiopeia A', 350.858_333_333_333_3, 58.811_388_888_888_89);
const TAU_A = fixedObject('tau-a', 'Taurus A', 83.633_083_333_333_33, 22.0145);
const SGR_A = fixedObject('sgr-a', 'Sagittarius A*', 266.416_816_666_666_7, -29.007_825);
const SUN = body('sun', 'Sun');
const MOON = body('moon', 'Moon');
const JUPITER = body('jupiter', 'Jupiter');
const OBJECTS: readonly SkyObject[] = [CAS_A, TAU_A, SGR_A, SUN, MOON, JUPITER];

const SITE = { lat: 51.190_437, lon: 4.581_456, elevationM: 9 };
const NOON = new Date('2026-12-24T12:00:00Z');
const SKY: SkyQuery = { ...SITE, minAlt: 20, pointing: null, time: NOON };
const PASSES: PassesQuery = { ...SITE, minAlt: 20, pointing: null, from: NOON, hours: 24 };
const TRACK: TrackQuery = { ...SITE, from: NOON, hours: 24, stepMin: 10 };
const POSITIONS: PositionsQuery = { ...SITE, time: NOON };

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The message of the `AstroInputError` that `run` must throw. */
function inputErrorOf(run: () => unknown): string {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(AstroInputError);
  if (!(thrown instanceof AstroInputError)) return '';
  expect(thrown.name).toBe('AstroInputError');
  return thrown.message;
}

describe('rounding', () => {
  it('rounds angles to four decimals', () => {
    assertClose(roundAngle(12.345_678), 12.3457);
    assertClose(roundAngle(-0.000_04), 0.0);
    assertClose(roundCircular(359.999_96), 0.0);
    assertClose(roundCircular(359.999_94), 359.9999);
  });

  it('rounds halves away from zero on both sides', () => {
    // 0.5 and 1.5 units of the last digit are exact after scaling: 0.125 · 10⁴ = 1250.
    assertSame(roundAngle(0.000_05), 0.0001);
    assertSame(roundAngle(-0.000_05), -0.0001);
    assertSame(roundAngle(-12.5 / 1e4) * 1e4, -13);
    assertSame(roundAngle(12.5 / 1e4) * 1e4, 13);
  });
});

describe('validation', () => {
  it('accepts the limits of every range', () => {
    const south = computeSky([TAU_A], { lat: -90, lon: -180, elevationM: 0, minAlt: 0, pointing: null, time: NOON });
    expect(south.site).toEqual({ lat: -90, lon: -180 });
    expect(south.min_alt).toBe(0);
    const north = computeSky([TAU_A], { lat: 90, lon: 180, elevationM: 0, minAlt: 89, pointing: null, time: NOON });
    expect(north.site).toEqual({ lat: 90, lon: 180 });
    expect(computePasses([TAU_A], { ...PASSES, hours: 1 }).to).toBe('2026-12-24T13:00:00Z');
    expect(computePasses([TAU_A], { ...PASSES, hours: 168 }).to).toBe('2026-12-31T12:00:00Z');
    expect(computeTrack(TAU_A, { ...TRACK, hours: 1, stepMin: 60 }).points).toHaveLength(2);
    expect(computeTrack(TAU_A, { ...TRACK, hours: 1, stepMin: 1 }).points).toHaveLength(61);
    expect(computeSky([TAU_A], { ...SKY, time: new Date('1800-01-01T00:00:00Z') }).time).toBe('1800-01-01T00:00:00Z');
    expect(computeSky([TAU_A], { ...SKY, time: new Date('2049-12-31T23:59:59Z') }).time).toBe('2049-12-31T23:59:59Z');
  });

  it('rejects a latitude or longitude out of range, naming the parameter and its limits', () => {
    for (const lat of [90.1, -90.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, lat }))).toBe('lat must be a number between -90 and 90');
    }
    for (const lon of [-181, 180.5, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, lon }))).toBe(
        'lon must be a number between -180 and 180',
      );
    }
    // The latitude is checked first.
    expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, lat: 91, lon: 181 }))).toMatch(/^lat /);
    expect(inputErrorOf(() => computeTrack(TAU_A, { ...TRACK, lon: 181 }))).toMatch(/^lon /);
    expect(inputErrorOf(() => computePositions(OBJECTS, { ...POSITIONS, lat: -91 }))).toMatch(/^lat /);
  });

  it('rejects a minimum altitude out of range', () => {
    for (const minAlt of [-1, 89.5, 90, Number.NaN]) {
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, minAlt }))).toBe(
        'min_alt must be a number between 0 and 89',
      );
      expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, minAlt }))).toBe(
        'min_alt must be a number between 0 and 89',
      );
    }
  });

  it('rejects a pointing out of range, naming the parameter and its limits', () => {
    const pointing = { elevationDeg: 45, direction: 'south', beamWidthDeg: 5 } as const;
    for (const elevationDeg of [-0.1, 90.1, Number.NaN]) {
      const query = { pointing: { ...pointing, elevationDeg } };
      const message = 'elevation must be a number between 0 and 90';
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, ...query }))).toBe(message);
      expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, ...query }))).toBe(message);
    }
    for (const beamWidthDeg of [0, 30.1, Number.NaN]) {
      const query = { pointing: { ...pointing, beamWidthDeg } };
      const message = 'beam_width must be a number between 0.1 and 30';
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, ...query }))).toBe(message);
      expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, ...query }))).toBe(message);
    }
  });

  it('rejects a window out of range', () => {
    for (const hours of [0, 0.5, 169, -3, Number.NaN]) {
      expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, hours }))).toBe(
        'hours must be a number between 1 and 168',
      );
      expect(inputErrorOf(() => computeTrack(TAU_A, { ...TRACK, hours }))).toBe(
        'hours must be a number between 1 and 168',
      );
    }
  });

  it('rejects a step that is not a whole number of minutes from 1 to 60', () => {
    for (const stepMin of [0, 61, 2.5, -1, Number.NaN]) {
      expect(inputErrorOf(() => computeTrack(TAU_A, { ...TRACK, stepMin }))).toBe(
        'step_min must be a whole number between 1 and 60',
      );
    }
  });

  it('rejects instants outside the years 1800–2049 and invalid dates', () => {
    for (const text of ['1700-01-01T00:00:00Z', '1799-12-31T23:59:59Z', '2050-01-01T00:00:00Z']) {
      const instant = new Date(text);
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, time: instant }))).toBe(
        'time must lie between the years 1800 and 2049',
      );
      expect(inputErrorOf(() => computePositions(OBJECTS, { ...POSITIONS, time: instant }))).toBe(
        'time must lie between the years 1800 and 2049',
      );
      expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, from: instant }))).toBe(
        'from must lie between the years 1800 and 2049',
      );
      expect(inputErrorOf(() => computeTrack(TAU_A, { ...TRACK, from: instant }))).toBe(
        'from must lie between the years 1800 and 2049',
      );
    }
    const invalid = new Date('yesterday');
    expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, time: invalid }))).toBe(
      'time must be an RFC 3339 timestamp such as 2026-12-24T18:30:00Z',
    );
    expect(inputErrorOf(() => computePasses(OBJECTS, { ...PASSES, from: invalid }))).toBe(
      'from must be an RFC 3339 timestamp such as 2026-12-24T18:30:00Z',
    );
  });

  it('judges the year in UTC, whatever the local time zone', () => {
    // The tests run in Europe/Brussels, where this instant is already in 2050 ...
    const lastHour = new Date('2049-12-31T23:30:00Z');
    expect(lastHour.getFullYear()).toBe(2050);
    expect(computeSky([TAU_A], { ...SKY, time: lastHour }).time).toBe('2049-12-31T23:30:00Z');
    // ... and this one still in 1800, although it is 1799 in UTC.
    const before = new Date('1799-12-31T23:59:59Z');
    expect(before.getFullYear()).toBe(1800);
    expect(inputErrorOf(() => computeSky([TAU_A], { ...SKY, time: before }))).toMatch(/^time must lie/);
  });

  it('rejects an elevation that is not finite', () => {
    for (const elevationM of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(inputErrorOf(() => computeSky(OBJECTS, { ...SKY, elevationM }))).toBe(
        'elevation_m must be a finite number',
      );
    }
  });

  it('cuts instants down to the whole second, towards the past', () => {
    const sky = computeSky([TAU_A], { ...SKY, time: new Date('2026-12-24T18:30:00.750Z') });
    expect(sky.time).toBe('2026-12-24T18:30:00Z');
    expect(sky).toEqual(computeSky([TAU_A], { ...SKY, time: new Date('2026-12-24T18:30:00Z') }));
    // Before 1970 the milliseconds count is negative; the fraction is still dropped towards the past.
    const passes = computePasses([TAU_A], { ...PASSES, from: new Date('1969-07-20T20:17:40.900Z') });
    expect(passes.from).toBe('1969-07-20T20:17:40Z');
    const track = computeTrack(TAU_A, { ...TRACK, from: new Date('1969-07-20T20:17:40.001Z') });
    expect(track.from).toBe('1969-07-20T20:17:40Z');
    expect(track.points[0]?.time).toBe('1969-07-20T20:17:40Z');
  });
});

describe('objects', () => {
  it('recognises the nine solar-system bodies by source and id', () => {
    const bodies = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].map((id) =>
      body(id, id),
    );
    const positions = computePositions(bodies, POSITIONS);
    expect(positions.map((position) => position.id)).toEqual(bodies.map((object) => object.id));
    // 2026-12-24 12:00 UT, 18 minutes after local noon: the Sun is near the winter solstice
    // point (declination −23.4°), 15.3° up, just west of south.
    const [sun] = positions;
    expect(Math.abs((sun?.dec_deg ?? Number.NaN) + 23.4)).toBeLessThan(0.05);
    expect(Math.abs((sun?.alt_deg ?? Number.NaN) - 15.3)).toBeLessThan(0.05);
    expect(sun?.az_deg).toBeGreaterThan(180);
    expect(sun?.az_deg).toBeLessThan(190);
  });

  it('treats a custom object as a fixed source', () => {
    const custom: SkyObject = { ...TAU_A, id: 'custom-tau', source: 'custom' };
    const [builtin, own] = computePositions([TAU_A, custom], POSITIONS);
    expect(own).toEqual({ ...builtin, id: 'custom-tau' });
  });

  it('does not take an object for a body because of its id alone', () => {
    const lookalike: SkyObject = { ...TAU_A, id: 'moon' };
    const [fixed, namesake] = computePositions([TAU_A, lookalike], POSITIONS);
    expect(namesake).toEqual({ ...fixed, id: 'moon' });
  });

  it('rejects a solar-system object it does not know and a fixed source without coordinates', () => {
    const pluto = body('pluto', 'Pluto');
    expect(inputErrorOf(() => computeSky([pluto], SKY))).toBe("'pluto' is not a known solar-system body");
    const nowhere: SkyObject = { ...TAU_A, id: 'nowhere', dec_deg: null };
    expect(inputErrorOf(() => computePositions([nowhere], POSITIONS))).toBe("object 'nowhere' has no coordinates");
    expect(inputErrorOf(() => computeTrack({ ...TAU_A, ra_deg: null }, TRACK))).toBe(
      "object 'tau-a' has no coordinates",
    );
  });
});

describe('computeSky', () => {
  const sky = computeSky(OBJECTS, SKY);

  it('repeats the query', () => {
    expect(sky.time).toBe('2026-12-24T12:00:00Z');
    expect(sky.site).toEqual({ lat: 51.190_437, lon: 4.581_456 });
    expect(sky.min_alt).toBe(20);
    // Local mean sidereal time, hours.
    expect(sky.lst_hours).toBe(18.507_42);
  });

  it('lists every object, highest first, with the object itself', () => {
    expect(sky.positions).toHaveLength(OBJECTS.length);
    for (const [higher, lower] of pairwise(sky.positions)) {
      expect(higher.alt_deg).toBeGreaterThanOrEqual(lower.alt_deg);
    }
    for (const position of sky.positions) {
      expect(OBJECTS).toContain(position.object);
      expect(position.is_up).toBe(position.alt_deg >= 20);
      expect(position.next_transit).toMatch(TIMESTAMP);
      expect(position.ra_deg).toBeGreaterThanOrEqual(0);
      expect(position.ra_deg).toBeLessThan(360);
      expect(position.az_deg).toBeGreaterThanOrEqual(0);
      expect(position.az_deg).toBeLessThan(360);
      expect(Math.abs(position.hour_angle_deg)).toBeLessThanOrEqual(180);
    }
  });

  it('gives rise and set only to objects that cross the minimum altitude', () => {
    const of = (id: string) => sky.positions.find((position) => position.object.id === id);
    // Cas A stays above 20° at Broechem, Sgr A* and the midwinter Sun stay below it.
    expect(of('cas-a')).toMatchObject({ visibility: 'always', next_rise: null, next_set: null, is_up: true });
    expect(of('sgr-a')).toMatchObject({ visibility: 'never', next_rise: null, next_set: null, is_up: false });
    expect(of('sun')).toMatchObject({ visibility: 'never', next_rise: null, next_set: null, is_up: false });
    for (const id of ['tau-a', 'moon', 'jupiter']) {
      const position = of(id);
      expect(position?.visibility).toBe('rises_and_sets');
      expect(position?.next_rise).toMatch(TIMESTAMP);
      expect(position?.next_set).toMatch(TIMESTAMP);
    }
    // The Moon climbs through 20° that evening and sinks below it the next morning.
    expect(of('moon')).toMatchObject({ next_rise: '2026-12-24T18:33:41Z', next_set: '2026-12-25T06:44:09Z' });
  });

  it('answers for an empty catalogue', () => {
    expect(computeSky([], SKY)).toEqual({
      time: '2026-12-24T12:00:00Z',
      site: { lat: 51.190_437, lon: 4.581_456 },
      min_alt: 20,
      lst_hours: 18.507_42,
      pointing: null,
      positions: [],
    });
  });

  it('keeps the sidereal time within 0..24 and counts it from the east longitude', () => {
    const greenwich = computeSky([], { ...SKY, lon: 0 }).lst_hours;
    const east = computeSky([], { ...SKY, lon: 15 }).lst_hours;
    expect(Math.abs(((east - greenwich + 24) % 24) - 1)).toBeLessThan(2e-5);
    for (const lon of [-180, -90, 0, 90, 180]) {
      const hours = computeSky([], { ...SKY, lon }).lst_hours;
      expect(hours).toBeGreaterThanOrEqual(0);
      expect(hours).toBeLessThan(24);
    }
  });
});

describe('computePasses', () => {
  it('lists the passes by start, then by object name', () => {
    const answer = computePasses(OBJECTS, PASSES);
    expect(answer.from).toBe('2026-12-24T12:00:00Z');
    expect(answer.to).toBe('2026-12-25T12:00:00Z');
    expect(answer.site).toEqual({ lat: 51.190_437, lon: 4.581_456 });
    expect(answer.min_alt).toBe(20);
    expect(answer.passes.length).toBeGreaterThan(3);
    for (const [earlier, later] of pairwise(answer.passes)) {
      expect(Date.parse(earlier.start)).toBeLessThanOrEqual(Date.parse(later.start));
    }
    for (const pass of answer.passes) {
      expect(pass.start).toMatch(TIMESTAMP);
      expect(pass.end).toMatch(TIMESTAMP);
      expect(Date.parse(pass.end)).toBeGreaterThan(Date.parse(pass.start));
      expect(pass.max_alt_deg).toBeGreaterThanOrEqual(20);
      expect(pass.transits.length).toBeLessThanOrEqual(1);
      for (const transit of pass.transits) {
        expect([0, 180]).toContain(transit.az_deg);
        expect(Date.parse(transit.time)).toBeGreaterThanOrEqual(Date.parse(pass.start));
        expect(Date.parse(transit.time)).toBeLessThanOrEqual(Date.parse(pass.end));
      }
    }
    expect(answer.passes.flatMap((pass) => pass.transits).length).toBeGreaterThan(3);
    // Sgr A* and the midwinter Sun never reach 20° at Broechem.
    const ids = new Set(answer.passes.map((pass) => pass.object.id));
    expect(ids).toEqual(new Set(['cas-a', 'tau-a', 'moon', 'jupiter']));
  });

  it('orders passes that start together by the code points of the object name', () => {
    // Three circumpolar sources: each is up for the whole window, so all start at `from`.
    const named = (name: string): SkyObject => ({ ...CAS_A, id: name, name });
    const answer = computePasses([named('b'), named('\u{1F52D}'), named('\uFB01'), named('B'), named('a')], PASSES);
    expect(answer.passes.map((pass) => pass.object.name)).toEqual(['B', 'a', 'b', '\uFB01', '\u{1F52D}']);
    for (const pass of answer.passes) {
      expect(pass).toMatchObject({
        start: answer.from,
        end: answer.to,
        starts_before_window: true,
        ends_after_window: true,
      });
      // One upper culmination per sidereal day, north of the zenith.
      expect(pass.transits).toHaveLength(1);
      expect(pass.transits[0]?.az_deg).toBe(0);
    }
  });

  it('accepts a window with a fraction of an hour', () => {
    expect(computePasses([CAS_A], { ...PASSES, hours: 1.5 }).to).toBe('2026-12-24T13:30:00Z');
  });

  it('answers for an empty catalogue', () => {
    expect(computePasses([], PASSES)).toMatchObject({ passes: [], pointing: null, beam_culminations: [] });
  });
});

describe('the beam in the results', () => {
  /** Declination 58.9° culminates 82.3° up in the north at this site. */
  const pointing = { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 } as const;

  it('is left out when no pointing is given', () => {
    expect(computeSky(OBJECTS, SKY).positions.map(({ beam }) => beam)).toEqual(OBJECTS.map(() => null));
    expect(computePasses(OBJECTS, PASSES)).toMatchObject({ pointing: null, beam_culminations: [] });
  });

  it('is given for the pointing that is repeated', () => {
    const sky = computeSky([CAS_A], { ...SKY, pointing });
    expect(sky.pointing).toEqual(pointing);
    const beam = sky.positions[0]?.beam;
    expect(beam?.next_transit.kind).toBe('crossing');
    expect(beam?.culmination).toMatchObject({
      culmination: 'upper',
      offset_direction: 'higher',
      below_min_alt: false,
      transit: { time: sky.positions[0]?.next_transit },
    });
    const window = computePasses([CAS_A], { ...PASSES, pointing });
    expect(window.pointing).toEqual(pointing);
    const { object, starts_before_window, ends_after_window, reaches_min_alt, ...culmination } =
      window.beam_culminations[0] ?? {};
    expect(object).toEqual(CAS_A);
    expect([starts_before_window, ends_after_window, reaches_min_alt]).toEqual([false, false, true]);
    // The sky and the passes tell the same.
    expect(culmination).toEqual(beam?.culmination);
  });

  it('marks a crossing whose culmination is below the minimum altitude', () => {
    const query = { pointing, minAlt: 85 };
    expect(computeSky([CAS_A], { ...SKY, ...query }).positions[0]?.beam?.culmination.below_min_alt).toBe(true);
    const window = computePasses([CAS_A], { ...PASSES, ...query });
    expect(window.passes).toEqual([]);
    expect(window.beam_culminations.map(({ below_min_alt }) => below_min_alt)).toEqual([true]);
  });

  /** Checks what each beam row says against the passes of the same answer, and gives what they said. */
  function checkAgainstPasses(query: PassesQuery): Set<boolean> {
    const { passes, beam_culminations: list, from, to } = computePasses(OBJECTS, query);
    const passing = new Set(passes.map((pass) => pass.object.id));
    expect(list.length).toBeGreaterThan(0);
    for (const { object, reaches_min_alt, below_min_alt, transit } of list) {
      expect(reaches_min_alt, `${object.id} above ${query.minAlt}°`).toBe(passing.has(object.id));
      // One that culminates high enough inside the window is itself proof.
      if (!below_min_alt && transit.time > from && transit.time < to) expect(reaches_min_alt).toBe(true);
    }
    return new Set(list.map(({ reaches_min_alt }) => reaches_min_alt));
  }

  it('says of each culmination whether the object reaches the minimum altitude, as the passes do', () => {
    // Wide enough to have the low Sun and Sgr A* in the beam, whatever the minimum altitude.
    const pointing = { elevationDeg: 14, direction: 'south', beamWidthDeg: 30 } as const;
    const seen = [0, 10, 20, 60].flatMap((minAlt) =>
      [1, 6, 12, 24, 168].flatMap((hours) => [...checkAgainstPasses({ ...PASSES, pointing, minAlt, hours })]),
    );
    expect(new Set(seen)).toEqual(new Set([true, false]));
  });

  it('counts a moving body as reaching it when it does so late in the window', () => {
    // On 7 January 2027 the Moon is so far south that it stays below 20° for two days more, and
    // culminates higher than that later in the week.
    const pointing = { elevationDeg: 40, direction: 'south', beamWidthDeg: 30 } as const;
    const query = { ...PASSES, pointing, from: new Date('2027-01-07T12:00:00Z') };
    const [now] = computeSky([MOON], { ...SKY, time: query.from }).positions;
    expect(now?.visibility).toBe('never');
    const week = computePasses([MOON], { ...query, hours: 168 });
    expect(week.passes.length).toBeGreaterThan(1);
    expect(week.beam_culminations.length).toBeGreaterThan(1);
    expect(new Set(week.beam_culminations.map((row) => row.reaches_min_alt))).toEqual(new Set([true]));
  });

  it('is about the window alone for a source that reaches the minimum altitude at another time of the day', () => {
    // Taurus A culminates at 61° and is still in this wide beam an hour later, when it is below 60°.
    const pointing = { elevationDeg: 60, direction: 'south', beamWidthDeg: 30 } as const;
    const [transit] = computePasses([TAU_A], { ...PASSES, minAlt: 0 }).passes.flatMap((pass) => pass.transits);
    const from = new Date(Date.parse(transit?.time ?? '') + 3_600_000);
    const query = { ...PASSES, pointing, from, minAlt: 60 };
    const hour = computePasses([TAU_A], { ...query, hours: 1 });
    expect(hour.passes).toEqual([]);
    expect(
      hour.beam_culminations.map(({ below_min_alt, reaches_min_alt }) => [below_min_alt, reaches_min_alt]),
    ).toEqual([[false, false]]);
    const day = computePasses([TAU_A], { ...query, hours: 24 });
    expect(new Set(day.beam_culminations.map((row) => row.reaches_min_alt))).toEqual(new Set([true]));
  });
});

describe('compareCodePoints', () => {
  it('orders like a comparison of UTF-8 bytes', () => {
    expect(compareCodePoints('a', 'b')).toBeLessThan(0);
    expect(compareCodePoints('b', 'a')).toBeGreaterThan(0);
    expect(compareCodePoints('abc', 'abc')).toBe(0);
    expect(compareCodePoints('', '')).toBe(0);
    // A prefix comes first.
    expect(compareCodePoints('ab', 'abc')).toBeLessThan(0);
    expect(compareCodePoints('abc', 'ab')).toBeGreaterThan(0);
    expect(compareCodePoints('', 'a')).toBeLessThan(0);
    // Upper case before lower case, ASCII before everything else.
    expect(compareCodePoints('Z', 'a')).toBeLessThan(0);
    expect(compareCodePoints('z', 'É')).toBeLessThan(0);
  });

  it('puts characters beyond the Basic Multilingual Plane last, unlike UTF-16 order', () => {
    const telescope = '\u{1F52D}';
    const ligature = '\uFB01';
    // UTF-16 code units, the order of the default sort: the surrogate D83D comes before FB01.
    expect([ligature, telescope].sort()).toEqual([telescope, ligature]);
    // Code points (and UTF-8 bytes): U+1F52D sorts after U+FB01.
    expect(compareCodePoints(telescope, ligature)).toBeGreaterThan(0);
    expect(compareCodePoints(ligature, telescope)).toBeLessThan(0);
    expect(compareCodePoints(`x${telescope}`, `x${telescope}`)).toBe(0);
  });
});

describe('computeTrack', () => {
  it('samples the window at the given step, both ends included', () => {
    const track = computeTrack(MOON, TRACK);
    expect(track.object).toBe(MOON);
    expect(track.from).toBe('2026-12-24T12:00:00Z');
    expect(track.to).toBe('2026-12-25T12:00:00Z');
    expect(track.step_min).toBe(10);
    expect(track.points).toHaveLength(145);
    expect(track.points.map((point) => point.time).slice(0, 3)).toEqual([
      '2026-12-24T12:00:00Z',
      '2026-12-24T12:10:00Z',
      '2026-12-24T12:20:00Z',
    ]);
    expect(track.points.at(-1)?.time).toBe('2026-12-25T12:00:00Z');
    for (const [earlier, later] of pairwise(track.points)) {
      expect(Date.parse(later.time) - Date.parse(earlier.time)).toBe(600_000);
    }
    for (const point of track.points) {
      expect(Math.abs(point.alt_deg)).toBeLessThanOrEqual(90);
      expect(point.az_deg).toBeGreaterThanOrEqual(0);
      expect(point.az_deg).toBeLessThan(360);
    }
  });

  it('ends on the last step inside a window that is not a multiple of the step', () => {
    // 90 minutes in steps of 60: points at 0 and 60 minutes.
    const track = computeTrack(TAU_A, { ...TRACK, hours: 1.5, stepMin: 60 });
    expect(track.to).toBe('2026-12-24T13:30:00Z');
    expect(track.points.map((point) => point.time)).toEqual(['2026-12-24T12:00:00Z', '2026-12-24T13:00:00Z']);
  });

  it('includes the end of the longest window at the finest step', () => {
    const track = computeTrack(TAU_A, { ...TRACK, hours: 168, stepMin: 1 });
    expect(track.points).toHaveLength(168 * 60 + 1);
    expect(track.points.at(-1)?.time).toBe(track.to);
  });

  it('starts where the sky of the same instant has the object', () => {
    for (const object of [TAU_A, MOON]) {
      const [position] = computeSky([object], SKY).positions;
      const [first] = computeTrack(object, TRACK).points;
      expect(first).toEqual({ time: '2026-12-24T12:00:00Z', alt_deg: position?.alt_deg, az_deg: position?.az_deg });
    }
  });
});

describe('computePositions', () => {
  it('gives the positional fields of computeSky, in the order of the objects', () => {
    const positions = computePositions(OBJECTS, POSITIONS);
    expect(positions.map((position) => position.id)).toEqual(OBJECTS.map((object) => object.id));
    const sky = computeSky(OBJECTS, SKY);
    for (const position of positions) {
      const row = sky.positions.find((candidate) => candidate.object.id === position.id);
      expect(position).toEqual({
        id: position.id,
        ra_deg: row?.ra_deg,
        dec_deg: row?.dec_deg,
        alt_deg: row?.alt_deg,
        az_deg: row?.az_deg,
        hour_angle_deg: row?.hour_angle_deg,
      });
    }
  });

  it('uses the instant to the millisecond', () => {
    const at = (text: string) => computePositions([TAU_A], { ...POSITIONS, time: new Date(text) })[0];
    const start = at('2026-12-24T12:00:00.000Z');
    const half = at('2026-12-24T12:00:00.500Z');
    const next = at('2026-12-24T12:00:01.000Z');
    // The sky turns 15″ = 0.0042° per second: half a second is visible in the fourth decimal.
    const hourAngle = (position: typeof start): number => position?.hour_angle_deg ?? Number.NaN;
    expect(Math.abs(hourAngle(half) - hourAngle(start) - 0.0021)).toBeLessThanOrEqual(0.000_11);
    expect(Math.abs(hourAngle(next) - hourAngle(start) - 0.0042)).toBeLessThanOrEqual(0.000_11);
  });

  it('answers for an empty catalogue', () => {
    expect(computePositions([], POSITIONS)).toEqual([]);
  });
});

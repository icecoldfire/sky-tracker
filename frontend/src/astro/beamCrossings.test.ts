import { describe, expect, it } from 'vitest';
import {
  beamAround,
  beamCulminations,
  beamTrack,
  isOutOfReach,
  MAX_DECLINATION_SHIFT_DEG,
  scannedTrack,
  searchCrossing,
} from './beamCrossings';
import type { BeamCrossing, BeamTrack } from './beamCrossings';
import { BODIES } from './body';
import { horizontal, meanOfDate } from './coords';
import { events, NoCulminationFoundError } from './events';
import { pairwise } from './numeric';
import { pointedDeclination, sideFromAzimuth } from './pointing';
import type { MeridianSide, Pointing } from './pointing';
import { bodyTarget, createSampler, fixedTarget, rememberingSampler, sampleTarget } from './target';
import type { Observer, SampleAt, Target } from './target';
import { julianDay, SIDEREAL_DEG_PER_HOUR } from './testUtil';
import { SIDEREAL_DAY_DAYS, SIDEREAL_DEG_PER_DAY } from './time';

const SITE: Observer = { latDeg: 51.190437, lonDeg: 4.581456, elevationM: 9 };
const SOUTHERN: Observer = { latDeg: -40, lonDeg: 148.3, elevationM: 0 };
const SECOND = 1 / 86_400;
const MINUTE = 1 / 1440;
const HOUR = 1 / 24;
/** Resolution of the search for the entry and exit of a moving body. */
const SEARCHED_WITHIN = 0.5 * SECOND;
/** The sky turns this far in that time, at most. */
const TURNED_WITHIN_DEG = SEARCHED_WITHIN * SIDEREAL_DEG_PER_DAY;

/** 2026-12-24 18:00 UT. */
const START = julianDay(2026, 12, 24.75);

const pointing = (elevationDeg: number, direction: MeridianSide = 'south', beamWidthDeg = 5): Pointing => ({
  elevationDeg,
  direction,
  beamWidthDeg,
});
const fixed = (decDeg: number, raDeg = 100): Target => fixedTarget(meanOfDate({ raDeg, decDeg }));

function asCrossing(crossing: BeamCrossing): { entry: number; exit: number } {
  if (crossing.kind !== 'crossing') throw new Error(`expected a crossing, got ${crossing.kind}`);
  return crossing;
}

/** Hours in the beam of a fixed source around the culmination the dishes face. */
function hoursInBeam(decDeg: number, dishes: Pointing, observer: Observer = SITE): number {
  const { entry, exit } = asCrossing(kindOf(decDeg, dishes, observer));
  return (exit - entry) / HOUR;
}

function kindOf(decDeg: number, dishes: Pointing, observer: Observer = SITE): BeamCrossing {
  return beamAround(beamTrack(fixed(decDeg), observer, dishes), START).culmination.crossing;
}

/** Angle between two directions (altitude, azimuth) from the length of the chord between them. */
function chordAngleDeg(a: { altDeg: number; azDeg: number }, b: { altDeg: number; azDeg: number }): number {
  const rad = Math.PI / 180;
  const vector = ({ altDeg, azDeg }: { altDeg: number; azDeg: number }): readonly [number, number, number] => [
    Math.cos(altDeg * rad) * Math.cos(azDeg * rad),
    Math.cos(altDeg * rad) * Math.sin(azDeg * rad),
    Math.sin(altDeg * rad),
  ];
  const [ax, ay, az] = vector(a);
  const [bx, by, bz] = vector(b);
  return (2 * Math.asin(Math.hypot(ax - bx, ay - by, az - bz) / 2)) / rad;
}

/** Distance of a target from the axis of the beam at `jd`, from its directly computed position. */
function separationAt(target: Target, observer: Observer, dishes: Pointing, jd: number): number {
  const axis = { altDeg: dishes.elevationDeg, azDeg: dishes.direction === 'north' ? 0 : 180 };
  return chordAngleDeg(sampleTarget(target, jd, observer), axis);
}

describe('the crossing of a fixed source', () => {
  it('takes 5 / 15.041067 h (19 min 57 s) through the centre of a 5° beam at declination 0', () => {
    expect(hoursInBeam(0, pointing(90), { ...SITE, latDeg: 0 })).toBeCloseTo(5 / SIDEREAL_DEG_PER_HOUR, 6);
  });

  it('is symmetric about the culmination and shorter off the centre', () => {
    const track = beamTrack(fixed(21.19), SITE, pointing(60));
    const { culmination } = beamAround(track, START);
    const { entry, exit } = asCrossing(culmination.crossing);
    expect(culmination.transit.jd - entry).toBeCloseTo(exit - culmination.transit.jd, 9);
    // Half-chord sqrt(2.5² − 1.5²) = 2 of 2.5, at nearly the same declination.
    const ratio = hoursInBeam(22.69, pointing(60)) / hoursInBeam(21.19, pointing(60));
    expect(ratio).toBeGreaterThan(0.79);
    expect(ratio).toBeLessThan(0.83);
  });

  it('misses just outside the edge, on either side, and the other side of the zenith', () => {
    expect(kindOf(23.6, pointing(60)).kind).toBe('crossing');
    expect(kindOf(23.8, pointing(60)).kind).toBe('miss');
    expect(kindOf(18.6, pointing(60)).kind).toBe('miss');
    expect(kindOf(21.19, pointing(60, 'north')).kind).toBe('miss');
  });

  it('catches sources on both sides of the zenith when the dishes point straight up', () => {
    for (const direction of ['south', 'north'] as const) {
      expect(kindOf(SITE.latDeg + 1.5, pointing(90, direction)).kind).toBe('crossing');
      expect(kindOf(SITE.latDeg - 1.5, pointing(90, direction)).kind).toBe('crossing');
      expect(kindOf(SITE.latDeg - 3, pointing(90, direction)).kind).toBe('miss');
    }
  });

  it('takes longer close to the pole than the straight line through the beam suggests', () => {
    // Polar distance 10°, a 5° beam: sin(H/2) = sin(2.5°/2) / sin(10°) for the hour angle at the edge.
    const sine = Math.sin((1.25 * Math.PI) / 180) / Math.sin((10 * Math.PI) / 180);
    const hours = (4 * Math.asin(sine) * (180 / Math.PI)) / SIDEREAL_DEG_PER_HOUR;
    expect(hoursInBeam(80, pointing(SITE.latDeg + 10, 'north'))).toBeCloseTo(hours, 6);
  });

  it('lasts as long below the pole as the same distance above it', () => {
    const above = hoursInBeam(82, pointing(SITE.latDeg + 7, 'north'));
    expect(hoursInBeam(82, pointing(SITE.latDeg - 7, 'north'))).toBeCloseTo(above, 6);
  });

  it('works around the southern pole for a southern observer', () => {
    const mirrored = hoursInBeam(81, pointing(30, 'north'), { ...SITE, latDeg: 40 });
    expect(hoursInBeam(-81, pointing(30, 'south'), SOUTHERN)).toBeCloseTo(mirrored, 6);
  });

  it('never ends for a source whose far side of the pole is still in the beam', () => {
    const belowPole = pointing(SITE.latDeg - 1, 'north');
    expect(kindOf(90, pointing(SITE.latDeg, 'north')).kind).toBe('stays');
    // The dishes point 1° below the pole. At 1° from it a source gets no further than 2° from the
    // centre; at 2° from it, it is 3° away above the pole.
    expect(kindOf(89, belowPole).kind).toBe('stays');
    expect(kindOf(88, belowPole).kind).toBe('crossing');
  });

  it('is one only when the source is above the horizon at some moment of it', () => {
    const level = pointing(0, 'south');
    // Declination of the southern horizon: lat − 90.
    expect(kindOf(SITE.latDeg - 90 + 1, level).kind).toBe('crossing');
    expect(kindOf(SITE.latDeg - 90 - 1, level).kind).toBe('miss');
    // Under the pole a source is lowest at its culmination, and can be up at the ends of the crossing.
    const northern = pointing(0, 'north', 30);
    const grazing = fixed(90 - SITE.latDeg - 0.1);
    const { culmination } = beamAround(beamTrack(grazing, SITE, northern), START);
    expect(culmination.culmination).toBe('lower');
    expect(culmination.transit.altDeg).toBeLessThan(0);
    const { entry } = asCrossing(culmination.crossing);
    expect(sampleTarget(grazing, entry, SITE).altDeg).toBeGreaterThan(0);
    expect(kindOf(20, northern).kind).toBe('miss');
  });
});

describe('the crossing of a moving body', () => {
  /** Dishes aimed near a coming culmination, off its centre by 1° in altitude. */
  function aimedAt(target: Target, observer: Observer, which: 'upper' | 'lower'): Pointing {
    const { nextTransit, nextLowerTransit } = events(target, observer, 0, START);
    const { altDeg, azDeg } = which === 'upper' ? nextTransit : nextLowerTransit;
    return pointing(altDeg - 1, sideFromAzimuth(azDeg));
  }
  // North of the polar circle these are up around their lower culmination on some days.
  const ARCTIC: Observer = { latDeg: 78, lonDeg: 15, elevationM: 0 };
  const ANTARCTIC: Observer = { latDeg: -78, lonDeg: 15, elevationM: 0 };

  it.each([
    { name: 'moon', which: 'upper', observer: SITE },
    { name: 'sun', which: 'upper', observer: SITE },
    { name: 'jupiter', which: 'upper', observer: SITE },
    { name: 'moon', which: 'upper', observer: SOUTHERN },
    { name: 'moon', which: 'lower', observer: ARCTIC },
    { name: 'jupiter', which: 'lower', observer: ARCTIC },
    { name: 'sun', which: 'lower', observer: ANTARCTIC },
  ] as const)(
    'begins and ends where its computed position is at the edge: $name, $which, latitude $observer.latDeg',
    ({ name, which, observer }) => {
      const target = bodyTarget(name);
      const dishes = aimedAt(target, observer, which);
      const { culmination } = beamAround(beamTrack(target, observer, dishes), START);
      expect(culmination.culmination).toBe(which);
      const { entry, exit } = asCrossing(culmination.crossing);
      const separation = (jd: number): number => separationAt(target, observer, dishes, jd);
      const radius = dishes.beamWidthDeg / 2;
      for (const edge of [entry, exit]) expect(Math.abs(separation(edge) - radius)).toBeLessThan(TURNED_WITHIN_DEG);
      expect(separation(entry - 2 * SECOND)).toBeGreaterThan(radius);
      expect(separation(entry + 2 * SECOND)).toBeLessThan(radius);
      expect(separation(exit - 2 * SECOND)).toBeLessThan(radius);
      expect(separation(exit + 2 * SECOND)).toBeGreaterThan(radius);
      for (let jd = entry + MINUTE; jd < exit; jd += MINUTE) expect(separation(jd)).toBeLessThan(radius);
    },
  );

  it('takes the Moon longer than the stars at its declination', () => {
    const moon = bodyTarget('moon');
    const dishes = aimedAt(moon, SITE, 'upper');
    const { transit, crossing } = beamAround(beamTrack(moon, SITE, dishes), START).culmination;
    const { entry, exit } = asCrossing(crossing);
    const { decDeg } = sampleTarget(moon, transit.jd, SITE);
    const ratio = (exit - entry) / HOUR / hoursInBeam(decDeg, dishes);
    expect(ratio).toBeGreaterThan(1.01);
    expect(ratio).toBeLessThan(1.06);
  });

  it('is none for a body that culminates outside the beam', () => {
    const moon = bodyTarget('moon');
    const { elevationDeg, direction } = aimedAt(moon, SITE, 'upper');
    const { culmination } = beamAround(beamTrack(moon, SITE, pointing(elevationDeg - 20, direction)), START);
    expect(culmination.crossing.kind).toBe('miss');
  });

  /** The sky position of something at a given declination that turns `rate` times as fast as the stars. */
  const turning =
    (decDeg: number, rate: number, observer: Observer): SampleAt =>
    (jd) => {
      const turned = ((jd - START) * SIDEREAL_DEG_PER_DAY * rate + 200) % 360;
      const hourAngleDeg = turned > 180 ? turned - 360 : turned;
      return { raDeg: 0, decDeg, hourAngleDeg, ...horizontal(hourAngleDeg, decDeg, observer.latDeg) };
    };

  it('never ends for one that circles the pole inside the beam', () => {
    const track = scannedTrack(turning(89, 0.97, SITE), SITE, pointing(SITE.latDeg, 'north'));
    expect(beamAround(track, START).culmination.crossing).toEqual({ kind: 'stays' });
    expect(beamAround(track, START).nextTransit).toEqual({ kind: 'stays' });
    expect(beamCulminations(track, 0, START, START + 7)).toHaveLength(1);
  });

  it('never begins for one that stays outside, and for one below the horizon all the time', () => {
    const outside = scannedTrack(turning(85, 0.97, SITE), SITE, pointing(SITE.latDeg, 'north'));
    expect(beamAround(outside, START).culmination.crossing).toEqual({ kind: 'miss' });
    const sunk = scannedTrack(turning(-89, 0.97, SITE), SITE, pointing(0, 'south', 30));
    expect(beamCulminations(sunk, 0, START, START + 2)).toEqual([]);
  });

  it('is the same, searched for, as the closed form of a fixed source', () => {
    for (const [dec, dishes] of [
      [21, pointing(60)],
      [82, pointing(SITE.latDeg - 7, 'north')],
      [23, pointing(60, 'south', 5)],
    ] as const) {
      const target = fixed(dec);
      const sampler: SampleAt = (jd) => sampleTarget(target, jd, SITE);
      const closed = beamCulminations(beamTrack(target, SITE, dishes), 0, START, START + 2);
      const searched = beamCulminations(scannedTrack(sampler, SITE, dishes), 0, START, START + 2);
      expect(searched.map(({ culmination }) => culmination)).toEqual(closed.map(({ culmination }) => culmination));
      const edges = (list: typeof closed): number[] =>
        list.flatMap(({ crossing }) => (crossing.kind === 'crossing' ? [crossing.entry, crossing.exit] : []));
      expect(edges(closed).length).toBeGreaterThan(0);
      expect(edges(searched)).toHaveLength(edges(closed).length);
      edges(searched).forEach((jd, index) => {
        expect(Math.abs(jd - (edges(closed)[index] ?? Number.NaN))).toBeLessThan(2 * SEARCHED_WITHIN);
      });
    }
  });

  describe('of a body out of reach of the beam', () => {
    /** The perigee of 4 January 1912, where the Moon moves fastest, and other times. */
    const EPOCHS = [julianDay(1912, 1, 4), julianDay(1850, 7, 1), START, julianDay(2049, 12, 1)];
    const OBSERVERS = [SITE, SOUTHERN, ARCTIC, { latDeg: 0, lonDeg: -78, elevationM: 2800 }];

    it('cannot come about: no declination changes by more than the reach in an hour', () => {
      let largest = 0;
      for (const epoch of EPOCHS) {
        for (const observer of OBSERVERS) {
          for (const body of BODIES) {
            const sample = createSampler(bodyTarget(body), observer);
            for (let jd = epoch; jd < epoch + 28; jd += 5 * HOUR) {
              largest = Math.max(largest, Math.abs(sample(jd + HOUR).decDeg - sample(jd).decDeg));
            }
          }
        }
      }
      expect(largest).toBeGreaterThan(0.25);
      expect(largest).toBeLessThan(MAX_DECLINATION_SHIFT_DEG);
    });

    it('is not found by the full search either', () => {
      const outcomes = { outOfReach: 0, missed: 0, found: 0 };
      for (const epoch of EPOCHS) {
        for (const observer of OBSERVERS) {
          for (const body of BODIES) {
            const target = bodyTarget(body);
            const sample = rememberingSampler(createSampler(target, observer));
            const { nextTransit, nextLowerTransit } = events(target, observer, 0, epoch, sample);
            for (const transit of [nextTransit, nextLowerTransit]) {
              const side = sideFromAzimuth(transit.azDeg);
              // From well inside a beam to well outside it, closest together where the bound lies.
              for (const offset of [-12, -4, -3.45, -3.4, -3, -2.6, -2, 0, 2, 2.6, 3, 3.4, 3.45, 4, 12]) {
                const elevation = transit.altDeg + offset;
                if (elevation < 0 || elevation > 90) continue;
                const dishes = pointing(elevation, side);
                const crossing = searchCrossing(sample, dishes, transit);
                if (isOutOfReach(sample(transit.jd).decDeg, observer, dishes)) {
                  expect(crossing, `${body} at ${transit.jd}, ${offset}° off`).toEqual({ kind: 'miss' });
                  outcomes.outOfReach += 1;
                } else {
                  outcomes[crossing.kind === 'miss' ? 'missed' : 'found'] += 1;
                }
              }
            }
          }
        }
      }
      // All three happen, so the comparison covers both sides of the bound.
      expect(outcomes.outOfReach).toBeGreaterThan(500);
      expect(outcomes.missed).toBeGreaterThan(200);
      expect(outcomes.found).toBeGreaterThan(200);
    });

    it('is ruled out from the edge of the reach on', () => {
      const dishes = pointing(60);
      const edge = pointedDeclination(dishes, SITE.latDeg) + dishes.beamWidthDeg / 2 + MAX_DECLINATION_SHIFT_DEG;
      expect(isOutOfReach(edge - 1e-9, SITE, dishes)).toBe(false);
      expect(isOutOfReach(edge + 1e-9, SITE, dishes)).toBe(true);
    });
  });

  it('reports a body without culminations as a defect', () => {
    const stuck: SampleAt = () => ({ raDeg: 0, decDeg: 0, altDeg: 30, azDeg: 150, hourAngleDeg: -20 });
    expect(() => beamAround(scannedTrack(stuck, SITE, pointing(60)), START)).toThrow(NoCulminationFoundError);
  });
});

describe('beamCulminations', () => {
  const track = (decDeg: number, dishes: Pointing): BeamTrack => beamTrack(fixed(decDeg), SITE, dishes);
  const summary = (list: ReturnType<typeof beamCulminations>): string[] =>
    list.map(({ culmination, crossing }) => `${culmination}:${crossing.kind}`);
  const dishes = pointing(60);
  const { transit, crossing } = beamAround(track(21.19, dishes), START).culmination;
  const { entry, exit } = asCrossing(crossing);

  it.each([
    ['has it whole', entry - HOUR, exit + HOUR, 1],
    ['opens after the culmination', transit.jd + MINUTE, exit + HOUR, 1],
    ['closes before the culmination', entry - HOUR, transit.jd - MINUTE, 1],
    ['is shorter than the crossing, before the culmination', entry + MINUTE, transit.jd - MINUTE, 1],
    ['is shorter than the crossing, after the culmination', transit.jd + MINUTE, exit - MINUTE, 1],
    ['opens at the exit', exit, exit + HOUR, 1],
    ['closes at the entry', entry - HOUR, entry, 1],
    ['opens after the exit', exit + SECOND, exit + HOUR, 0],
    ['closes before the entry', entry - HOUR, entry - SECOND, 0],
  ])('lists the crossing by whether a window that %s has part of it', (_window, from, to, count) => {
    const list = beamCulminations(track(21.19, dishes), 0, from, to);
    expect(list).toHaveLength(count);
    for (const entryOfList of list) {
      expect(Math.abs(entryOfList.transit.jd - transit.jd)).toBeLessThan(1e-3 * SECOND);
      const edges = asCrossing(entryOfList.crossing);
      expect(Math.abs(edges.entry - entry)).toBeLessThan(1e-3 * SECOND);
      expect(Math.abs(edges.exit - exit)).toBeLessThan(1e-3 * SECOND);
    }
  });

  describe('with an end of the window exactly on a culmination', () => {
    const targets = [
      // Many right ascensions, since the rounding of the instants differs from one to the next.
      ...Array.from({ length: 60 }, (_, index) => ({ target: fixed(75, 1 + index * 1.5), observer: SITE })),
      { target: bodyTarget('moon'), observer: { latDeg: 78, lonDeg: 15, elevationM: 0 } },
      { target: bodyTarget('jupiter'), observer: { latDeg: 78, lonDeg: 15, elevationM: 0 } },
    ];
    const cases = (['upper', 'lower'] as const).flatMap((which) =>
      targets.map(({ target, observer }) => {
        const { nextTransit, nextLowerTransit } = events(target, observer, 0, START);
        const { jd, altDeg, azDeg } = which === 'upper' ? nextTransit : nextLowerTransit;
        const at = (offset: number): BeamTrack =>
          beamTrack(target, observer, pointing(altDeg + offset, sideFromAzimuth(azDeg), 4));
        return { which, jd, hit: at(-1), miss: at(-9) };
      }),
    );
    const windows = (jd: number): (readonly [number, number])[] => [
      [jd, jd + 0.8],
      [jd, jd + 2],
      [jd - 0.8, jd],
      [jd - 2, jd],
    ];
    const near = (list: ReturnType<typeof beamCulminations>, jd: number): number =>
      list.filter(({ transit }) => Math.abs(transit.jd - jd) < SECOND).length;

    it('lists its crossing once', () => {
      for (const { which, jd, hit } of cases) {
        for (const [from, to] of windows(jd)) {
          const list = beamCulminations(hit, 0, from, to);
          expect(near(list, jd)).toBe(1);
          expect(list.find((entry) => Math.abs(entry.transit.jd - jd) < SECOND)).toMatchObject({
            culmination: which,
            crossing: { kind: 'crossing' },
          });
          for (const [earlier, later] of pairwise(list)) {
            expect(later.transit.jd - earlier.transit.jd).toBeGreaterThan(HOUR);
          }
        }
      }
    });

    it('does not list its miss twice', () => {
      let listed = 0;
      for (const { jd, miss } of cases) {
        for (const [from, to] of windows(jd)) {
          const count = near(beamCulminations(miss, 0, from, to), jd);
          expect(count).toBeLessThanOrEqual(1);
          listed += count;
        }
      }
      expect(listed).toBeGreaterThan(0);
    });

    it('is the culmination it is in the beam from at that instant', () => {
      for (const { which, jd, hit } of cases) {
        const { culmination } = beamAround(hit, jd);
        expect(culmination).toMatchObject({ culmination: which, crossing: { kind: 'crossing' } });
        expect(Math.abs(culmination.transit.jd - jd)).toBeLessThan(SECOND);
      }
    });
  });

  it('keeps crossings below the minimum altitude and drops misses below it', () => {
    expect(summary(beamCulminations(track(21.19, dishes), 70, START, START + 1))).toEqual(['upper:crossing']);
    expect(summary(beamCulminations(track(0, dishes), 20, START, START + 1))).toEqual(['upper:miss']);
    expect(summary(beamCulminations(track(0, dishes), 70, START, START + 1))).toEqual([]);
  });

  it('has the lower culminations only when the dishes point below the pole', () => {
    expect(summary(beamCulminations(track(75, pointing(66, 'north')), 5, START, START + 1))).toEqual([
      'upper:crossing',
    ]);
    const below = beamCulminations(track(75, pointing(36, 'north')), 5, START, START + 1);
    expect(summary(below).sort()).toEqual(['lower:crossing', 'upper:miss']);
  });

  it('gives a source that never leaves the beam one entry, however long the window', () => {
    const polar = track(89.5, pointing(SITE.latDeg, 'north'));
    for (const days of [HOUR, 1, 7]) {
      const list = beamCulminations(polar, 0, START, START + days);
      expect(summary(list)).toEqual(['upper:stays']);
    }
  });

  it('gives every crossing of a week', () => {
    const list = beamCulminations(track(21.19, dishes), 0, START, START + 7);
    expect(list).toHaveLength(7);
    list.slice(1).forEach(({ transit: next }, index) => {
      expect(next.jd - (list[index]?.transit.jd ?? 0)).toBeCloseTo(SIDEREAL_DAY_DAYS, 9);
    });
  });
});

describe('beamAround', () => {
  it.each([
    { name: 'a fixed source', target: fixed(30), observer: SITE, which: 'upper' },
    { name: 'a fixed source below the pole', target: fixed(75), observer: SITE, which: 'lower' },
    { name: 'a fixed source in the south', target: fixed(-20), observer: SOUTHERN, which: 'upper' },
    { name: 'a fixed source below the southern pole', target: fixed(-70), observer: SOUTHERN, which: 'lower' },
    { name: 'the Moon', target: bodyTarget('moon'), observer: SITE, which: 'upper' },
    { name: 'the Moon in the south', target: bodyTarget('moon'), observer: SOUTHERN, which: 'upper' },
    { name: 'the Sun', target: bodyTarget('sun'), observer: SITE, which: 'upper' },
    { name: 'Jupiter', target: bodyTarget('jupiter'), observer: SITE, which: 'upper' },
  ] as const)('keeps the crossing of $name until it leaves, as the window list does', ({ target, observer, which }) => {
    const { nextTransit, nextLowerTransit } = events(target, observer, 0, START);
    const aim = which === 'upper' ? nextTransit : nextLowerTransit;
    const track = beamTrack(target, observer, pointing(aim.altDeg, sideFromAzimuth(aim.azDeg)));
    const coming = asCrossing(beamAround(track, START).culmination.crossing);
    for (const jd of [coming.entry + MINUTE, aim.jd - MINUTE, aim.jd + MINUTE, coming.exit - MINUTE]) {
      const { culmination } = beamAround(track, jd);
      expect(culmination.culmination).toBe(which);
      const current = asCrossing(culmination.crossing);
      expect(Math.abs(current.entry - coming.entry)).toBeLessThan(SECOND);
      expect(Math.abs(current.exit - coming.exit)).toBeLessThan(SECOND);
      const [listed] = beamCulminations(track, 0, jd, jd + 1);
      expect(Math.abs((listed?.transit.jd ?? Number.NaN) - culmination.transit.jd)).toBeLessThan(SECOND);
    }
    const after = beamAround(track, coming.exit + MINUTE).culmination;
    expect(after.transit.jd).toBeGreaterThan(coming.exit);
  });

  it('compares a source that is not up around its lower culmination by its upper one', () => {
    const { culmination } = beamAround(beamTrack(fixed(30), SITE, pointing(10, 'north')), START);
    expect(culmination).toMatchObject({ culmination: 'upper', crossing: { kind: 'miss' } });
  });

  it('says of the next transit whether it is in the beam, whatever is in progress', () => {
    const track = beamTrack(fixed(75), SITE, pointing(36, 'north'));
    const around = beamAround(track, START);
    expect(around.culmination).toMatchObject({ culmination: 'lower', crossing: { kind: 'crossing' } });
    expect(around.nextTransit.kind).toBe('miss');
  });
});

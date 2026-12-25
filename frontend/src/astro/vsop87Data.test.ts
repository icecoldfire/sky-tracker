import { describe, expect, it } from 'vitest';
import type { Series } from './vsop87';
import { EARTH, JUPITER, MARS, MERCURY, NEPTUNE, SATURN, URANUS, VENUS } from './vsop87Data';

function termCount(series: Series): number {
  return [series.longitude, series.latitude, series.radius].flat().reduce((count, terms) => count + terms.length, 0);
}

// Pin of the generated table: the number of terms per planet, variable and power of τ, and a
// checksum over every coefficient. The values belong to the table whose positions agree with the
// official check values (`vsop87.test.ts`) and with JPL Horizons (`target.test.ts`).
//
// What this protects against: an edit by hand of the generated file, a merge that drops,
// repeats or reorders terms, and a generator change that silently alters the cut or the way
// the numbers are written. The other tests would only notice such damage once it exceeds
// their tolerances.
//
// How to update it legitimately: only by regenerating the table from the official IMCCE files
// with `node scripts/generate-vsop87.mjs <directory>` (see the header of `vsop87Data.ts`),
// with `vsop87.chk` present so the full series are verified, and for a stated reason (another
// cut level or range of years). Then replace the counts and checksums by the new ones, check
// that the accuracy tests (`vsop87.test.ts`, `target.test.ts`) still pass at their
// tolerances, and bring the accuracy stated in the headers in line. Never change a value
// here to make a failing test pass.
const PINNED: readonly {
  readonly name: string;
  readonly series: Series;
  /** Number of terms per power of τ, for L, B and R. */
  readonly counts: { readonly longitude: number[]; readonly latitude: number[]; readonly radius: number[] };
  /** {@link checksum} of the series. */
  readonly checksum: string;
}[] = [
  {
    name: 'MERCURY',
    series: MERCURY,
    counts: { longitude: [83, 10, 5], latitude: [35, 8, 3], radius: [51, 7, 3] },
    checksum: 'ded8e8eedff31f76',
  },
  {
    name: 'VENUS',
    series: VENUS,
    counts: { longitude: [84, 12, 3], latitude: [45, 4, 3, 1], radius: [55, 4, 1] },
    checksum: 'dbb72dc2316d9634',
  },
  {
    name: 'EARTH',
    series: EARTH,
    counts: { longitude: [221, 39, 4, 1], latitude: [54, 2], radius: [152, 11, 2, 1] },
    checksum: '8633bdd80ba266a3',
  },
  {
    name: 'MARS',
    series: MARS,
    counts: { longitude: [328, 84, 9, 2], latitude: [112, 20, 3, 1], radius: [221, 50, 4, 2] },
    checksum: '2b53b90c0985e652',
  },
  {
    name: 'JUPITER',
    series: JUPITER,
    counts: { longitude: [159, 51, 12, 2], latitude: [56, 16, 5], radius: [98, 31, 5] },
    checksum: '97c922e18d297fac',
  },
  {
    name: 'SATURN',
    series: SATURN,
    counts: { longitude: [310, 79, 19, 6], latitude: [105, 32, 9, 2], radius: [205, 54, 14, 3] },
    checksum: 'e6d55c1a3d7f477e',
  },
  {
    name: 'URANUS',
    series: URANUS,
    counts: { longitude: [298, 57, 9], latitude: [86, 20, 3], radius: [219, 37, 2] },
    checksum: 'e2d681f28dcd6d95',
  },
  {
    name: 'NEPTUNE',
    series: NEPTUNE,
    counts: { longitude: [63, 9, 1], latitude: [23, 7, 1], radius: [47, 3] },
    checksum: '9d10364a9b25f6ae',
  },
];

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const HASH_BITS = 64;
const HEX_DIGITS = HASH_BITS / 4;

/** 64-bit FNV-1a hash of the UTF-16 code units of `text`, as 16 hexadecimal digits. */
function fnv1a64(text: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < text.length; index += 1) {
    hash = BigInt.asUintN(HASH_BITS, (hash ^ BigInt(text.charCodeAt(index))) * FNV_PRIME);
  }
  return hash.toString(16).padStart(HEX_DIGITS, '0');
}

/**
 * Checksum of a series: the hash of its canonical text. A term is written as its three numbers
 * in their shortest form that reads back exactly (`String`, so every bit of a coefficient
 * counts), joined by `,`; terms are joined by `;`, powers of τ by `|`, and L, B and R by `#`.
 */
function checksum(series: Series): string {
  return fnv1a64(
    [series.longitude, series.latitude, series.radius]
      .map((coordinate) =>
        coordinate.map((terms) => terms.map((term) => term.map(String).join(',')).join(';')).join('|'),
      )
      .join('#'),
  );
}

describe('the embedded VSOP87D series', () => {
  it('hashes with the published FNV-1a test vectors', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325');
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64('foobar')).toBe('85944171f73967e8');
  });

  it('hold the pinned number of terms', () => {
    expect(termCount(MERCURY)).toBe(205);
    expect(termCount(VENUS)).toBe(212);
    expect(termCount(EARTH)).toBe(487);
    expect(termCount(MARS)).toBe(836);
    expect(termCount(JUPITER)).toBe(435);
    expect(termCount(SATURN)).toBe(838);
    expect(termCount(URANUS)).toBe(731);
    expect(termCount(NEPTUNE)).toBe(154);
    expect(PINNED.reduce((count, { series }) => count + termCount(series), 0)).toBe(3898);
  });

  it.each(PINNED.map((pinned) => [pinned.name, pinned] as const))(
    '%s has the pinned counts and checksum',
    (_name, { series, counts, checksum: expected }) => {
      expect({
        longitude: series.longitude.map((terms) => terms.length),
        latitude: series.latitude.map((terms) => terms.length),
        radius: series.radius.map((terms) => terms.length),
      }).toEqual(counts);
      expect(checksum(series)).toBe(expected);
    },
  );

  it('notices a change in the last digit of one coefficient, and a swap of two terms', () => {
    const [first, second, ...rest] = VENUS.longitude[0] ?? [];
    if (first === undefined || second === undefined) throw new Error('Venus has no longitude terms');
    const [amplitude, phase, frequency] = second;
    const nudged: Series = {
      ...VENUS,
      longitude: [[first, [amplitude, phase, frequency * (1 + Number.EPSILON)], ...rest], ...VENUS.longitude.slice(1)],
    };
    const swapped: Series = {
      ...VENUS,
      longitude: [[second, first, ...rest], ...VENUS.longitude.slice(1)],
    };
    const pinned = checksum(VENUS);
    expect(checksum(nudged)).not.toBe(pinned);
    expect(checksum(swapped)).not.toBe(pinned);
  });

  it('write the phase of a constant negative term as π itself', () => {
    // First latitude series of Mercury, third term: 0.01222839532 with phase 3.14159265359.
    expect(MERCURY.latitude[0]?.[2]).toEqual([0.012_228_395_32, Math.PI, 0]);
    const piPhases = [MERCURY, VENUS, EARTH, MARS, JUPITER, SATURN, URANUS, NEPTUNE]
      .flatMap((series) => [series.longitude, series.latitude, series.radius].flat(2))
      .filter(([, phase]) => phase === Math.PI);
    expect(piPhases).toHaveLength(15);
    // None was left as the eleven-decimal approximation printed in the files.
    const approximations = [MERCURY, VENUS, EARTH, MARS, JUPITER, SATURN, URANUS, NEPTUNE]
      .flatMap((series) => [series.longitude, series.latitude, series.radius].flat(2))
      .filter(([, phase]) => phase === 3.141_592_653_59);
    expect(approximations).toHaveLength(0);
  });
});

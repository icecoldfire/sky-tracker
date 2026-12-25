import { describe, expect, it } from 'vitest';
import { midpoint, pairwise, polynomial, roundHalfAwayFromZero, totalCompare } from './numeric';
import { assertSame } from './testUtil';

describe('roundHalfAwayFromZero', () => {
  it('rounds halves away from zero, unlike Math.round', () => {
    expect(Math.round(-2.5)).toBe(-2);
    assertSame(roundHalfAwayFromZero(-2.5), -3);
    assertSame(roundHalfAwayFromZero(2.5), 3);
    assertSame(roundHalfAwayFromZero(-0.5), -1);
    assertSame(roundHalfAwayFromZero(0.5), 1);
    assertSame(roundHalfAwayFromZero(-1.5), -2);
  });

  it('rounds everything else to the nearest integer', () => {
    assertSame(roundHalfAwayFromZero(2.4), 2);
    assertSame(roundHalfAwayFromZero(-2.4), -2);
    assertSame(roundHalfAwayFromZero(-2.6), -3);
    assertSame(roundHalfAwayFromZero(7), 7);
    // The largest double below one half must not be carried up by an intermediate x + 0.5.
    assertSame(roundHalfAwayFromZero(0.499_999_999_999_999_94), 0);
  });

  it('keeps the sign of a value that rounds to zero', () => {
    assertSame(roundHalfAwayFromZero(-0.4), -0);
    assertSame(roundHalfAwayFromZero(0.4), 0);
  });
});

describe('totalCompare', () => {
  it('orders numbers, with −0 before +0', () => {
    expect(totalCompare(1, 2)).toBe(-1);
    expect(totalCompare(2, 1)).toBe(1);
    expect(totalCompare(3.5, 3.5)).toBe(0);
    expect(totalCompare(-0, 0)).toBe(-1);
    expect(totalCompare(0, -0)).toBe(1);
    expect(totalCompare(-0, -0)).toBe(0);
    expect(totalCompare(Number.NEGATIVE_INFINITY, -1e300)).toBe(-1);
  });

  it('sorts descending when the arguments are swapped', () => {
    expect([1, 3, 2].sort((a, b) => totalCompare(b, a))).toEqual([3, 2, 1]);
  });
});

describe('midpoint', () => {
  it('is the mean', () => {
    assertSame(midpoint(1, 2), 1.5);
    assertSame(midpoint(64.69, 66.07), (64.69 + 66.07) / 2);
  });
});

describe('pairwise', () => {
  it('yields every pair of neighbours, in order', () => {
    expect([...pairwise([1, 2, 3, 4])]).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect([...pairwise([1])]).toEqual([]);
    expect([...pairwise<number>([])]).toEqual([]);
  });

  it('pairs undefined items too', () => {
    expect([...pairwise([undefined, 1])]).toEqual([[undefined, 1]]);
  });
});

describe('polynomial', () => {
  it("evaluates by Horner's scheme", () => {
    assertSame(polynomial(0.5, [1, 2, 3]), 2.75);
    assertSame(polynomial(2, []), 0);
    assertSame(polynomial(3, [4]), 4);
  });
});

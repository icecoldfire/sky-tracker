// Small numeric helpers that JavaScript's standard library does not offer.

/**
 * Round to the nearest integer, halves away from zero, so that x and −x round alike.
 * `Math.round` rounds halves towards +∞ instead (`Math.round(-2.5)` is `-2`). A value that
 * rounds to zero keeps its sign.
 */
export function roundHalfAwayFromZero(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}

/**
 * Three-way comparison of two numbers, with −0 ordered before +0. Neither may be NaN, which no
 * computation of this library yields for finite input.
 */
export function totalCompare(a: number, b: number): number {
  if (a < b) return -1;
  if (a > b) return 1;
  if (Object.is(a, b)) return 0;
  // Equal under `<`/`>` but not the same value: the two zeros.
  return Object.is(a, -0) ? -1 : 1;
}

/** The mean of two numbers whose sum does not overflow. */
export function midpoint(a: number, b: number): number {
  return (a + b) / 2;
}

/** Every pair of neighbouring items, in order. */
export function* pairwise<T>(items: Iterable<T>): Generator<readonly [T, T]> {
  let previous: { readonly value: T } | undefined;
  for (const value of items) {
    if (previous !== undefined) yield [previous.value, value];
    previous = { value };
  }
}

/** Evaluate `c[0] + c[1]·t + c[2]·t² + …` (Horner's scheme). */
export function polynomial(t: number, coefficients: readonly number[]): number {
  return coefficients.reduceRight((acc, coefficient) => acc * t + coefficient, 0);
}

// Small pure helpers for the hand-written SVG charts.

type Scale = (value: number) => number;

/** Linear map from [d0, d1] to [r0, r1]; a degenerate domain maps everything to r0. */
export function linearScale(d0: number, d1: number, r0: number, r1: number): Scale {
  const span = d1 - d0;
  if (span === 0) return () => r0;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

interface XY {
  x: number;
  y: number;
}

const COORD_DIGITS = 1;

/** SVG path data for a polyline ("M x y L x y ..."); empty string for no points. */
export function linePath(points: readonly XY[]): string {
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(COORD_DIGITS)} ${p.y.toFixed(COORD_DIGITS)}`)
    .join(' ');
}

/** Closed area between a polyline and the horizontal line y = baseline. */
export function areaPath(points: readonly XY[], baseline: number): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return '';
  const base = baseline.toFixed(COORD_DIGITS);
  return `${linePath(points)} L${last.x.toFixed(COORD_DIGITS)} ${base} L${first.x.toFixed(COORD_DIGITS)} ${base} Z`;
}

/** Index of the largest value (first one on ties); -1 for an empty list. */
export function indexOfMax(values: readonly number[]): number {
  let best = -1;
  let bestValue = -Infinity;
  values.forEach((v, i) => {
    if (v > bestValue) {
      bestValue = v;
      best = i;
    }
  });
  return best;
}

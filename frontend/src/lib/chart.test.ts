import { describe, expect, it } from 'vitest';
import { areaPath, indexOfMax, linePath, linearScale } from './chart';

describe('linearScale', () => {
  it('maps a domain to a range, including inverted ranges', () => {
    const y = linearScale(-30, 90, 200, 20);
    expect(y(-30)).toBe(200);
    expect(y(90)).toBe(20);
    expect(y(30)).toBe(110);
  });

  it('collapses a degenerate domain to the range start', () => {
    expect(linearScale(5, 5, 10, 90)(123)).toBe(10);
  });
});

describe('paths', () => {
  const points = [
    { x: 0, y: 10 },
    { x: 5.26, y: 20.04 },
    { x: 10, y: 0 },
  ];

  it('builds a polyline', () => {
    expect(linePath(points)).toBe('M0.0 10.0 L5.3 20.0 L10.0 0.0');
    expect(linePath([])).toBe('');
  });

  it('closes an area down to the baseline', () => {
    expect(areaPath(points, 50)).toBe('M0.0 10.0 L5.3 20.0 L10.0 0.0 L10.0 50.0 L0.0 50.0 Z');
    expect(areaPath([], 50)).toBe('');
  });
});

describe('indexOfMax', () => {
  it('finds the first maximum', () => {
    expect(indexOfMax([1, 7, 3, 7])).toBe(1);
    expect(indexOfMax([-5, -2])).toBe(1);
    expect(indexOfMax([])).toBe(-1);
  });
});

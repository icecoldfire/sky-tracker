import { describe, expect, it } from 'vitest';
import { beamWidthForDish, isDirectionInBeam, pointingFor } from './beam';
import type { Pointing } from '../astro/pointing';

const DISHES: Pointing = { elevationDeg: 60, direction: 'south', beamWidthDeg: 5 };

describe('pointingFor', () => {
  it('centres the given transit and keeps the beam width', () => {
    expect(pointingFor({ altDeg: 82.2, side: 'north' }, 4.9)).toEqual({
      elevationDeg: 82.2,
      direction: 'north',
      beamWidthDeg: 4.9,
    });
  });
});

describe('beamWidthForDish', () => {
  it('is about 70° × 0.211 m / D', () => {
    expect(beamWidthForDish(3)).toBeCloseTo(4.92, 2);
    expect(beamWidthForDish(1.5)).toBeCloseTo(9.85, 2);
    expect(beamWidthForDish(6)).toBeCloseTo(beamWidthForDish(3) / 2, 9);
  });
});

describe('isDirectionInBeam', () => {
  it('counts a source inside half the beam width as in the beam', () => {
    expect(isDirectionInBeam(60, 180, DISHES)).toBe(true);
    expect(isDirectionInBeam(62.4, 180, DISHES)).toBe(true);
    expect(isDirectionInBeam(62.6, 180, DISHES)).toBe(false);
    expect(isDirectionInBeam(60, 186, DISHES)).toBe(false);
    expect(isDirectionInBeam(60, 0, DISHES)).toBe(false);
    // The edge itself is inside.
    expect(isDirectionInBeam(0, 180, { ...DISHES, elevationDeg: 0, beamWidthDeg: 0.1 })).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { clampUnit, fromSexagesimal, norm180, norm360, remEuclid, toDegrees, toRadians } from './angles';
import { assertClose, assertSame } from './testUtil';

describe('normalisation', () => {
  it('reduces angles to one turn', () => {
    assertClose(norm360(-10), 350);
    assertClose(norm360(720), 0);
    assertClose(norm180(190), -170);
    assertClose(norm180(180), -180);
    assertClose(norm180(-10), -10);
  });

  it('keeps norm360 below 360 when a tiny negative angle rounds up to the full turn', () => {
    // -1e-20 % 360 is -1e-20, and -1e-20 + 360 is exactly 360 in double precision.
    assertSame(remEuclid(-1e-20, 360), 360);
    assertSame(norm360(-1e-20), 0);
  });
});

describe('remEuclid', () => {
  it('returns the non-negative remainder where % keeps the sign of the dividend', () => {
    expect(-10 % 360).toBe(-10);
    assertSame(remEuclid(-10, 360), 350);
    assertSame(remEuclid(370, 360), 10);
    // An exact multiple keeps the sign of the dividend: the remainder is −0.
    assertSame(remEuclid(-720, 360), -0);
    assertSame(remEuclid(359.5, 360), 359.5);
  });
});

describe('unit conversion', () => {
  it('multiplies by π/180 and 180/π', () => {
    assertSame(toRadians(180), Math.PI);
    assertSame(toDegrees(Math.PI), 180);
    assertSame(toRadians(1), Math.PI / 180);
    assertSame(toDegrees(1), 180 / Math.PI);
  });
});

describe('fromSexagesimal', () => {
  it('adds minutes and seconds to the whole', () => {
    assertSame(fromSexagesimal(12, 30, 0), 12.5);
    assertSame(fromSexagesimal(0, 0, 36), 0.01);
  });
});

describe('clampUnit', () => {
  it('limits to −1..1', () => {
    assertSame(clampUnit(1.000_000_1), 1);
    assertSame(clampUnit(-1.000_000_1), -1);
    assertSame(clampUnit(0.25), 0.25);
  });
});

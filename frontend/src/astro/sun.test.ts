import { describe, expect, it } from 'vitest';
import { ARCSEC_PER_DEG } from './angles';
import { sunApparent } from './sun';

describe('sunApparent', () => {
  it('Meeus 25.b', () => {
    // 1992-10-13 0h TD (JDE 2448908.5), higher-accuracy method: apparent
    // alpha = 13h13m30.749s, delta = -7°47'01.74", R = 0.99760775 au.
    // Tolerance 0.3": Meeus' truncation of the Earth series differs from the one here.
    const toleranceDeg = 0.3 / ARCSEC_PER_DEG;
    const sun = sunApparent(2_448_908.5);
    expect(sun.ofDate.equinox.kind).toBe('trueOfDate');
    const raPublished = (13.0 + 13.0 / 60.0 + 30.749 / 3600.0) * 15.0;
    const decPublished = -(7.0 + 47.0 / 60.0 + 1.74 / 3600.0);
    const position = sun.ofDate.position;
    expect(Math.abs(position.raDeg - raPublished)).toBeLessThan(toleranceDeg);
    expect(Math.abs(position.decDeg - decPublished)).toBeLessThan(toleranceDeg);
    expect(Math.abs(sun.distanceAu - 0.997_607_75)).toBeLessThan(1e-6);
  });
});

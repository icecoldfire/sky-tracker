import { describe, expect, it } from 'vitest';
import {
  AU_KM,
  OBLIQUITY_J2000_DEG,
  angularSeparationDeg,
  apparentOfDate,
  eclipticToEquatorial,
  equatorialToEcliptic,
  horizontal,
  hourAngleDeg,
  meanOfDate,
  precessFromJ2000,
  topocentric,
} from './coords';
import { nutationAt } from './nutation';
import { assertClose, dms, hms, julianDay } from './testUtil';
import { centuriesSinceJ2000, jdeFromJd } from './time';

describe('horizontal coordinates', () => {
  it('Meeus 13.b: Venus alt/az', () => {
    // Venus, 1987-04-10 19:21:00 UT, US Naval Observatory.
    // Published: A = 68.0337° (from south, westward) => 248.0337° from north; h = 15.1249°.
    // Tolerance 0.001° (the published values are rounded to 0.0001°).
    const jd = julianDay(1987, 4, 10.0 + (19.0 + 21.0 / 60.0) / 24.0);
    const lonEast = dms(-1, 77.0, 3.0, 56.0);
    const lat = dms(1, 38.0, 55.0, 17.0);
    const ra = hms(23.0, 9.0, 16.641);
    const dec = dms(-1, 6.0, 43.0, 11.61);
    const nutation = nutationAt(centuriesSinceJ2000(jdeFromJd(jd)));
    const venus = apparentOfDate({ raDeg: ra, decDeg: dec }, nutation);
    const ha = hourAngleDeg(venus, jd, lonEast);
    // Meeus: apparent sidereal time 8h34m56.853s, H = 64.352133°.
    expect(Math.abs(ha - 64.352_133)).toBeLessThan(2e-4);
    // Pairing the same apparent place with mean sidereal time would be off by the equation
    // of the equinoxes (-0.2317 s = -0.00097°).
    const mispaired = hourAngleDeg(meanOfDate(venus.position), jd, lonEast);
    expect(Math.abs(mispaired - ha - 0.000_97)).toBeLessThan(2e-4);
    const hor = horizontal(ha, dec, lat);
    expect(Math.abs(hor.azDeg - 248.0337)).toBeLessThan(0.001);
    expect(Math.abs(hor.altDeg - 15.1249)).toBeLessThan(0.001);
  });

  it('cardinal directions', () => {
    // On the meridian south of the zenith: az 180, alt = 90 - (lat - dec).
    const south = horizontal(0.0, 20.0, 50.0);
    expect(Math.abs(south.azDeg - 180.0)).toBeLessThan(1e-9);
    expect(Math.abs(south.altDeg - 60.0)).toBeLessThan(1e-9);
    // On the meridian north of the zenith: az 0.
    const north = horizontal(0.0, 80.0, 50.0);
    expect(Math.abs(north.azDeg)).toBeLessThan(1e-9);
    expect(Math.abs(north.altDeg - 60.0)).toBeLessThan(1e-9);
    // Celestial equator, 6 h east of the meridian: due east on the horizon.
    const east = horizontal(-90.0, 0.0, 50.0);
    expect(Math.abs(east.azDeg - 90.0)).toBeLessThan(1e-9);
    expect(Math.abs(east.altDeg)).toBeLessThan(1e-9);
    // ... and 6 h west: due west.
    const west = horizontal(90.0, 0.0, 50.0);
    expect(Math.abs(west.azDeg - 270.0)).toBeLessThan(1e-9);
  });
});

describe('ecliptic coordinates', () => {
  it('Meeus 13.a: round trip', () => {
    // Pollux: alpha = 116.328942°, delta = +28.026183°, epsilon = 23.4392911° gives
    // lambda = 113.215630°, beta = +6.684170°.
    const pollux = { raDeg: 116.328_942, decDeg: 28.026_183 };
    const ecl = equatorialToEcliptic(pollux, OBLIQUITY_J2000_DEG);
    expect(Math.abs(ecl.lonDeg - 113.215_63)).toBeLessThan(1e-6);
    expect(Math.abs(ecl.latDeg - 6.684_17)).toBeLessThan(1e-6);
    const back = eclipticToEquatorial(ecl, OBLIQUITY_J2000_DEG);
    assertClose(back.raDeg, pollux.raDeg);
    assertClose(back.decDeg, pollux.decDeg);
  });
});

describe('precession', () => {
  it('Meeus 21.b', () => {
    // theta Persei, after proper motion: J2000 alpha0 = 41.054063, delta0 = +49.227750,
    // precessed to 2028 Nov 13.19 TD (JDE 2462088.69): alpha = 41.547214, delta = +49.348483.
    const precessed = precessFromJ2000({ raDeg: 41.054_063, decDeg: 49.227_75 }, 2_462_088.69);
    expect(precessed.equinox).toEqual({ kind: 'meanOfDate' });
    expect(Math.abs(precessed.position.raDeg - 41.547_214)).toBeLessThan(2e-6);
    expect(Math.abs(precessed.position.decDeg - 49.348_483)).toBeLessThan(2e-6);
  });
});

describe('diurnal parallax', () => {
  it('Meeus 40.a', () => {
    // Mars seen from Palomar, 2003-08-28 03:17:00 UT. Geocentric apparent
    // alpha = 339.530208, delta = -15.771083, distance 0.37276 AU, H = 288.7958.
    // Published topocentric: alpha' = 22h38m08.54s, delta' = -15°46'30.0".
    const topo = topocentric(
      { raDeg: 339.530_208, decDeg: -15.771_083 },
      0.372_76 * AU_KM,
      33.356_111,
      1706.0,
      288.7958,
    );
    expect(Math.abs(topo.raDeg - hms(22.0, 38.0, 8.54))).toBeLessThan(1e-4);
    expect(Math.abs(topo.decDeg - dms(-1, 15.0, 46.0, 30.0))).toBeLessThan(1e-4);
  });
});

describe('angular separation', () => {
  it('measures great-circle distances', () => {
    const a = { raDeg: 10.0, decDeg: 0.0 };
    const b = { raDeg: 40.0, decDeg: 0.0 };
    expect(Math.abs(angularSeparationDeg(a, b) - 30.0)).toBeLessThan(1e-9);
    const pole = { raDeg: 123.0, decDeg: 90.0 };
    expect(Math.abs(angularSeparationDeg(a, pole) - 90.0)).toBeLessThan(1e-9);
  });
});

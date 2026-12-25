// Spherical coordinate transformations (Meeus ch. 13, 21, 22, 40).

import { ARCSEC_PER_DEG, clampUnit, norm180, norm360, toDegrees, toRadians } from './angles';
import type { Nutation } from './nutation';
import { centuriesSinceJ2000, localSiderealDeg } from './time';

const METRES_PER_KM = 1000;
/** Equatorial radius of the Earth in km (IAU 1976, as used by Meeus). */
const EARTH_RADIUS_KM = 6378.14;
/** The astronomical unit in km (IAU 2012). */
export const AU_KM = 149_597_870.7;
/** Mean obliquity of the ecliptic at J2000.0, degrees. */
export const OBLIQUITY_J2000_DEG = 23.439_291_1;
/** Ratio b/a of the polar to the equatorial radius of the Earth (Meeus ch. 11). */
const FLATTENING_RATIO = 0.996_647_19;

/** Right ascension and declination, degrees. */
export interface Equatorial {
  readonly raDeg: number;
  readonly decDeg: number;
}

/**
 * The equinox from which a right ascension of date is counted. It decides which sidereal time
 * the right ascension must be paired with to obtain an hour angle.
 *
 * - `meanOfDate`: mean equinox of date (precession only); pairs with mean sidereal time.
 * - `trueOfDate`: true equinox of date (precession and nutation); pairs with apparent sidereal
 *   time, which is mean sidereal time plus the equation of the equinoxes carried here. Keeping
 *   it with the position guarantees that the hour angle uses the very nutation the position was
 *   computed with.
 */
export type Equinox =
  { readonly kind: 'meanOfDate' } | { readonly kind: 'trueOfDate'; readonly equationOfEquinoxesDeg: number };

/** The mean equinox of date. */
export const MEAN_OF_DATE: Equinox = { kind: 'meanOfDate' };

/**
 * Equatorial coordinates of date together with the equinox they refer to. An hour angle can
 * only be formed from this type, through {@link hourAngleDeg}, which is what keeps a mean
 * position from being paired with apparent sidereal time or the other way round.
 */
export interface OfDate {
  readonly position: Equatorial;
  readonly equinox: Equinox;
}

/** Coordinates referred to the mean equinox of date. */
export function meanOfDate(position: Equatorial): OfDate {
  return { position, equinox: MEAN_OF_DATE };
}

/** Coordinates referred to the true equinox of date defined by `nutation`. */
export function apparentOfDate(position: Equatorial, nutation: Nutation): OfDate {
  return {
    position,
    equinox: { kind: 'trueOfDate', equationOfEquinoxesDeg: nutation.equationOfEquinoxesDeg },
  };
}

/**
 * Local hour angle in −180..180 (negative east of the meridian) at `jdUt` for an observer at
 * east longitude `lonEastDeg`, using the sidereal time that matches the equinox of the place.
 */
export function hourAngleDeg(ofDate: OfDate, jdUt: number, lonEastDeg: number): number {
  const sidereal = localSiderealDeg(jdUt, lonEastDeg, ofDate.equinox);
  return norm180(sidereal - ofDate.position.raDeg);
}

/** Altitude of the zenith. */
export const ZENITH_ALT_DEG = 90;
/** Azimuths of the four points of the compass. */
export const AZIMUTH_NORTH_DEG = 0;
export const AZIMUTH_EAST_DEG = 90;
export const AZIMUTH_SOUTH_DEG = 180;
export const AZIMUTH_WEST_DEG = 270;

/** Altitude and azimuth, degrees. Azimuth is measured from north through east. */
export interface Horizontal {
  readonly altDeg: number;
  readonly azDeg: number;
}

/**
 * Equatorial (as hour angle + declination) to horizontal coordinates (Meeus eq. 13.5/13.6,
 * with the azimuth re-referenced from south-westward to north-eastward).
 */
export function horizontal(localHourAngleDeg: number, decDeg: number, latDeg: number): Horizontal {
  const h = toRadians(localHourAngleDeg);
  const d = toRadians(decDeg);
  const p = toRadians(latDeg);
  const sinH = Math.sin(h);
  const cosH = Math.cos(h);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const sinP = Math.sin(p);
  const cosP = Math.cos(p);
  const sinAlt = clampUnit(sinP * sinD + cosP * cosD * cosH);
  // Components of the direction vector towards east and north.
  const east = -cosD * sinH;
  const north = sinD * cosP - cosD * cosH * sinP;
  return {
    altDeg: toDegrees(Math.asin(sinAlt)),
    azDeg: norm360(toDegrees(Math.atan2(east, north))),
  };
}

/** Mean obliquity of the ecliptic, degrees (Meeus eq. 22.2); `t` in Julian centuries from J2000. */
export function meanObliquityDeg(t: number): number {
  return OBLIQUITY_J2000_DEG - (46.815 * t + 0.000_59 * t * t - 0.001_813 * t * t * t) / ARCSEC_PER_DEG;
}

/** Ecliptic longitude and latitude, degrees. */
export interface Ecliptic {
  readonly lonDeg: number;
  readonly latDeg: number;
}

/** Equatorial to ecliptic coordinates for obliquity `epsDeg` (Meeus eq. 13.1/13.2). */
export function equatorialToEcliptic(eq: Equatorial, epsDeg: number): Ecliptic {
  const a = toRadians(eq.raDeg);
  const d = toRadians(eq.decDeg);
  const e = toRadians(epsDeg);
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const sinE = Math.sin(e);
  const cosE = Math.cos(e);
  const lon = Math.atan2(sinA * cosD * cosE + sinD * sinE, cosA * cosD);
  const sinLat = clampUnit(sinD * cosE - cosD * sinE * sinA);
  return { lonDeg: norm360(toDegrees(lon)), latDeg: toDegrees(Math.asin(sinLat)) };
}

/** Ecliptic to equatorial coordinates for obliquity `epsDeg` (Meeus eq. 13.3/13.4). */
export function eclipticToEquatorial(ecl: Ecliptic, epsDeg: number): Equatorial {
  const l = toRadians(ecl.lonDeg);
  const b = toRadians(ecl.latDeg);
  const e = toRadians(epsDeg);
  const sinL = Math.sin(l);
  const cosL = Math.cos(l);
  const sinB = Math.sin(b);
  const cosB = Math.cos(b);
  const sinE = Math.sin(e);
  const cosE = Math.cos(e);
  const ra = Math.atan2(sinL * cosE * cosB - sinB * sinE, cosL * cosB);
  const sinDec = clampUnit(sinB * cosE + cosB * sinE * sinL);
  return { raDeg: norm360(toDegrees(ra)), decDeg: toDegrees(Math.asin(sinDec)) };
}

/**
 * Rigorous precession of mean J2000.0 coordinates to the mean equinox of date `jd`
 * (Meeus eq. 21.2–21.4). Nutation and aberration are not applied here, which the returned
 * `meanOfDate` equinox records.
 */
export function precessFromJ2000(eq: Equatorial, jd: number): OfDate {
  const t = centuriesSinceJ2000(jd);
  const zeta = toRadians(((2306.2181 + (0.301_88 + 0.017_998 * t) * t) * t) / ARCSEC_PER_DEG);
  const z = toRadians(((2306.2181 + (1.094_68 + 0.018_203 * t) * t) * t) / ARCSEC_PER_DEG);
  const theta = toRadians(((2004.3109 - (0.426_65 + 0.041_833 * t) * t) * t) / ARCSEC_PER_DEG);

  const dec0 = toRadians(eq.decDeg);
  const sinD0 = Math.sin(dec0);
  const cosD0 = Math.cos(dec0);
  const raPlusZeta = toRadians(eq.raDeg) + zeta;
  const sinAz = Math.sin(raPlusZeta);
  const cosAz = Math.cos(raPlusZeta);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // The quantities A, B and C of Meeus eq. 21.4.
  const termA = cosD0 * sinAz;
  const termB = cosT * cosD0 * cosAz - sinT * sinD0;
  const termC = clampUnit(sinT * cosD0 * cosAz + cosT * sinD0);
  return meanOfDate({
    raDeg: norm360(toDegrees(Math.atan2(termA, termB) + z)),
    decDeg: toDegrees(Math.asin(termC)),
  });
}

/**
 * Geocentric → topocentric equatorial coordinates (diurnal parallax, Meeus ch. 11 + 40).
 * `geocentricHourAngleDeg` is the *geocentric* local hour angle of the body.
 */
export function topocentric(
  eq: Equatorial,
  distanceKm: number,
  latDeg: number,
  elevationM: number,
  geocentricHourAngleDeg: number,
): Equatorial {
  const phi = toRadians(latDeg);
  const u = Math.atan(FLATTENING_RATIO * Math.tan(phi));
  const h = elevationM / (EARTH_RADIUS_KM * METRES_PER_KM);
  const rhoSin = FLATTENING_RATIO * Math.sin(u) + h * Math.sin(phi);
  const rhoCos = Math.cos(u) + h * Math.cos(phi);

  const sinPi = EARTH_RADIUS_KM / distanceKm;
  const hourAngle = toRadians(geocentricHourAngleDeg);
  const sinH = Math.sin(hourAngle);
  const cosH = Math.cos(hourAngle);
  const dec = toRadians(eq.decDeg);
  const sinD = Math.sin(dec);
  const cosD = Math.cos(dec);

  const denom = cosD - rhoCos * sinPi * cosH;
  const dRa = Math.atan2(-rhoCos * sinPi * sinH, denom);
  const topocentricDec = Math.atan2((sinD - rhoSin * sinPi) * Math.cos(dRa), denom);
  return { raDeg: norm360(eq.raDeg + toDegrees(dRa)), decDeg: toDegrees(topocentricDec) };
}

/** Great-circle distance between two directions, degrees. */
export function angularSeparationDeg(a: Equatorial, b: Equatorial): number {
  const decA = toRadians(a.decDeg);
  const decB = toRadians(b.decDeg);
  const sinA = Math.sin(decA);
  const cosA = Math.cos(decA);
  const sinB = Math.sin(decB);
  const cosB = Math.cos(decB);
  const dRa = toRadians(a.raDeg - b.raDeg);
  // Vincenty form: well conditioned at all separations.
  const y = Math.sqrt((cosB * Math.sin(dRa)) ** 2 + (cosA * sinB - sinA * cosB * Math.cos(dRa)) ** 2);
  const x = sinA * sinB + cosA * cosB * Math.cos(dRa);
  return toDegrees(Math.atan2(y, x));
}

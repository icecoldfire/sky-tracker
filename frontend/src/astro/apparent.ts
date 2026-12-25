// Reduction to the apparent place: annual aberration, the FK5 correction and nutation
// (Meeus ch. 22, 23, 25, 32 and 33).
//
// **Fixed sources.** Catalogue positions are mean places for J2000.0. A transit instrument
// sees the *apparent* place: the mean place of date displaced by the annual aberration (up to
// 20.5″) and referred to the true equator and equinox (nutation, up to 17″ in longitude).
// Together they move a source by up to about 0.01° and its transit by up to a few seconds of
// time, which is why they are applied even though the catalogue positions of extended radio
// sources are themselves only good to an arcminute or so: the computation should not add an
// error that is visible in the published digits, and fixed sources and planets should share
// one convention. Not applied: proper motion and annual parallax (nil for the extragalactic
// and negligible for the galactic sources of the catalogue).
//
// **Sun and planets.** VSOP87 gives geometric positions in the mean dynamical ecliptic and
// equinox of date. The geocentric vector (Earth at the instant, the body one light-time
// earlier) is corrected for the annual aberration of the Earth's motion — the two together
// are the planetary aberration, the method of Meeus ch. 33 — then converted to the FK5 system
// (eq. 32.3) and referred to the true equinox by the nutation.
//
// Not applied to anything: diurnal aberration (0.3″), gravitational light deflection and
// atmospheric refraction.

import { ARCSEC_PER_DEG, norm360, toDegrees, toRadians } from './angles';
import { apparentOfDate, eclipticToEquatorial, equatorialToEcliptic, meanObliquityDeg } from './coords';
import type { Ecliptic, Equatorial, OfDate } from './coords';
import { nutationAt } from './nutation';
import type { Nutation } from './nutation';
import { geometricLongitudeDeg, longitudeFromEarthDeg } from './earth';
import { centuriesSinceJ2000 } from './time';
import type { Heliocentric, Vector3 } from './vsop87';

/** Constant of aberration κ in degrees (20.49552″, IAU 1976; Meeus ch. 23). */
export const ABERRATION_CONSTANT_DEG = 20.495_52 / ARCSEC_PER_DEG;
/**
 * Offset in longitude between the dynamical equinox of VSOP87 and the FK5 equinox, degrees
 * (Meeus eq. 32.3).
 */
const FK5_LONGITUDE_OFFSET_DEG = -0.090_33 / ARCSEC_PER_DEG;
/** Amplitude of the latitude-dependent part of the FK5 correction, degrees (Meeus eq. 32.3). */
const FK5_TILT_DEG = 0.039_16 / ARCSEC_PER_DEG;

/** Eccentricity of the Earth's orbit (Meeus eq. 25.4); `t` in Julian centuries from J2000. */
export function earthEccentricity(t: number): number {
  return 0.016_708_634 - (0.000_042_037 + 0.000_000_126_7 * t) * t;
}

/** Longitude of the perihelion of the Earth's orbit, degrees (Meeus ch. 23). */
function earthPerihelionLongitudeDeg(t: number): number {
  return 102.937_35 + (1.719_46 + 0.000_46 * t) * t;
}

/**
 * Annual aberration of a direction given in ecliptic coordinates of date (Meeus eq. 23.2).
 * `sunLonDeg` is the true geometric longitude of the Sun; `t` in Julian centuries (TT) from
 * J2000. The terms in the eccentricity are included: they are not part of mean places in the
 * FK5/ICRS systems.
 */
export function annualAberration(mean: Ecliptic, sunLonDeg: number, t: number): Ecliptic {
  const eccentricity = earthEccentricity(t);
  const fromSun = toRadians(sunLonDeg - mean.lonDeg);
  const fromPerihelion = toRadians(earthPerihelionLongitudeDeg(t) - mean.lonDeg);
  const lat = toRadians(mean.latDeg);
  const dLon =
    (ABERRATION_CONSTANT_DEG * (eccentricity * Math.cos(fromPerihelion) - Math.cos(fromSun))) / Math.cos(lat);
  const dLat = -ABERRATION_CONSTANT_DEG * Math.sin(lat) * (Math.sin(fromSun) - eccentricity * Math.sin(fromPerihelion));
  return { lonDeg: norm360(mean.lonDeg + dLon), latDeg: mean.latDeg + dLat };
}

/**
 * Conversion of ecliptic coordinates from the dynamical equinox of VSOP87 to the FK5 system
 * (Meeus eq. 32.3); `t` in Julian centuries from J2000.
 */
function dynamicalToFk5(dynamical: Ecliptic, t: number): Ecliptic {
  const reference = toRadians(dynamical.lonDeg - (1.397 + 0.000_31 * t) * t);
  const sinRef = Math.sin(reference);
  const cosRef = Math.cos(reference);
  const tanLat = Math.tan(toRadians(dynamical.latDeg));
  return {
    lonDeg: dynamical.lonDeg + FK5_LONGITUDE_OFFSET_DEG + FK5_TILT_DEG * (cosRef + sinRef) * tanLat,
    latDeg: dynamical.latDeg + FK5_TILT_DEG * (cosRef - sinRef),
  };
}

/** Refer ecliptic coordinates of the mean equinox of date to the true equator and equinox. */
function toTrueEquinox(mean: Ecliptic, nutation: Nutation): OfDate {
  const trueEcliptic: Ecliptic = { lonDeg: mean.lonDeg + nutation.dpsiDeg, latDeg: mean.latDeg };
  return apparentOfDate(eclipticToEquatorial(trueEcliptic, nutation.trueObliquityDeg), nutation);
}

/**
 * Apparent place at `jde` (TT) of a fixed source whose mean place of date is `mean`: annual
 * aberration, then nutation, both applied in ecliptic coordinates of date.
 */
export function apparentFromMean(mean: Equatorial, jde: number): OfDate {
  const t = centuriesSinceJ2000(jde);
  const ecliptic = equatorialToEcliptic(mean, meanObliquityDeg(t));
  const aberrated = annualAberration(ecliptic, geometricLongitudeDeg(jde), t);
  return toTrueEquinox(aberrated, nutationAt(t));
}

/** A geocentric apparent place with the distance of the body. */
export interface Geocentric {
  readonly ofDate: OfDate;
  readonly distanceAu: number;
}

/**
 * Apparent geocentric place at `jde` (TT) of a body whose geometric geocentric vector
 * `vectorAu` (rectangular, VSOP87 ecliptic and equinox of date, already retarded by the
 * light-time) is given together with the Earth's heliocentric position at `jde`.
 */
export function apparentFromGeocentric(vectorAu: Vector3, earth: Heliocentric, jde: number): Geocentric {
  const t = centuriesSinceJ2000(jde);
  const [x, y, z] = vectorAu;
  const geometric: Ecliptic = {
    lonDeg: norm360(toDegrees(Math.atan2(y, x))),
    latDeg: toDegrees(Math.atan2(z, Math.hypot(x, y))),
  };
  const aberrated = annualAberration(geometric, longitudeFromEarthDeg(earth), t);
  const fk5 = dynamicalToFk5(aberrated, t);
  return {
    ofDate: toTrueEquinox(fk5, nutationAt(t)),
    distanceAu: Math.sqrt(x * x + y * y + z * z),
  };
}

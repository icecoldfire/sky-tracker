// Angle arithmetic shared by every module of the astronomy library.
//
// A module of its own because `time` and `coords` both need these helpers and ES modules should
// not import each other in a circle.

/** Degrees in a full turn. */
export const FULL_TURN_DEG = 360;
/** Degrees in half a turn. */
export const HALF_TURN_DEG = 180;
/** Declinations run from minus this to plus this. */
export const MAX_DEC_DEG = 90;
/** Arcseconds in a degree. */
export const ARCSEC_PER_DEG = 3600;
/** Degrees of right ascension or hour angle in an hour. */
export const DEG_PER_HOUR = 15;
/** Radians per degree. */
const RAD_PER_DEG = Math.PI / HALF_TURN_DEG;
/** Degrees per radian. */
const DEG_PER_RAD = HALF_TURN_DEG / Math.PI;

/** Degrees to radians. */
export function toRadians(deg: number): number {
  return deg * RAD_PER_DEG;
}

/** Radians to degrees. */
export function toDegrees(rad: number): number {
  return rad * DEG_PER_RAD;
}

/**
 * The least non-negative remainder of `x / modulus` for a positive modulus (Euclidean
 * division). JavaScript's `%` keeps the sign of the dividend (`-10 % 360` is `-10`), so a
 * negative remainder is moved up by one modulus.
 */
export function remEuclid(x: number, modulus: number): number {
  const remainder = x % modulus;
  return remainder < 0 ? remainder + modulus : remainder;
}

/** Reduce an angle to 0 ≤ x < 360. */
export function norm360(x: number): number {
  const reduced = remEuclid(x, FULL_TURN_DEG);
  // A tiny negative remainder plus 360 rounds to 360 itself.
  return reduced >= FULL_TURN_DEG ? 0 : reduced;
}

/** Reduce an angle to −180 ≤ x < 180. */
export function norm180(x: number): number {
  return norm360(x + HALF_TURN_DEG) - HALF_TURN_DEG;
}

/** Minutes in a degree or an hour, and seconds in a minute. */
const SEXAGESIMAL_BASE = 60;

/**
 * The decimal value of a whole number of degrees or hours with minutes and seconds. All three are
 * magnitudes: the sign of an angle belongs to the whole of it (−0°30′ has no negative degrees).
 */
export function fromSexagesimal(whole: number, minutes: number, seconds: number): number {
  return whole + (minutes + seconds / SEXAGESIMAL_BASE) / SEXAGESIMAL_BASE;
}

/** Clamp `x` to the closed interval −1..1, the domain of the inverse sine and cosine. */
export function clampUnit(x: number): number {
  return Math.min(1, Math.max(-1, x));
}

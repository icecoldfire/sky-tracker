// The dish-pointing setting (on/off, elevation, direction, beam width): validation of what the
// user types, and persistence in localStorage next to the site override.

import { BEAM_WIDTH_RANGE, ELEVATION_RANGE } from '../astro/pointing';
import type { DegreeField } from '../model/problem';
import { parseDecimal } from './decimal';
import { readSetting, writeSetting } from './settingStorage';
import type { SaveResult } from './settingStorage';
import { isRecord } from './shape';
import type { MeridianSide, Pointing } from '../astro/pointing';
import type { ParseResult } from './sexagesimal';

export interface PointingSettings extends Pointing {
  /** Whether the pointing is applied to the page (beam drawn, transits filtered). */
  enabled: boolean;
}

/** Decimals the pointing is set and shown with: steps of 0.1°. */
export const POINTING_DIGITS = 1;

/** An angle rounded to the step the pointing is set in. */
export function roundToPointingStep(deg: number): number {
  return Number(deg.toFixed(POINTING_DIGITS));
}

export const ELEVATION_MIN_DEG = ELEVATION_RANGE.min;
export const ELEVATION_MAX_DEG = ELEVATION_RANGE.max;
export const BEAM_WIDTH_MIN_DEG = BEAM_WIDTH_RANGE.min;
export const BEAM_WIDTH_MAX_DEG = BEAM_WIDTH_RANGE.max;

/** Until the user sets their own: off, dishes 60° up towards the south, a 5° beam. */
export const DEFAULT_POINTING: PointingSettings = {
  enabled: false,
  elevationDeg: 60,
  direction: 'south',
  beamWidthDeg: 5,
};

/** Where the dishes point, for the calculations; null while the pointing is not applied. */
export function appliedPointing({ enabled, elevationDeg, direction, beamWidthDeg }: PointingSettings): Pointing | null {
  return enabled ? { elevationDeg, direction, beamWidthDeg } : null;
}

export const POINTING_STORAGE_KEY = 'sky-tracker.pointing.v1';

function parseNumberInRange(text: string, min: number, max: number, field: DegreeField): ParseResult {
  if (text.trim() === '') return { ok: false, error: { code: 'degrees_required', field } };
  const value = parseDecimal(text);
  if (value === null) return { ok: false, error: { code: 'degrees_not_number', field } };
  if (value < min || value > max) return { ok: false, error: { code: 'degrees_range', field, min, max } };
  return { ok: true, value };
}

/** Parses the elevation field: degrees above the horizon, 0–90. */
export function parseElevation(text: string): ParseResult {
  return parseNumberInRange(text, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG, 'elevation');
}

/** Parses the beam-width field: half-power beam width in degrees, 0.1–30. */
export function parseBeamWidth(text: string): ParseResult {
  return parseNumberInRange(text, BEAM_WIDTH_MIN_DEG, BEAM_WIDTH_MAX_DEG, 'beam_width');
}

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const isSide = (value: unknown): value is MeridianSide => value === 'south' || value === 'north';

export function parsePointingSettings(raw: string | null): PointingSettings | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { enabled, elevationDeg, direction, beamWidthDeg } = value;
    if (typeof enabled !== 'boolean' || !isSide(direction)) return null;
    if (!inRange(elevationDeg, ELEVATION_MIN_DEG, ELEVATION_MAX_DEG)) return null;
    if (!inRange(beamWidthDeg, BEAM_WIDTH_MIN_DEG, BEAM_WIDTH_MAX_DEG)) return null;
    return { enabled, elevationDeg, direction, beamWidthDeg };
  } catch {
    return null;
  }
}

/** The saved pointing, or the default when nothing (valid) is stored. */
export function loadPointingSettings(): PointingSettings {
  return parsePointingSettings(readSetting(POINTING_STORAGE_KEY)) ?? DEFAULT_POINTING;
}

export function savePointingSettings(settings: PointingSettings): SaveResult {
  return writeSetting(POINTING_STORAGE_KEY, JSON.stringify(settings));
}

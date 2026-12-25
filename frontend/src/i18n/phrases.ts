// Phrases about the beam and the passes that more than one component uses.

import { pointedDeclination } from '../astro/pointing';
import { crossesBeam } from '../lib/beamSchedule';
import type { Beam } from '../lib/beamSchedule';
import type { BeamCrossing, BeamCulmination, Pass, WindowCulmination } from '../model/types';
import type { I18n } from './i18n';

const OFFSET_DIGITS = 1;

/**
 * How far a culmination is from the centre of the beam, and which way: "1.2° higher", "0.6° lower",
 * "4.0° across the zenith". That is as seen from the ground, so it means the same for an upper and a
 * lower culmination. What rounds to zero has no direction.
 */
export function beamOffsetText(
  { offset_deg: offsetDeg, offset_direction: direction }: Pick<BeamCulmination, 'offset_deg' | 'offset_direction'>,
  { t, format }: I18n,
): string {
  const offset = format.deg(offsetDeg, OFFSET_DIGITS);
  return Number(offsetDeg.toFixed(OFFSET_DIGITS)) === 0 ? offset : t(`beam.offset.${direction}`, { offset });
}

/**
 * When the source is in the beam: "20:50 – 21:10", "stays in the beam" next to the pole, or null
 * when it misses the beam.
 */
export function crossingText(crossing: BeamCrossing, formatTime: (time: string) => string, { t }: I18n): string | null {
  switch (crossing.kind) {
    case 'miss':
      return null;
    case 'stays':
      return t('beam.stays');
    case 'crossing':
      return t('format.interval', { from: formatTime(crossing.entry), to: formatTime(crossing.exit) });
  }
}

/** What to say of a crossing that the planned window cuts off. */
export function windowNotes(
  { crossing, starts_before_window, ends_after_window }: WindowCulmination,
  { t }: I18n,
): string[] {
  if (crossing.kind !== 'crossing') return [];
  return [
    ...(starts_before_window ? [t('beam.beganBefore')] : []),
    ...(ends_after_window ? [t('beam.continuesAfter')] : []),
  ];
}

/** What the times of a crossing do not say: that it is below the minimum altitude, or cut off by the window. */
export function beamNotes(entry: WindowCulmination, i18n: I18n): string[] {
  const below = crossesBeam(entry.crossing) && entry.below_min_alt;
  return [...(below ? [i18n.t('beam.belowLimit')] : []), ...windowNotes(entry, i18n)];
}

/** One line describing a pointing: "dishes at 60.0° south (declination +21.2°), beam 5.0°". */
export function beamSummary({ pointing, latDeg }: Beam, { t, format }: I18n): string {
  return t(`pointing.summary.${pointing.direction}`, {
    elevation: format.deg(pointing.elevationDeg),
    declination: format.deg(pointedDeclination(pointing, latDeg), OFFSET_DIGITS, true),
    width: format.deg(pointing.beamWidthDeg),
  });
}

/**
 * When a pass is above the minimum altitude: "always up" when it spans the whole window, "until 15:36" or
 * "from 02:00" when one end lies beyond the window, else "02:00 – 10:00".
 */
export function passSpanText(pass: Pass, formatTime: (time: string) => string, { t }: I18n): string {
  if (pass.starts_before_window && pass.ends_after_window) return t('timeline.always');
  if (pass.starts_before_window) return t('timeline.until', { time: formatTime(pass.end) });
  if (pass.ends_after_window) return t('timeline.from', { time: formatTime(pass.start) });
  return t('format.interval', { from: formatTime(pass.start), to: formatTime(pass.end) });
}

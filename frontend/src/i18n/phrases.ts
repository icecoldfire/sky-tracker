// Phrases about the beam and the passes that more than one component uses.

import { pointedDeclination } from '../lib/beam';
import type { BeamCrossing } from '../lib/beam';
import type { Beam } from '../lib/beamSchedule';
import type { Pass } from '../model/types';
import type { I18n } from './i18n';

const OFFSET_DIGITS = 1;

/** Signed distance from the beam centre, e.g. "+1.2°" (positive = north of the centre). */
export function beamOffsetText(offsetDeg: number, { format }: I18n): string {
  return format.deg(offsetDeg, OFFSET_DIGITS, true);
}

/**
 * When the source is in the beam: "20:50 – 21:10", "stays in the beam" next to the pole, or null
 * when it misses the beam.
 */
export function crossingText(crossing: BeamCrossing, formatTime: (ms: number) => string, { t }: I18n): string | null {
  switch (crossing.kind) {
    case 'miss':
      return null;
    case 'stays':
      return t('beam.stays');
    case 'crossing':
      return t('format.interval', { from: formatTime(crossing.entryMs), to: formatTime(crossing.exitMs) });
  }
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
 * When a pass is above the limit: "always up" when it spans the whole window, "until 15:36" or
 * "from 02:00" when one end lies beyond the window, else "02:00 – 10:00".
 */
export function passSpanText(pass: Pass, formatTime: (time: string) => string, { t }: I18n): string {
  if (pass.starts_before_window && pass.ends_after_window) return t('timeline.always');
  if (pass.starts_before_window) return t('timeline.until', { time: formatTime(pass.end) });
  if (pass.ends_after_window) return t('timeline.from', { time: formatTime(pass.start) });
  return t('format.interval', { from: formatTime(pass.start), to: formatTime(pass.end) });
}

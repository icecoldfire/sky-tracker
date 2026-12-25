import { useI18n } from '../i18n/context';
import { crossingText } from '../i18n/phrases';
import type { BeamCrossing } from '../lib/beam';
import type { TimeZoneMode } from '../lib/format';
import { NoValue } from './NoValue';

interface BeamIntervalProps {
  crossing: BeamCrossing;
  /** Instant whose calendar day needs no weekday prefix (ISO). */
  reference: string;
  tz: TimeZoneMode;
}

/** Entry–exit times of a beam crossing, or a labelled dash when the culmination misses the beam. */
export function BeamInterval({ crossing, reference, tz }: BeamIntervalProps) {
  const i18n = useI18n();
  const clock = (ms: number): string => i18n.format.clockRelative(new Date(ms).toISOString(), reference, tz);
  const text = crossingText(crossing, clock, i18n);
  if (text === null) return <NoValue label={i18n.t('beam.misses')} />;
  return <span className="in-beam">{text}</span>;
}

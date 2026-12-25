import { useI18n } from '../i18n/context';
import { crossingText } from '../i18n/phrases';
import type { BeamAnswer } from '../lib/beamSchedule';
import type { TimeZoneMode } from '../lib/format';
import type { BeamCrossing } from '../model/types';
import { NoValue } from './NoValue';
import './BeamCells.css';
import './CalculationStatus.css';

interface BeamIntervalProps {
  crossing: BeamCrossing;
  /** Instant whose calendar day needs no weekday prefix (ISO). */
  reference: string;
  tz: TimeZoneMode;
}

/** Entry–exit times of a beam crossing, or a labelled dash when the culmination misses the beam. */
export function BeamInterval({ crossing, reference, tz }: BeamIntervalProps) {
  const i18n = useI18n();
  const text = crossingText(crossing, (iso) => i18n.format.clockRelative(iso, reference, tz), i18n);
  if (text === null) return <NoValue label={i18n.t('beam.misses')} />;
  return <span className="in-beam">{text}</span>;
}

/** Remarks on a crossing, one per line. */
export function BeamNotes({ notes }: { notes: readonly string[] }) {
  return notes.map((note) => (
    <span key={note} className="beam-note">
      {note}
    </span>
  ));
}

/** Said where the crossings of the beam will be, while there are none for the dishes as they point now. */
export function BeamPending({ answer }: { answer: Exclude<BeamAnswer, 'current'> }) {
  const { t } = useI18n();
  return (
    <p className="calculation-status">
      {answer === 'working' && <span className="spinner" aria-hidden="true" />}
      {t(`status.beam.${answer}`)}
    </p>
  );
}

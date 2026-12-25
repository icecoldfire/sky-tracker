import { useMemo } from 'react';
import type { Pass } from '../model/types';
import { useI18n } from '../i18n/context';
import { beamOffsetText, crossingText } from '../i18n/phrases';
import type { BeamCrossing } from '../lib/beam';
import { buildBeamSchedule, upcomingInBeam, upcomingTransits } from '../lib/beamSchedule';
import type { Beam } from '../lib/beamSchedule';
import type { TimeZoneMode } from '../lib/format';
import { buildTransitSchedule } from '../lib/timeline';
import type { ScheduleEntry } from '../lib/timeline';
import './BeamHeadlines.css';

/** Entries shown in full; the schedule further down the page has them all. */
const MAX_HEADLINES = 5;

interface Headline {
  entry: ScheduleEntry;
  /** The crossing of the beam, when the dish pointing is on. */
  crossing: BeamCrossing | null;
}

function headlinesOf(passes: readonly Pass[], beam: Beam | null, afterMs: number): Headline[] {
  if (beam === null) {
    return upcomingTransits(buildTransitSchedule(passes), afterMs).map((entry) => ({ entry, crossing: null }));
  }
  return upcomingInBeam(buildBeamSchedule(passes, beam), afterMs).map((entry) => ({ entry, crossing: entry.crossing }));
}

const numeric = (text: string) => <span className="num">{text}</span>;

interface HeadlineDetailsProps extends Headline {
  timeIso: string;
  tz: TimeZoneMode;
  zoneName: string;
}

/** When, how high and, for a crossing, how well: the lines under the name. */
function HeadlineDetails({ entry, crossing, timeIso, tz, zoneName }: HeadlineDetailsProps) {
  const i18n = useI18n();
  const { t, rich, format } = i18n;
  const { object, transit, culmination } = entry;
  const kind = t(`kinds.${object.kind}`);
  const clock = (iso: string): string => format.clockRelative(iso, timeIso, tz);
  const time = t('format.timeInZone', { time: clock(transit.time), zone: zoneName });

  if (crossing === null) {
    const duration = format.duration(Date.parse(transit.time) - Date.parse(timeIso));
    return (
      <>
        <span className="headlines__time num">{time}</span>
        <span className="headlines__meta">{t('transits.upcoming', { kind, duration })}</span>
        <span className="headlines__meta headlines__meta--end num">
          {t('transits.altitude', {
            altitude: format.deg(transit.alt_deg),
            direction: format.culminationSide(transit.az_deg),
          })}
        </span>
      </>
    );
  }
  const offset = beamOffsetText(crossing.offsetDeg, i18n);
  return (
    <>
      <span className="headlines__time in-beam num">
        {crossingText(crossing, (ms) => clock(new Date(ms).toISOString()), i18n)}
      </span>
      <span className="headlines__meta headlines__meta--line">
        {rich(
          culmination === 'upper' ? 'beam.transit' : 'beam.lowerCulmination',
          { kind, time, altitude: format.deg(transit.alt_deg) },
          { num: numeric },
        )}
      </span>
      <span className="headlines__meta headlines__meta--line num">
        {crossing.kind === 'crossing'
          ? t('beam.offCentreDuration', { offset, duration: format.duration(crossing.exitMs - crossing.entryMs) })
          : t('beam.offCentre', { offset })}
      </span>
    </>
  );
}

interface BeamHeadlinesProps {
  /** The passes of the planned window. */
  passes: readonly Pass[];
  /** Dish pointing when it is on: only the culminations that cross the beam are listed. */
  beam: Beam | null;
  /** The instant the page shows (ISO): what is over by then is left out. */
  timeIso: string;
  /** Length of the planned window, e.g. "24 h". */
  windowLabel: string;
  tz: TimeZoneMode;
  zoneName: string;
  onSelect: (id: string) => void;
}

/**
 * The headline of the page: what drifts through the beam next, and when. With the dish pointing
 * off it lists the next transits instead.
 */
export function BeamHeadlines({ passes, beam, timeIso, windowLabel, tz, zoneName, onSelect }: BeamHeadlinesProps) {
  const { t, rich } = useI18n();
  const headlines = useMemo(() => headlinesOf(passes, beam, Date.parse(timeIso)), [passes, beam, timeIso]);
  const shown = headlines.slice(0, MAX_HEADLINES);
  const more = headlines.length - shown.length;

  return (
    <section className="headlines" aria-labelledby="headlines-heading">
      <h2 id="headlines-heading" className={`label${beam ? ' label--beam' : ''}`}>
        {t(beam ? 'beam.headline' : 'transits.headline', { window: windowLabel })}
      </h2>
      {shown.length === 0 ? (
        <p className="empty">{t(beam ? 'beam.empty' : 'transits.empty')}</p>
      ) : (
        <ol className="headlines__list">
          {shown.map(({ entry, crossing }) => (
            <li key={`${entry.object.id}|${entry.transit.time}`} className="headlines__item">
              <button
                type="button"
                className="headlines__name"
                onClick={() => {
                  onSelect(entry.object.id);
                }}
              >
                {entry.object.name}
              </button>
              <HeadlineDetails entry={entry} crossing={crossing} timeIso={timeIso} tz={tz} zoneName={zoneName} />
            </li>
          ))}
        </ol>
      )}
      {more > 0 && (
        <p className="headlines__more">
          {rich('transits.more', { count: more }, { link: (text) => <a href="#transit-schedule">{text}</a> })}
        </p>
      )}
    </section>
  );
}

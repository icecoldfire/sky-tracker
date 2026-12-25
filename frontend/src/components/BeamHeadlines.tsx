import { useMemo } from 'react';
import type { Pass } from '../model/types';
import { useI18n } from '../i18n/context';
import { beamNotes, beamOffsetText, crossingText } from '../i18n/phrases';
import { buildBeamSchedule, upcomingInBeam, upcomingTransits } from '../lib/beamSchedule';
import type { BeamScheduleEntry, WindowBeam } from '../lib/beamSchedule';
import type { TimeZoneMode } from '../lib/format';
import { buildTransitSchedule } from '../lib/timeline';
import type { ScheduleEntry } from '../lib/timeline';
import type { PartState } from '../lib/answer';
import { Answer, RowsSkeleton } from './Answer';
import { BeamNotes } from './BeamCells';
import { WorkingMark } from './Working';
import './BeamHeadlines.css';

/** Entries shown in full; the schedule further down the page has them all. */
const MAX_HEADLINES = 5;

interface Headline {
  entry: ScheduleEntry;
  /** The same entry with its crossing of the beam, when the dish pointing is on. */
  inBeam: BeamScheduleEntry | null;
}

function headlinesOf(passes: readonly Pass[], beam: WindowBeam | null, afterMs: number): Headline[] {
  if (beam === null) {
    return upcomingTransits(buildTransitSchedule(passes), afterMs).map((entry) => ({ entry, inBeam: null }));
  }
  return upcomingInBeam(buildBeamSchedule(passes, beam.culminations), afterMs).map((entry) => ({
    entry,
    inBeam: entry,
  }));
}

const numeric = (text: string) => <span className="num">{text}</span>;

interface HeadlineDetailsProps extends Headline {
  timeIso: string;
  tz: TimeZoneMode;
  zoneName: string;
}

/** When, how high and, for a crossing, how well: the lines under the name. */
function HeadlineDetails({ entry, inBeam, timeIso, tz, zoneName }: HeadlineDetailsProps) {
  const i18n = useI18n();
  const { t, rich, format } = i18n;
  const { object, transit, culmination } = entry;
  const kind = t(`kinds.${object.kind}`);
  const clock = (iso: string): string => format.clockRelative(iso, timeIso, tz);
  const time = t('format.timeInZone', { time: clock(transit.time), zone: zoneName });

  if (inBeam === null) {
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
  const { crossing } = inBeam;
  const offset = beamOffsetText(inBeam, i18n);
  return (
    <>
      <span className="headlines__time in-beam num">{crossingText(crossing, clock, i18n)}</span>
      <span className="headlines__meta headlines__meta--line">
        {rich(
          culmination === 'upper' ? 'beam.transit' : 'beam.lowerCulmination',
          { kind, time, altitude: format.deg(transit.alt_deg) },
          { num: numeric },
        )}
      </span>
      <span className="headlines__meta headlines__meta--line num">
        {crossing.kind === 'crossing'
          ? t('beam.offCentreDuration', {
              offset,
              duration: format.duration(Date.parse(crossing.exit) - Date.parse(crossing.entry)),
            })
          : t('beam.offCentre', { offset })}
        <BeamNotes notes={beamNotes(inBeam, i18n)} />
      </span>
    </>
  );
}

interface BeamHeadlinesProps {
  state: PartState;
  /** The dish pointing is on, but what crosses the beam could not be worked out. */
  beamFailed: boolean;
  /** The passes of the planned window; undefined until they have been worked out for the first time. */
  passes: readonly Pass[] | undefined;
  /** Dish pointing when it is on: only what is in the beam is listed. */
  beam: WindowBeam | null;
  /** The instant the page shows (ISO): what is over by then is left out. */
  timeIso: string;
  /** The end of the planned window, up to which the list goes: e.g. "Thu 24 Dec 19:00 CET". */
  end: string;
  tz: TimeZoneMode;
  zoneName: string;
  onSelect: (id: string) => void;
}

/**
 * The headline of the page: what drifts through the beam next, and when. With the dish pointing
 * off it lists the next transits instead. The heading names the end of the window, which stays the
 * same while the time shown moves towards it.
 */
export function BeamHeadlines({
  state,
  beamFailed,
  passes,
  beam,
  timeIso,
  end,
  tz,
  zoneName,
  onSelect,
}: BeamHeadlinesProps) {
  const { t, rich } = useI18n();
  const headlines = useMemo(() => headlinesOf(passes ?? [], beam, Date.parse(timeIso)), [passes, beam, timeIso]);
  const shown = headlines.slice(0, MAX_HEADLINES);
  const more = headlines.length - shown.length;
  const ofBeam = beam !== null || beamFailed;

  return (
    <section className="headlines" aria-labelledby="headlines-heading">
      <h2 id="headlines-heading" className={`label${ofBeam ? ' label--beam' : ''}`}>
        {rich(
          ofBeam ? 'beam.headline' : 'transits.headline',
          { end },
          { until: (text) => <span className="headlines__until">{text}</span> },
        )}
        <WorkingMark slow={state.slow} />
      </h2>
      <div className="headlines__body">
        <Answer
          standing={state.standing}
          skeleton={<RowsSkeleton rows={MAX_HEADLINES} />}
          failure={<p className="empty">{t(beamFailed ? 'status.beam.failed' : 'status.passes.unavailable')}</p>}
        >
          {passes && (
            <>
              {shown.length === 0 ? (
                <p className="empty">{t(beam ? 'beam.empty' : 'transits.empty', { end })}</p>
              ) : (
                <ol className="headlines__list">
                  {shown.map(({ entry, inBeam }) => (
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
                      <HeadlineDetails entry={entry} inBeam={inBeam} timeIso={timeIso} tz={tz} zoneName={zoneName} />
                    </li>
                  ))}
                </ol>
              )}
              {more > 0 && (
                <p className="headlines__more">
                  {rich('transits.more', { count: more }, { link: (text) => <a href="#transit-schedule">{text}</a> })}
                </p>
              )}
            </>
          )}
        </Answer>
      </div>
    </section>
  );
}

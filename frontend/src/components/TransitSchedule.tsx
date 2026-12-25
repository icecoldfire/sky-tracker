import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { Pass } from '../model/types';
import { useI18n } from '../i18n/context';
import type { Formatter } from '../i18n/formatter';
import type { I18n } from '../i18n/i18n';
import { beamOffsetText, beamSummary, passSpanText, windowNotes } from '../i18n/phrases';
import { sideFromAzimuth } from '../astro/pointing';
import { buildBeamSchedule, crossesBeam, isOver } from '../lib/beamSchedule';
import type { BeamScheduleEntry, WindowBeam } from '../lib/beamSchedule';
import { dayKey, formatClock } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { buildTransitSchedule } from '../lib/timeline';
import type { ScheduleEntry } from '../lib/timeline';
import { BLANK } from './Answer';
import { BeamInterval, BeamNotes } from './BeamCells';
import './TransitSchedule.css';

const BASE_COLUMNS = 5;
const BEAM_COLUMNS = 2;
const columnsWith = (beam: WindowBeam | null): number => BASE_COLUMNS + (beam ? BEAM_COLUMNS : 0);

interface Row {
  entry: ScheduleEntry;
  /** The same entry with its relation to the beam, when dish pointing is on. */
  inBeam: BeamScheduleEntry | null;
}

interface DayGroup {
  key: string;
  label: string;
  rows: Row[];
}

function groupByDay(rows: readonly Row[], tz: TimeZoneMode, format: Formatter): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const row of rows) {
    const { time } = row.entry.transit;
    const key = dayKey(time, tz);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, label: format.day(time, tz), rows: [row] });
  }
  return groups;
}

/** When the object is above the minimum altitude around a culmination, or why no such time is given. */
function aboveLimitText({ entry, inBeam }: Row, tz: TimeZoneMode, i18n: I18n): string {
  if (entry.pass !== null) return passSpanText(entry.pass, (iso) => formatClock(iso, tz), i18n);
  return i18n.t(inBeam?.below_min_alt === true ? 'beam.belowLimit' : 'schedule.outsideWindow');
}

/**
 * Whether a row has nothing to come any more: an object is recorded as long as it is in the beam, so
 * with a crossing that is when it has left, and else when it has culminated.
 */
function isPast({ entry, inBeam }: Row, nowMs: number): boolean {
  if (inBeam !== null && crossesBeam(inBeam.crossing)) return isOver(inBeam.crossing, nowMs);
  return Date.parse(entry.transit.time) < nowMs;
}

/** What the sheet is about: named above the list, also on paper. */
interface FrameProps {
  /** Window the passes were computed for (ISO), named in the heading of the printed sheet. */
  from: string;
  to: string;
  minAlt: number;
  tz: TimeZoneMode;
  zoneName: string;
  siteLabel: string;
  /** Dish pointing when it is on: adds the beam columns and, unless `showAll`, filters on it. */
  beam: WindowBeam | null;
}

function Frame({ from, to, minAlt, tz, zoneName, siteLabel, beam, children }: FrameProps & { children: ReactNode }) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const context = {
    site: siteLabel,
    from: format.fullDateTime(from, tz),
    to: format.fullDateTime(to, tz),
    zone: zoneName,
    limit: format.deg(minAlt, 0),
  };
  return (
    <div className="schedule printable">
      <div className="schedule__head">
        <p className="schedule__context">
          {beam
            ? t('schedule.contextBeam', { ...context, beam: beamSummary(beam, i18n) })
            : t('schedule.context', context)}
        </p>
        <button
          type="button"
          className="btn btn--quiet no-print"
          onClick={() => {
            window.print();
          }}
        >
          {t('schedule.print')}
        </button>
      </div>

      {children}
    </div>
  );
}

interface BeamLineProps {
  /** How many of the culminations cross the beam. */
  crossing: number;
  total: number;
  showAll: boolean;
  onShowAllChange?: (showAll: boolean) => void;
}

function BeamLine({ crossing, total, showAll, onShowAllChange }: BeamLineProps) {
  const { t } = useI18n();
  return (
    <div className="schedule__beam no-print">
      <p className="num" role="status">
        {t('schedule.crossBeam', { crossing, count: total })}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={showAll}
          onChange={(e) => {
            onShowAllChange?.(e.target.checked);
          }}
        />
        <span>{t('schedule.showAll')}</span>
      </label>
    </div>
  );
}

function ColumnHeads({ zoneName, beam }: { zoneName: string; beam: boolean }) {
  const { t } = useI18n();
  return (
    <thead>
      <tr>
        <th scope="col">{t('schedule.transit', { zone: zoneName })}</th>
        <th scope="col">{t('schedule.object')}</th>
        <th scope="col" className="is-num">
          {t('schedule.transitAltitude')}
        </th>
        <th scope="col">{t('schedule.direction')}</th>
        <th scope="col">{t('schedule.aboveLimit')}</th>
        {beam && (
          <>
            <th scope="col" className="is-num">
              {t('schedule.offset')}
            </th>
            <th scope="col">{t('schedule.inBeam')}</th>
          </>
        )}
      </tr>
    </thead>
  );
}

interface TransitScheduleSkeletonProps extends FrameProps {
  /** Rows on each day of the window. */
  rowsPerDay: readonly number[];
  showAll: boolean;
}

/** The sheet without the transits: what it is about, and empty rows under the headings of its columns. */
export function TransitScheduleSkeleton({ rowsPerDay, showAll, ...frame }: TransitScheduleSkeletonProps) {
  const { beam, zoneName } = frame;
  return (
    <div inert aria-hidden="true">
      <Frame {...frame}>
        {beam && (
          <div className="schedule__uncounted">
            <BeamLine crossing={0} total={0} showAll={showAll} />
          </div>
        )}
        <div className="table-scroll">
          <table className="schedule__table">
            <ColumnHeads zoneName={zoneName} beam={beam !== null} />
            {rowsPerDay.map((rows, day) => (
              <tbody key={day}>
                <tr className="schedule__day">
                  <th colSpan={columnsWith(beam)}>{BLANK}</th>
                </tr>
                {Array.from({ length: rows }, (_, row) => (
                  <tr key={row}>
                    <td className="num is-key">{BLANK}</td>
                    <th>
                      <span className="row__name">{BLANK}</span>
                    </th>
                    <td colSpan={columnsWith(beam) - 2} />
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Frame>
    </div>
  );
}

interface TransitScheduleProps extends FrameProps {
  passes: readonly Pass[];
  nowMs: number;
  /** With a beam: also list transits that miss it. */
  showAll: boolean;
  onShowAllChange: (showAll: boolean) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Chronological transit list, with the lower culminations that matter for the beam: the sheet to print for an
 * observing session.
 */
export function TransitSchedule({
  passes,
  from,
  to,
  nowMs,
  minAlt,
  tz,
  zoneName,
  siteLabel,
  beam,
  showAll,
  onShowAllChange,
  selectedId,
  onSelect,
}: TransitScheduleProps) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const { groups, total, inBeam } = useMemo(() => {
    if (!beam) {
      const entries = buildTransitSchedule(passes).map((entry): Row => ({ entry, inBeam: null }));
      return { groups: groupByDay(entries, tz, format), total: entries.length, inBeam: 0 };
    }
    const marked = buildBeamSchedule(passes, beam.culminations);
    const rowsOf = (entries: readonly BeamScheduleEntry[]): Row[] => entries.map((entry) => ({ entry, inBeam: entry }));
    const crossing = marked.filter((entry) => crossesBeam(entry.crossing));
    return {
      groups: groupByDay(rowsOf(showAll ? marked : crossing), tz, format),
      total: marked.length,
      inBeam: crossing.length,
    };
  }, [passes, tz, beam, showAll, format]);

  if (total === 0) {
    return <p className="empty">{t('schedule.empty')}</p>;
  }

  return (
    <Frame {...{ from, to, minAlt, tz, zoneName, siteLabel, beam }}>
      {beam && <BeamLine crossing={inBeam} total={total} showAll={showAll} onShowAllChange={onShowAllChange} />}

      {groups.length === 0 ? (
        <p className="empty">{t('schedule.emptyBeam')}</p>
      ) : (
        <div className="table-scroll">
          <table className="schedule__table">
            <caption className="visually-hidden">{t('schedule.caption', { zone: zoneName })}</caption>
            <ColumnHeads zoneName={zoneName} beam={beam !== null} />
            {groups.map((group) => (
              <tbody key={group.key}>
                <tr className="schedule__day">
                  <th scope="rowgroup" colSpan={columnsWith(beam)}>
                    {group.label}
                  </th>
                </tr>
                {group.rows.map((row) => {
                  const { entry, inBeam: beamEntry } = row;
                  const { object, transit } = entry;
                  const past = isPast(row, nowMs);
                  const selected = object.id === selectedId;
                  const classes = [
                    past ? 'schedule__row--past' : '',
                    selected ? 'row--selected' : '',
                    beamEntry && crossesBeam(beamEntry.crossing) ? 'schedule__row--beam' : '',
                  ];
                  return (
                    <tr key={`${object.id}-${transit.time}`} className={classes.filter(Boolean).join(' ')}>
                      <td className="num is-key">
                        {formatClock(transit.time, tz)}
                        {past && <span className="schedule__past"> {t('schedule.passed')}</span>}
                      </td>
                      <th scope="row">
                        <button
                          type="button"
                          className="row__name"
                          aria-pressed={selected}
                          onClick={() => {
                            onSelect(object.id);
                          }}
                        >
                          {object.name}
                        </button>
                      </th>
                      <td className="is-num is-key">{format.deg(transit.alt_deg)}</td>
                      <td>
                        <span className="num">{format.culminationSide(transit.az_deg)}</span>{' '}
                        <span className="unit">{t(`schedule.${sideFromAzimuth(transit.az_deg)}`)}</span>
                        {entry.culmination === 'lower' && (
                          <span className="schedule__lower">{t('schedule.lowerCulmination')}</span>
                        )}
                      </td>
                      <td className="num">{aboveLimitText(row, tz, i18n)}</td>
                      {beamEntry && (
                        <>
                          <td className="is-num">{beamOffsetText(beamEntry, i18n)}</td>
                          <td className="num">
                            <BeamInterval crossing={beamEntry.crossing} reference={transit.time} tz={tz} />
                            <BeamNotes notes={windowNotes(beamEntry, i18n)} />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </Frame>
  );
}

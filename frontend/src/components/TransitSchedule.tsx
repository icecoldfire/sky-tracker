import { useMemo } from 'react';
import type { Pass } from '../model/types';
import { useI18n } from '../i18n/context';
import type { Formatter } from '../i18n/formatter';
import { beamOffsetText, beamSummary, passSpanText } from '../i18n/phrases';
import { sideFromAzimuth } from '../lib/beam';
import { buildBeamSchedule, crossesBeam } from '../lib/beamSchedule';
import type { Beam, BeamScheduleEntry } from '../lib/beamSchedule';
import { dayKey, formatClock } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { buildTransitSchedule } from '../lib/timeline';
import type { ScheduleEntry } from '../lib/timeline';
import { BeamInterval } from './BeamCells';
import './TransitSchedule.css';

const BASE_COLUMNS = 5;
const BEAM_COLUMNS = 2;

/** A schedule row; `crossing` is present when dish pointing is on. */
type Row = ScheduleEntry & Partial<Pick<BeamScheduleEntry, 'crossing'>>;

interface DayGroup {
  key: string;
  label: string;
  rows: Row[];
}

function groupByDay(rows: readonly Row[], tz: TimeZoneMode, format: Formatter): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const row of rows) {
    const key = dayKey(row.transit.time, tz);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, label: format.day(row.transit.time, tz), rows: [row] });
  }
  return groups;
}

interface TransitScheduleProps {
  passes: readonly Pass[];
  /** Window the passes were computed for (ISO), named in the heading of the printed sheet. */
  from: string;
  to: string;
  nowMs: number;
  minAlt: number;
  tz: TimeZoneMode;
  zoneName: string;
  siteLabel: string;
  /** Dish pointing when it is on: adds the beam columns and, unless `showAll`, filters on it. */
  beam: Beam | null;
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
      const entries = buildTransitSchedule(passes);
      return { groups: groupByDay(entries, tz, format), total: entries.length, inBeam: 0 };
    }
    const marked = buildBeamSchedule(passes, beam);
    const crossing = marked.filter((entry) => crossesBeam(entry.crossing));
    return { groups: groupByDay(showAll ? marked : crossing, tz, format), total: marked.length, inBeam: crossing.length };
  }, [passes, tz, beam, showAll, format]);

  if (total === 0) {
    return <p className="empty">{t('schedule.empty')}</p>;
  }

  const context = {
    site: siteLabel,
    from: format.fullDateTime(from, tz),
    to: format.fullDateTime(to, tz),
    zone: zoneName,
    limit: format.deg(minAlt, 0),
  };
  const columns = BASE_COLUMNS + (beam ? BEAM_COLUMNS : 0);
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

      {beam && (
        <div className="schedule__beam no-print">
          <p className="num" role="status">
            {t('schedule.crossBeam', { crossing: inBeam, count: total })}
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => {
                onShowAllChange(e.target.checked);
              }}
            />
            <span>{t('schedule.showAll')}</span>
          </label>
        </div>
      )}

      {groups.length === 0 ? (
        <p className="empty">{t('schedule.emptyBeam')}</p>
      ) : (
        <div className="table-scroll">
          <table className="schedule__table">
            <caption className="visually-hidden">{t('schedule.caption', { zone: zoneName })}</caption>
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
            {groups.map((group) => (
              <tbody key={group.key}>
                <tr className="schedule__day">
                  <th scope="rowgroup" colSpan={columns}>
                    {group.label}
                  </th>
                </tr>
                {group.rows.map((row) => {
                  const { transit, crossing } = row;
                  const past = Date.parse(transit.time) < nowMs;
                  const selected = row.object.id === selectedId;
                  const classes = [
                    past ? 'schedule__row--past' : '',
                    selected ? 'row--selected' : '',
                    crossing && crossesBeam(crossing) ? 'schedule__row--beam' : '',
                  ];
                  return (
                    <tr key={`${row.object.id}-${transit.time}`} className={classes.filter(Boolean).join(' ')}>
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
                            onSelect(row.object.id);
                          }}
                        >
                          {row.object.name}
                        </button>
                      </th>
                      <td className="is-num is-key">{format.deg(transit.alt_deg)}</td>
                      <td>
                        <span className="num">{format.culminationSide(transit.az_deg)}</span>{' '}
                        <span className="unit">{t(`schedule.${sideFromAzimuth(transit.az_deg)}`)}</span>
                        {row.culmination === 'lower' && (
                          <span className="schedule__lower">{t('schedule.lowerCulmination')}</span>
                        )}
                      </td>
                      <td className="num">{passSpanText(row.pass, (iso) => formatClock(iso, tz), i18n)}</td>
                      {crossing && (
                        <>
                          <td className="is-num">{beamOffsetText(crossing.offsetDeg, i18n)}</td>
                          <td className="num">
                            <BeamInterval crossing={crossing} reference={transit.time} tz={tz} />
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
    </div>
  );
}

import { useMemo } from 'react';
import type { Position } from '../model/types';
import { useI18n } from '../i18n/context';
import { crossesBeam } from '../lib/beamSchedule';
import { byNextTransit } from '../lib/filter';
import type { PartState } from '../lib/answer';
import type { TimeZoneMode } from '../lib/format';
import { Answer, RowsSkeleton } from './Answer';
import { WorkingMark } from './Working';
import './NextTransits.css';

/** Rows shown; the transit schedule further down the page has every transit of the window. */
const MAX_ENTRIES = 10;

interface NextTransitsProps {
  state: PartState;
  /** Undefined until the sky has been worked out for the first time. */
  positions: readonly Position[] | undefined;
  /** Instant of the positions (ISO). */
  timeIso: string;
  minAlt: number;
  tz: TimeZoneMode;
  zoneName: string;
  /** Whether the dish pointing is on: the transits that cross the beam are marked. */
  showBeam: boolean;
  onSelect: (id: string) => void;
}

/** The next meridian passage of each object that clears the minimum altitude, soonest first. */
export function NextTransits({
  state,
  positions,
  timeIso,
  minAlt,
  tz,
  zoneName,
  showBeam,
  onSelect,
}: NextTransitsProps) {
  const { t, rich, format } = useI18n();
  const limit = format.deg(minAlt, 0);
  const upcoming = useMemo(
    () =>
      byNextTransit(positions ?? [], minAlt)
        .slice(0, MAX_ENTRIES)
        .map((position) => ({
          position,
          inBeam: showBeam && position.beam !== null && crossesBeam(position.beam.next_transit),
        })),
    [positions, minAlt, showBeam],
  );

  const reference = Date.parse(timeIso);
  return (
    <section className="next-transits" aria-labelledby="next-transits-heading">
      <div className="next-transits__head">
        <h2 id="next-transits-heading" className="label">
          {t('transits.perObject', { limit })}
          <WorkingMark slow={state.slow} />
        </h2>
        <a href="#transit-schedule">{t('transits.fullSchedule')}</a>
      </div>
      <div className="next-transits__body">
        <Answer
          standing={state.standing}
          skeleton={<RowsSkeleton rows={MAX_ENTRIES} />}
          failure={<p className="empty">{t('status.sky.unavailable')}</p>}
        >
          {positions && (
            <>
              {upcoming.length === 0 ? (
                <p className="empty">{t('transits.noneReaches', { limit })}</p>
              ) : (
                <table className="next-transits__table">
                  <thead>
                    <tr>
                      <th scope="col">{t('transits.object')}</th>
                      <th scope="col" className="is-num">
                        {t('transits.transit', { zone: zoneName })}
                      </th>
                      <th scope="col" className="is-num next-transits__in">
                        {t('transits.in')}
                      </th>
                      <th scope="col" className="is-num">
                        {t('transits.altitudeColumn')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {upcoming.map(({ position: p, inBeam }) => (
                      <tr key={p.object.id}>
                        <th scope="row">
                          <button
                            type="button"
                            className="row__name"
                            onClick={() => {
                              onSelect(p.object.id);
                            }}
                          >
                            {p.object.name}
                          </button>
                        </th>
                        <td className={`is-num${inBeam ? ' in-beam' : ''}`}>
                          {format.clockRelative(p.next_transit, timeIso, tz)}
                          {inBeam && <span className="visually-hidden"> {t('transits.crossesBeam')}</span>}
                        </td>
                        <td className="is-num next-transits__in">
                          {format.duration(Date.parse(p.next_transit) - reference)}
                        </td>
                        <td className="is-num">{format.deg(p.transit_alt_deg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {upcoming.some((row) => row.inBeam) && (
                <p className="next-transits__key">
                  {rich('transits.beamKey', {}, { beam: (text) => <span className="in-beam">{text}</span> })}
                </p>
              )}
            </>
          )}
        </Answer>
      </div>
    </section>
  );
}

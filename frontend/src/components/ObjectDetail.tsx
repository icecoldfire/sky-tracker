import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Observer, Position, SkyObject } from '../model/types';
import { useAction } from '../hooks/useAction';
import { useQuery } from '../hooks/useQuery';
import { useI18n } from '../i18n/context';
import { beamOffsetText } from '../i18n/phrases';
import { pointingFor } from '../lib/beam';
import { crossesBeam, nearestCulmination, upperCulmination } from '../lib/beamSchedule';
import { formatDec } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { ELEVATION_MIN_DEG, POINTING_DIGITS, roundToPointingStep } from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import { useSkyData } from '../skyData/context';
import { AltitudeChart } from './AltitudeChart';
import { BeamInterval } from './BeamCells';
import { KindIcon } from './KindGlyph';
import { NoValue } from './NoValue';
import { ErrorNotice, CalculationStatus } from './CalculationStatus';
import './ObjectDetail.css';

const TRACK_HOURS = 24;
const TRACK_STEP_MIN = 10;
const HEADING_ID = 'object-detail-heading';

interface RiseSetLineProps {
  position: Position;
  minAlt: number;
  timeIso: string;
  tz: TimeZoneMode;
}

/** "always" / "never" follow `visibility` alone; a missing crossing time is shown as a dash. */
function RiseSetLine({ position, minAlt, timeIso, tz }: RiseSetLineProps) {
  const { t, rich, format } = useI18n();
  const limit = format.deg(minAlt, 0);
  if (position.visibility === 'always') return t('detail.always', { limit });
  if (position.visibility === 'never') return t('detail.never', { limit });
  const { next_rise: rise, next_set: set } = position;
  const time = (iso: string | null) => (text: string) =>
    iso === null ? <NoValue label={t('detail.notWithin30Days')} /> : text;
  return rich(
    position.is_up ? 'detail.setThenRise' : 'detail.riseThenSet',
    { rise: format.clockRelative(rise, timeIso, tz), set: format.clockRelative(set, timeIso, tz) },
    { rise: time(rise), set: time(set) },
  );
}

interface BeamStatusProps {
  position: Position;
  latDeg: number;
  pointing: PointingSettings;
  onPointingChange: (next: PointingSettings) => void;
  timeIso: string;
  tz: TimeZoneMode;
}

/** Signed distance from the beam centre, with the direction in words unless it rounds to zero. */
function BeamOffset({ offsetDeg }: { offsetDeg: number }) {
  const i18n = useI18n();
  const offset = beamOffsetText(offsetDeg, i18n);
  if (roundToPointingStep(offsetDeg) === 0) return offset;
  return i18n.rich(
    offsetDeg > 0 ? 'detail.offsetNorth' : 'detail.offsetSouth',
    { offset },
    { unit: (text) => <span className="unit">{text}</span> },
  );
}

/**
 * How the object's next culmination relates to the beam, and a way to aim the dishes at it. That
 * is the upper transit, or the lower culmination when the dishes point nearer to that one.
 */
function BeamStatus({ position, latDeg, pointing, onPointingChange, timeIso, tz }: BeamStatusProps) {
  const { t, format } = useI18n();
  const beam = { pointing, latDeg };
  const { culmination, point, crossing } = pointing.enabled
    ? nearestCulmination(position, beam)
    : upperCulmination(position, beam);
  const lower = culmination === 'lower';
  const reachable = point.altDeg >= ELEVATION_MIN_DEG;
  const exact = pointingFor(point, pointing.beamWidthDeg);
  // The dishes are set in steps of 0.1°, so the target is the nearest step to the culmination.
  const target = { ...exact, elevationDeg: roundToPointingStep(exact.elevationDeg) };
  const centred =
    pointing.enabled && pointing.direction === target.direction && pointing.elevationDeg === target.elevationDeg;
  const inBeam = crossesBeam(crossing);
  const effect = {
    elevation: format.deg(target.elevationDeg, POINTING_DIGITS),
    width: format.deg(pointing.beamWidthDeg, POINTING_DIGITS),
  };

  const help = (): string => {
    if (!reachable) return t('detail.neverRises');
    if (centred) return t(lower ? 'detail.centredLower' : 'detail.centred');
    return t(`detail.${lower ? 'pointEffectLower' : 'pointEffect'}.${target.direction}`, effect);
  };

  return (
    <section className="detail__beam" aria-labelledby="detail-beam-heading">
      <h3 id="detail-beam-heading">{t('detail.pointing')}</h3>
      {pointing.enabled ? (
        <dl className="detail__facts">
          <div>
            <dt>{t(lower ? 'detail.beamLowerCulmination' : 'detail.beamTransit')}</dt>
            <dd className={inBeam ? 'in-beam' : undefined}>{t(inBeam ? 'beam.crosses' : 'beam.misses')}</dd>
          </div>
          <div>
            <dt>{t('detail.beamOffset')}</dt>
            <dd className="num">
              <BeamOffset offsetDeg={crossing.offsetDeg} />
            </dd>
          </div>
          <div>
            <dt>{t('detail.inBeam')}</dt>
            <dd className="num">
              <BeamInterval crossing={crossing} reference={timeIso} tz={tz} />
            </dd>
          </div>
        </dl>
      ) : (
        <p className="field__help">{t('detail.pointingOff')}</p>
      )}
      <button
        type="button"
        className="btn"
        disabled={centred || !reachable}
        onClick={() => {
          onPointingChange({ ...target, enabled: true });
        }}
      >
        {t('detail.point')}
      </button>
      <p className="field__help num">{help()}</p>
    </section>
  );
}

interface ObjectDetailProps {
  object: SkyObject;
  /** Position at `timeIso`, when the sky has been worked out for this object. */
  position: Position | undefined;
  observer: Observer;
  /** Reference time (ISO) of the page. */
  timeIso: string;
  nowMs: number;
  minAlt: number;
  tz: TimeZoneMode;
  zoneName: string;
  /** Latitude the positions were computed for; undefined while unknown. */
  latDeg: number | undefined;
  pointing: PointingSettings;
  /** Sets the dish pointing. */
  onPointingChange: (next: PointingSettings) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
}

export function ObjectDetail({
  object,
  position,
  observer,
  timeIso,
  nowMs,
  minAlt,
  tz,
  zoneName,
  latDeg,
  pointing,
  onPointingChange,
  onClose,
  onDeleted,
}: ObjectDetailProps) {
  const { t, format } = useI18n();
  const skyData = useSkyData();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Move focus into the panel when it opens or switches object; give it back on close.
  useEffect(() => {
    const previous = document.activeElement;
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    headingRef.current?.focus();
  }, [object.id]);

  const trackParams = { ...observer, id: object.id, from: timeIso, hours: TRACK_HOURS, step_min: TRACK_STEP_MIN };
  // A track stays usable while only the start time moves; another object or site ends the scope.
  const track = useQuery(JSON.stringify(trackParams), JSON.stringify({ ...observer, id: object.id }), (signal) =>
    skyData.track(trackParams, signal),
  );

  const remove = useAction(
    useCallback((id: string, signal: AbortSignal) => skyData.deleteObject(id, signal), [skyData]),
  );
  const deleting = remove.state.status === 'pending';

  const transitTime = position?.next_transit;
  const transitAlt = position?.transit_alt_deg;
  const transit = useMemo(
    () => (transitTime === undefined || transitAlt === undefined ? undefined : { time: transitTime, altDeg: transitAlt }),
    [transitTime, transitAlt],
  );

  const catalogueCoords = object.ra_deg !== null && object.dec_deg !== null;

  return (
    <aside className="detail no-print" aria-labelledby={HEADING_ID}>
      <header className="detail__header">
        <div>
          <h2 id={HEADING_ID} ref={headingRef} tabIndex={-1}>
            {object.name}
          </h2>
          <p className="detail__kind">
            <KindIcon kind={object.kind} />
            <span>{t(`kinds.${object.kind}`)}</span>
            <span className="detail__source">{t(`detail.sources.${object.source}`)}</span>
          </p>
        </div>
        <button type="button" className="btn btn--quiet" onClick={onClose}>
          {t('common.close')}
        </button>
      </header>

      {object.description !== '' && <p className="detail__description">{object.description}</p>}

      {position && (
        <dl className="detail__key">
          <div>
            <dt>{t('detail.nextTransit', { zone: zoneName })}</dt>
            <dd className="num">{format.clockRelative(position.next_transit, timeIso, tz)}</dd>
          </div>
          <div>
            <dt>{t('detail.transitAltitude')}</dt>
            <dd className="num">{format.deg(position.transit_alt_deg)}</dd>
          </div>
        </dl>
      )}

      <dl className="detail__facts">
        {object.aliases.length > 0 && (
          <div>
            <dt>{t('detail.aliases')}</dt>
            <dd>{object.aliases.join(', ')}</dd>
          </div>
        )}
        {catalogueCoords ? (
          <>
            <div>
              <dt>{t('detail.raJ2000')}</dt>
              <dd className="num">{format.ra(object.ra_deg)}</dd>
            </div>
            <div>
              <dt>{t('detail.decJ2000')}</dt>
              <dd className="num">{formatDec(object.dec_deg)}</dd>
            </div>
          </>
        ) : (
          position && (
            <>
              <div>
                <dt>{t('detail.raOfDate')}</dt>
                <dd className="num">{format.ra(position.ra_deg)}</dd>
              </div>
              <div>
                <dt>{t('detail.decOfDate')}</dt>
                <dd className="num">{formatDec(position.dec_deg)}</dd>
              </div>
            </>
          )
        )}
        <div>
          <dt>{t('detail.flux')}</dt>
          <dd className="num">
            {object.flux_jy_1400 === null ? t('detail.fluxUnknown') : format.flux(object.flux_jy_1400)}
          </dd>
        </div>
        {position && (
          <>
            <div>
              <dt>{t('detail.now')}</dt>
              <dd className="num">
                {t(position.is_up ? 'detail.place' : 'detail.placeLow', {
                  altitude: format.deg(position.alt_deg),
                  azimuth: format.deg(position.az_deg),
                  compass: format.compass(position.az_deg),
                })}
              </dd>
            </div>
            <div>
              <dt>{t('detail.meridian')}</dt>
              <dd className="num">{format.transitPhrase(position.hour_angle_deg, timeIso, position.next_transit)}</dd>
            </div>
            <div>
              <dt>{t('detail.above', { limit: format.deg(minAlt, 0) })}</dt>
              <dd className="num">
                <RiseSetLine position={position} minAlt={minAlt} timeIso={timeIso} tz={tz} />
              </dd>
            </div>
          </>
        )}
      </dl>

      {position && latDeg !== undefined && (
        <BeamStatus
          position={position}
          latDeg={latDeg}
          pointing={pointing}
          onPointingChange={onPointingChange}
          timeIso={timeIso}
          tz={tz}
        />
      )}

      <section className="detail__chart" aria-label={t('detail.chartRegion')}>
        <h3>{t('detail.chartTitle')}</h3>
        <CalculationStatus
          what="track"
          loading={track.loading}
          hasData={track.data !== undefined}
          error={track.error}
          showing={
            track.stale && track.data
              ? t('format.timeInZone', { time: format.clockRelative(track.data.from, timeIso, tz), zone: zoneName })
              : undefined
          }
          onRetry={track.reload}
        />
        {track.data && (
          <AltitudeChart
            points={track.data.points}
            minAlt={minAlt}
            nowMs={nowMs}
            transit={transit}
            tz={tz}
            zoneName={zoneName}
            objectName={object.name}
          />
        )}
      </section>

      {object.source === 'custom' && (
        <section className="detail__danger" aria-label={t('detail.deleteRegion')}>
          {remove.state.status === 'error' && (
            <ErrorNotice
              title={t('detail.deleteFailed')}
              error={remove.state.error}
              onRetry={() => {
                remove.run(object.id, () => {
                  onDeleted(object.id);
                });
              }}
            />
          )}
          {confirmingDelete ? (
            <div className="detail__confirm" role="group" aria-label={t('detail.deleteConfirm', { name: object.name })}>
              <span>{t('detail.deleteQuestion', { name: object.name })}</span>
              <button
                type="button"
                className="btn btn--danger"
                disabled={deleting}
                onClick={() => {
                  remove.run(object.id, () => {
                    onDeleted(object.id);
                  });
                }}
              >
                {t(deleting ? 'detail.deleting' : 'detail.deleteYes')}
              </button>
              <button
                type="button"
                className="btn"
                disabled={deleting}
                onClick={() => {
                  setConfirmingDelete(false);
                }}
              >
                {t('common.cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn--danger-quiet"
              onClick={() => {
                setConfirmingDelete(true);
              }}
            >
              {t('detail.delete')}
            </button>
          )}
        </section>
      )}
    </aside>
  );
}

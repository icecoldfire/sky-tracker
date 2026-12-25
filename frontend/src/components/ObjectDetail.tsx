import { useEffect, useMemo, useRef, useState } from 'react';
import { EXTENDED_SEARCH_DAYS } from '../astro/limits';
import type { BeamCulmination, Observer, Position, SkyObject } from '../model/types';
import type { Deletion } from '../hooks/useDeletions';
import { useQuery } from '../hooks/useQuery';
import { useSlow } from '../hooks/useSlow';
import { useI18n } from '../i18n/context';
import { beamOffsetText } from '../i18n/phrases';
import { failureNow, standingOf } from '../lib/answer';
import type { Settings, Standing } from '../lib/answer';
import { sideFromAzimuth } from '../astro/pointing';
import { pointingFor, pointsBelowPole } from '../lib/beam';
import { crossesBeam, isInProgress } from '../lib/beamSchedule';
import { formatDec } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { ELEVATION_MIN_DEG, POINTING_DIGITS, roundToPointingStep } from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import { useSkyData } from '../skyData/context';
import { isFixed, MOVING_SEARCH_HOURS } from '../lib/visibility';
import { AltitudeChart, AltitudeChartSkeleton } from './AltitudeChart';
import { Answer, RowsSkeleton } from './Answer';
import { BeamInterval, BeamNotes } from './BeamCells';
import { ErrorNotice } from './ErrorNotice';
import { KindIcon } from './KindGlyph';
import { NoValue } from './NoValue';
import { WorkingMark, WorkingStatus } from './Working';
import './ObjectDetail.css';

const TRACK_HOURS = 24;
const TRACK_STEP_MIN = 10;
/** Lines of facts about the beam. */
const BEAM_FACTS = 3;
const BEAM_FACT_ROW_REM = 1.75;
const HEADING_ID = 'object-detail-heading';

interface RiseSetLineProps {
  position: Position;
  minAlt: number;
  timeIso: string;
  tz: TimeZoneMode;
}

/**
 * "always" / "never" follow `visibility` alone, which looks only so far ahead for a moving body; a
 * missing crossing time is shown as a dash.
 */
function RiseSetLine({ position, minAlt, timeIso, tz }: RiseSetLineProps) {
  const { t, rich, format } = useI18n();
  const limit = format.deg(minAlt, 0);
  const fixed = isFixed(position.object);
  const ahead = { limit, hours: MOVING_SEARCH_HOURS };
  if (position.visibility === 'always') return fixed ? t('detail.always', { limit }) : t('detail.alwaysFor', ahead);
  if (position.visibility === 'never') return fixed ? t('detail.never', { limit }) : t('detail.neverFor', ahead);
  const { next_rise: rise, next_set: set } = position;
  const time = (iso: string | null) => (text: string) =>
    iso === null ? <NoValue label={t('detail.notWithinDays', { count: EXTENDED_SEARCH_DAYS })} /> : text;
  return rich(
    position.is_up ? 'detail.setThenRise' : 'detail.riseThenSet',
    { rise: format.clockRelative(rise, timeIso, tz), set: format.clockRelative(set, timeIso, tz) },
    { rise: time(rise), set: time(set) },
  );
}

interface BeamStatusProps {
  position: Position;
  /** How what `position` says of the beam stands to the dishes as they point now. */
  standing: Standing;
  pointing: PointingSettings;
  latDeg: number;
  onPointingChange: (next: PointingSettings) => void;
  timeIso: string;
  tz: TimeZoneMode;
}

/** What the culmination is called while the source is in the beam from it, and before that. */
const CULMINATION_LABELS = {
  upper: { current: 'detail.beamTransitCurrent', next: 'detail.beamTransit' },
  lower: { current: 'detail.beamLowerCulminationCurrent', next: 'detail.beamLowerCulmination' },
} as const;

interface BeamFactsProps {
  culmination: BeamCulmination;
  timeIso: string;
  tz: TimeZoneMode;
}

/** How a culmination relates to the beam: in it or not, how far from its centre, and when. */
function BeamFacts({ culmination: entry, timeIso, tz }: BeamFactsProps) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const { culmination, crossing } = entry;
  const current = isInProgress(crossing, Date.parse(timeIso));
  const inBeam = crossesBeam(crossing);

  const status = (): string => {
    switch (crossing.kind) {
      case 'miss':
        return t('beam.misses');
      case 'stays':
        return t('beam.stays');
      case 'crossing':
        return current
          ? t('beam.current', { time: format.clockRelative(crossing.exit, timeIso, tz) })
          : t('beam.crosses');
    }
  };

  return (
    <dl className="detail__facts">
      <div>
        <dt>{t(CULMINATION_LABELS[culmination][current ? 'current' : 'next'])}</dt>
        <dd className={inBeam ? 'in-beam' : undefined}>{status()}</dd>
      </div>
      <div>
        <dt>{t('detail.beamOffset')}</dt>
        <dd className="num">{beamOffsetText(entry, i18n)}</dd>
      </div>
      <div>
        <dt>{t('detail.inBeam')}</dt>
        <dd className="num">
          <BeamInterval crossing={crossing} reference={timeIso} tz={tz} />
          {inBeam && entry.below_min_alt && <BeamNotes notes={[t('beam.belowLimit')]} />}
        </dd>
      </div>
    </dl>
  );
}

/**
 * The culmination to aim the dishes at: the next upper transit, or the next lower culmination while
 * the dishes point below the pole and the object is above the horizon there. It follows from where
 * the dishes point now, not from what was last worked out for the beam: that may be about a transit
 * that is over, or about another pointing.
 */
function aimFor(position: Position, pointing: PointingSettings, latDeg: number) {
  if (pointing.enabled && pointsBelowPole(pointing, latDeg) && position.lower_transit_alt_deg >= ELEVATION_MIN_DEG) {
    return { lower: true, altDeg: position.lower_transit_alt_deg, azDeg: position.lower_transit_az_deg };
  }
  return { lower: false, altDeg: position.transit_alt_deg, azDeg: position.transit_az_deg };
}

/** How the object relates to the beam, and a way to aim the dishes at it. */
function BeamStatus({ position, standing, pointing, latDeg, onPointingChange, timeIso, tz }: BeamStatusProps) {
  const { t, format } = useI18n();
  const { lower, altDeg, azDeg } = aimFor(position, pointing, latDeg);
  const reachable = altDeg >= ELEVATION_MIN_DEG;
  const exact = pointingFor({ altDeg, side: sideFromAzimuth(azDeg) }, pointing.beamWidthDeg);
  // The dishes are set in steps of 0.1°, so the target is the nearest step to the culmination.
  const target = { ...exact, elevationDeg: roundToPointingStep(exact.elevationDeg) };
  const centred =
    pointing.enabled && pointing.direction === target.direction && pointing.elevationDeg === target.elevationDeg;
  const aimable = reachable && !centred;
  const effect = {
    elevation: format.deg(target.elevationDeg, POINTING_DIGITS),
    width: format.deg(pointing.beamWidthDeg, POINTING_DIGITS),
  };

  const help = (): string => {
    if (!reachable) return t(isFixed(position.object) ? 'detail.neverRises' : 'detail.transitsBelowHorizon');
    if (centred) return t(lower ? 'detail.centredLower' : 'detail.centred');
    return t(`detail.${lower ? 'pointEffectLower' : 'pointEffect'}.${target.direction}`, effect);
  };

  return (
    <section className="detail__beam" aria-labelledby="detail-beam-heading">
      <h3 id="detail-beam-heading">{t('detail.pointing')}</h3>
      {pointing.enabled ? (
        <Answer
          standing={standing}
          skeleton={<RowsSkeleton rows={BEAM_FACTS} rowRem={BEAM_FACT_ROW_REM} />}
          failure={<p className="field__help">{t('status.beam.failed')}</p>}
        >
          {position.beam ? <BeamFacts culmination={position.beam.culmination} timeIso={timeIso} tz={tz} /> : undefined}
        </Answer>
      ) : (
        <p className="field__help">{t('detail.pointingOff')}</p>
      )}
      <button
        type="button"
        className="btn"
        // Not disabled: pressing it makes it so, and it would lose the focus.
        aria-disabled={!aimable}
        onClick={() => {
          if (aimable) onPointingChange({ ...target, enabled: true });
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
  /** How `position` stands to what the controls ask now, and what it says of the beam. */
  standing: Standing;
  beamStanding: Standing;
  pointing: PointingSettings;
  /** Sets the dish pointing. */
  onPointingChange: (next: PointingSettings) => void;
  /** The deletion of this object, when it is under way or failed. */
  deletion: Deletion | undefined;
  /** Deletes the object; asked for once the user has confirmed it. */
  onDelete: () => void;
  onClose: () => void;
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
  standing,
  beamStanding,
  pointing,
  onPointingChange,
  deletion,
  onDelete,
  onClose,
}: ObjectDetailProps) {
  const { t, format } = useI18n();
  const skyData = useSkyData();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // The panel takes the focus when it opens and gives it back when it closes. The page under it
  // stays where it was scrolled to.
  useEffect(() => {
    const previous = document.activeElement;
    headingRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  const trackParams = { ...observer, id: object.id, from: timeIso, hours: TRACK_HOURS, step_min: TRACK_STEP_MIN };
  // Only for another place is a track wrong; one that starts a little earlier says so on its axis.
  const trackSettings: Settings = { place: JSON.stringify(observer), plan: '', pointing: null };
  const track = useQuery(JSON.stringify(trackParams), trackSettings, (signal) => skyData.track(trackParams, signal));
  const trackStanding = standingOf(trackSettings, track);
  const trackError = failureNow(trackSettings, track);
  const trackData = track.answer?.data;
  const trackSlow = useSlow(track.loading);

  const deleting = deletion?.status === 'pending';

  const transitTime = position?.next_transit;
  const transitAlt = position?.transit_alt_deg;
  const transit = useMemo(
    () =>
      transitTime === undefined || transitAlt === undefined ? undefined : { time: transitTime, altDeg: transitAlt },
    [transitTime, transitAlt],
  );

  const windowLabel = format.windowLength(TRACK_HOURS);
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

      <Answer standing={standing} skeleton={null} failure={<p className="empty">{t('status.sky.unavailable')}</p>}>
        <div className="detail__place">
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
                  <dd className="num">
                    {format.transitPhrase(position.hour_angle_deg, timeIso, position.next_transit)}
                  </dd>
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
        </div>
      </Answer>

      {position && (
        <BeamStatus
          position={position}
          standing={beamStanding}
          pointing={pointing}
          latDeg={observer.lat}
          onPointingChange={onPointingChange}
          timeIso={timeIso}
          tz={tz}
        />
      )}

      <section className="detail__chart" aria-label={t('detail.chartRegion', { count: TRACK_HOURS })}>
        <h3>
          {t('detail.chartTitle', { window: windowLabel })}
          <WorkingMark slow={trackSlow} />
        </h3>
        <WorkingStatus text={trackSlow ? t(trackData ? 'status.track.updating' : 'status.track.working') : null} />
        <Answer
          standing={trackStanding}
          skeleton={<AltitudeChartSkeleton minAlt={minAlt} zoneName={zoneName} windowLabel={windowLabel} />}
          failure={
            trackError && <ErrorNotice title={t('status.track.failed')} error={trackError} onRetry={track.reload} />
          }
        >
          {trackData && (
            <AltitudeChart
              points={trackData.points}
              minAlt={minAlt}
              nowMs={nowMs}
              transit={transit}
              tz={tz}
              zoneName={zoneName}
              windowLabel={windowLabel}
              objectName={object.name}
            />
          )}
        </Answer>
        {trackStanding === 'current' && trackData && trackError && (
          <ErrorNotice
            title={t('status.track.updateFailed')}
            error={trackError}
            showing={t('status.track.showing', {
              time: t('format.timeInZone', {
                time: format.clockRelative(trackData.from, timeIso, tz),
                zone: zoneName,
              }),
            })}
            onRetry={track.reload}
          />
        )}
      </section>

      {object.source === 'custom' && (
        <section className="detail__danger" aria-label={t('detail.deleteRegion')}>
          {deletion?.status === 'error' && (
            <ErrorNotice title={t('detail.deleteFailed')} error={deletion.error} onRetry={onDelete} />
          )}
          {confirmingDelete || deleting ? (
            <div className="detail__confirm" role="group" aria-label={t('detail.deleteConfirm', { name: object.name })}>
              <span>{t('detail.deleteQuestion', { name: object.name })}</span>
              <button type="button" className="btn btn--danger" aria-disabled={deleting} onClick={onDelete}>
                {t(deleting ? 'detail.deleting' : 'detail.deleteYes')}
              </button>
              <button
                type="button"
                className="btn"
                aria-disabled={deleting}
                onClick={() => {
                  if (!deleting) setConfirmingDelete(false);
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

import { useMemo, useState } from 'react';
import type { ObjectKind, Observer, SkyObject } from './model/types';
import { OBJECT_KINDS } from './catalog/objectShape';
import { AddObjectForm } from './components/AddObjectForm';
import { Answer } from './components/Answer';
import { BeamHeadlines } from './components/BeamHeadlines';
import { ControlGroup } from './components/ControlGroup';
import { CustomObjectsPanel } from './components/CustomObjectsPanel';
import { ErrorNotice } from './components/ErrorNotice';
import { LiveDome } from './components/LiveDome';
import { NextTransits } from './components/NextTransits';
import { ObjectDetail } from './components/ObjectDetail';
import { ObjectTable, ObjectTableSkeleton } from './components/ObjectTable';
import { PassTimeline, PassTimelineSkeleton } from './components/PassTimeline';
import { PlanControls } from './components/PlanControls';
import type { TimeMode } from './components/PlanControls';
import { PlaybackBar } from './components/PlaybackBar';
import { PointingControl } from './components/PointingControl';
import { SettingsNotice } from './components/SettingsNotice';
import type { SettingSaves } from './components/SettingsNotice';
import { ShowControls } from './components/ShowControls';
import type { ObjectsPanel } from './components/ShowControls';
import { StorageNotice } from './components/StorageNotice';
import { TimelineCursor } from './components/TimelineCursor';
import { TopBar } from './components/TopBar';
import { TransitSchedule, TransitScheduleSkeleton } from './components/TransitSchedule';
import { WorkingMark, WorkingStatus } from './components/Working';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useDeletions } from './hooks/useDeletions';
import { useInStep } from './hooks/useInStep';
import { useNow } from './hooks/useNow';
import type { Clock } from './hooks/useNow';
import {
  browserFrames,
  browserPrefersReducedMotion,
  usePauseWhenHidden,
  usePlaybackValue,
  useSettledOffset,
} from './hooks/usePlayback';
import { useQuery } from './hooks/useQuery';
import { useSlow } from './hooks/useSlow';
import { useLanguage } from './i18n/context';
import { beamStandingOf, failureNow, standingOf, standingWithMarks } from './lib/answer';
import type { Settings } from './lib/answer';
import { countInBeam } from './lib/beamSchedule';
import type { WindowBeam } from './lib/beamSchedule';
import { MS_PER_HOUR } from './lib/duration';
import { USUAL_ROWS } from './lib/usualRows';
import { DEFAULT_FILTERS, filterByObject, reachingObjects } from './lib/filter';
import type { Filters } from './lib/filter';
import { toInstant } from './lib/format';
import type { TimeZoneMode } from './lib/format';
import { plannedAt } from './lib/planTime';
import type { PlannedTime } from './lib/planTime';
import { createPlaybackController } from './lib/playbackController';
import type { FrameScheduler } from './lib/playbackController';
import { appliedPointing, loadPointingSettings, savePointingSettings } from './lib/pointingStorage';
import type { PointingSettings } from './lib/pointingStorage';
import {
  LIVE_REFRESH_MS,
  MIN_ALT_DEFAULT,
  PASS_WINDOW_DEFAULT_HOURS,
  SETTLE_MS,
  SLIDER_DEBOUNCE_MS,
} from './lib/settings';
import { SAVED } from './lib/settingStorage';
import type { SaveResult } from './lib/settingStorage';
import { loadSiteOverride, saveSiteOverride } from './lib/siteStorage';
import type { SiteOverride } from './lib/siteStorage';
import { useSkyData } from './skyData/context';
import './App.css';

const systemClock: Clock = () => new Date();

/** Where the animation gets its frames from, and whether it may move smoothly. */
export interface Motion {
  frames: FrameScheduler;
  prefersReducedMotion: () => boolean;
}

const browserMotion: Motion = { frames: browserFrames, prefersReducedMotion: browserPrefersReducedMotion };

interface AppProps {
  /** Source of wall-clock time; replaced in tests. */
  clock?: Clock;
  /** Source of animation frames; replaced in tests. */
  motion?: Motion;
}

export function App({ clock = systemClock, motion = browserMotion }: AppProps) {
  const { i18n, choiceSaved } = useLanguage();
  const { t, rich, format, locale } = i18n;
  const skyData = useSkyData();
  const now = useNow(LIVE_REFRESH_MS, clock);

  const [siteOverride, setSiteOverride] = useState<SiteOverride | null>(loadSiteOverride);
  const [pointing, setPointing] = useState<PointingSettings>(loadPointingSettings);
  /** Whether the browser kept each setting; that of the language is known where it is chosen. */
  const [saves, setSaves] = useState<Omit<SettingSaves, 'language'>>({ site: SAVED, pointing: SAVED, theme: SAVED });
  /** With dish pointing on: also list the transits that miss the beam in the schedule. */
  const [showAllTransits, setShowAllTransits] = useState(false);
  const [minAlt, setMinAlt] = useState(MIN_ALT_DEFAULT);
  const [timeMode, setTimeMode] = useState<TimeMode>('live');
  const [fixedTime, setFixedTime] = useState<PlannedTime | null>(null);
  const [tz, setTz] = useState<TimeZoneMode>('local');
  const [windowHours, setWindowHours] = useState<number>(PASS_WINDOW_DEFAULT_HOURS);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [objectsPanel, setObjectsPanel] = useState<ObjectsPanel | null>(null);
  /** Bumped after the catalogue changes (object added, imported or deleted) to work everything out anew. */
  const [catalogueRevision, setCatalogueRevision] = useState(0);

  const [playback] = useState(() =>
    createPlaybackController({
      scheduler: motion.frames,
      windowMs: PASS_WINDOW_DEFAULT_HOURS * MS_PER_HOUR,
      prefersReducedMotion: motion.prefersReducedMotion,
    }),
  );
  usePauseWhenHidden(playback);
  /** The animation has left the start of the window, or is on its way. */
  const animating = usePlaybackValue(playback, (s) => s.playing || s.offsetMs > 0);
  const settledOffsetMs = useSettledOffset(playback, SETTLE_MS);

  // "Now" follows the clock, which would move the window from under a running animation. So
  // while the animation is away from the start, the clock time it started from is held; back
  // at the start, the page follows the clock again.
  const [heldNow, setHeldNow] = useState<Date | null>(null);
  const live = timeMode === 'live';
  const holding = live && animating;
  if (holding && heldNow === null) setHeldNow(now);
  if (!holding && heldNow !== null) setHeldNow(null);

  /** Start of the planned window. */
  const planned = (live ? null : fixedTime) ?? plannedAt((holding ? heldNow : null) ?? now, tz);
  const planTime = planned.instant;
  const planMs = planTime.getTime();
  const planIso = toInstant(planTime);
  /** The instant the lists and the table are worked out for: where the animation rests. */
  const timeIso = toInstant(new Date(planMs + settledOffsetMs));
  const nowMs = now.getTime();
  const localZoneName = format.zone('local', planTime);
  // Zone abbreviations belong to the instant they label (CET or CEST), so each section takes its
  // own from the time of the data it shows, which after a failed update is not the page's time.
  const zoneAt = (iso: string): string => format.zone(tz, new Date(iso));

  const { defaultSite } = skyData;
  const site: SiteOverride = siteOverride ?? {
    name: t('topBar.stationName'),
    lat: defaultSite.lat,
    lon: defaultSite.lon,
    elevationM: defaultSite.elevation_m,
  };
  const { lat, lon, elevationM } = site;
  // Depends on the place only, so renaming a site does not work anything out again.
  const observer = useMemo<Observer>(() => ({ lat, lon, elevation_m: elevationM }), [lat, lon, elevationM]);

  const debouncedMinAlt = useDebouncedValue(minAlt, SLIDER_DEBOUNCE_MS);
  const debouncedPointing = useDebouncedValue(pointing, SLIDER_DEBOUNCE_MS);
  /** Where the dishes point now, for what is drawn at once; null while the pointing is off. */
  const dishes = useMemo(() => appliedPointing(pointing), [pointing]);
  const conditions = {
    ...observer,
    min_alt: debouncedMinAlt,
    // The elevation comes from a slider and is waited for; switching the pointing on or off is not.
    pointing: appliedPointing(debouncedPointing.enabled === pointing.enabled ? debouncedPointing : pointing),
  };
  const skyParams = { ...conditions, time: timeIso };
  const passParams = { ...conditions, from: planIso, hours: windowHours };

  // The questions the controls ask as they stand, and those that are asked once a slider rests.
  const place = `${catalogueRevision}|${JSON.stringify(observer)}`;
  const start = live ? 'live' : planIso;
  const skyAsked: Settings = { place, plan: JSON.stringify([start, minAlt]), pointing: dishes };
  const passesAsked: Settings = { place, plan: JSON.stringify([start, minAlt, windowHours]), pointing: dishes };
  const skySettings: Settings = {
    place,
    plan: JSON.stringify([start, debouncedMinAlt]),
    pointing: conditions.pointing,
  };
  const passesSettings: Settings = {
    place,
    plan: JSON.stringify([start, debouncedMinAlt, windowHours]),
    pointing: conditions.pointing,
  };
  const skyQuery = useQuery(JSON.stringify([skySettings, skyParams]), skySettings, (signal) =>
    skyData.sky(skyParams, signal),
  );
  const passesQuery = useQuery(JSON.stringify([passesSettings, passParams]), passesSettings, (signal) =>
    skyData.passes(passParams, signal),
  );
  // One change of a setting usually asks for both; the page changes once, when both have ended. So
  // does the name the lists are printed under.
  const { skyAnswer, skyFailure, passesAnswer, passesFailure, siteLabel } = useInStep(
    {
      skyAnswer: skyQuery.answer,
      skyFailure: skyQuery.failure,
      passesAnswer: passesQuery.answer,
      passesFailure: passesQuery.failure,
      siteLabel: `${site.name} (${format.latLon(site.lat, site.lon)})`,
    },
    !skyQuery.loading && !passesQuery.loading,
  );
  const sky = { answer: skyAnswer, failure: skyFailure };
  const passes = { answer: passesAnswer, failure: passesFailure };
  const skyResult = skyAnswer?.data;
  const passesResult = passesAnswer?.data;
  const skyError = failureNow(skyAsked, sky);
  const passesError = failureNow(passesAsked, passes);
  const skyStanding = standingOf(skyAsked, sky);
  const skyBeamStanding = beamStandingOf(skyAsked, sky);
  const passesStanding = standingOf(passesAsked, passes);
  const passesBeamStanding = beamStandingOf(passesAsked, passes);
  // The dome moves the objects to the time of the animation and draws the minimum altitude itself, both
  // as the controls have them; only the objects of another place or catalogue are wrong there.
  const domeStanding = skyStanding === 'updating' && skyAnswer?.settings.place === place ? 'current' : skyStanding;
  const skySlow = useSlow(skyQuery.loading);
  const passesSlow = useSlow(passesQuery.loading);

  const positions = skyResult?.positions;
  const passList = passesResult?.passes;
  /** The same for every part of the page. */
  const reaching = useMemo(() => reachingObjects(positions, passList), [positions, passList]);
  // Filtered on the names in every language, then shown in the one in use.
  const visiblePositions = useMemo(
    () =>
      positions && filterByObject(positions, filters, reaching).map((p) => ({ ...p, object: i18n.object(p.object) })),
    [positions, filters, reaching, i18n],
  );
  const visiblePasses = useMemo(
    () => passList && filterByObject(passList, filters, reaching).map((p) => ({ ...p, object: i18n.object(p.object) })),
    [passList, filters, reaching, i18n],
  );
  // Read apart from the calculations, and every kind there is until then: the filters stay in place.
  const catalogue = useQuery(`${catalogueRevision}`, null, (signal) => skyData.objects(signal)).answer?.data;
  const kinds = useMemo<ObjectKind[]>(
    () =>
      [...(catalogue ? new Set(catalogue.map((object) => object.kind)) : OBJECT_KINDS)].sort((a, b) =>
        t(`kinds.${a}`).localeCompare(t(`kinds.${b}`), locale),
      ),
    [catalogue, t, locale],
  );

  const selectedPosition = positions?.find((p) => p.object.id === selectedId);
  const selectedObject: SkyObject | undefined =
    selectedPosition?.object ?? passList?.find((p) => p.object.id === selectedId)?.object;

  // Everything that moves the planned window puts the animation back at its start.
  const restartPlayback = (hours: number) => {
    playback.dispatch({ type: 'setWindow', windowMs: hours * MS_PER_HOUR });
  };
  const goLive = () => {
    restartPlayback(windowHours);
    setTimeMode('live');
  };
  const planFor = (time: PlannedTime) => {
    restartPlayback(windowHours);
    setFixedTime(time);
    setTimeMode('fixed');
  };
  const changeWindow = (hours: number) => {
    restartPlayback(hours);
    setWindowHours(hours);
  };
  const changeSite = (next: SiteOverride | null) => {
    restartPlayback(windowHours);
    const site = saveSiteOverride(next);
    setSaves((all) => ({ ...all, site }));
    setSiteOverride(next);
  };

  const changePointing = (next: PointingSettings) => {
    const pointing = savePointingSettings(next);
    setSaves((all) => ({ ...all, pointing }));
    setPointing(next);
  };
  const noteThemeSave = (theme: SaveResult) => {
    setSaves((all) => ({ ...all, theme }));
  };
  const beamFailed = passesBeamStanding === 'failed';
  // What the answer says of the beam, for the pointing it was worked out for.
  const passBeam = useMemo<WindowBeam | null>(() => {
    if (!pointing.enabled || !passesResult?.pointing || beamFailed) return null;
    return {
      pointing: passesResult.pointing,
      latDeg: passesResult.site.lat,
      culminations: filterByObject(passesResult.beam_culminations, filters, reaching).map((c) => ({
        ...c,
        object: i18n.object(c.object),
      })),
    };
  }, [pointing.enabled, passesResult, beamFailed, filters, reaching, i18n]);
  /** Only the beam could not be worked out: the passes themselves are there. */
  const onlyBeamFailed = beamFailed && passesStanding !== 'failed';

  /** The instant the lists are for. */
  const listsIso = skyResult?.time ?? timeIso;
  const skyZone = zoneAt(listsIso);
  const dataMinAlt = skyResult?.min_alt ?? minAlt;
  const windowLabel = format.windowLength(
    passesResult ? (Date.parse(passesResult.to) - Date.parse(passesResult.from)) / MS_PER_HOUR : windowHours,
  );
  /** The window the lists cover; before the first answer, the one that was asked for. */
  const fromIso = passesResult?.from ?? planIso;
  const endIso = passesResult?.to ?? new Date(planMs + windowHours * MS_PER_HOUR).toISOString();
  const endLabel = t('format.timeInZone', { time: format.dateTime(endIso, tz), zone: zoneAt(endIso) });
  const passZone = zoneAt(fromIso);
  /** Objects in the beam at some moment of the window; null while that is not known. */
  const beamCount = passBeam && countInBeam(passBeam.culminations);
  const slowText = (): string | null => {
    if (skySlow) return t(skyResult ? 'status.sky.updating' : 'status.sky.working');
    if (passesSlow) return t(passesResult ? 'status.passes.updating' : 'status.passes.working');
    return null;
  };

  const skyTitle = siteOverride === null ? t('sky.stationTitle') : t('sky.title', { site: siteOverride.name });
  const catalogueChanged = () => {
    setCatalogueRevision((r) => r + 1);
  };
  const deletions = useDeletions(
    (id) => skyData.deleteObject(id),
    (id) => {
      setSelectedId((selected) => (selected === id ? null : selected));
      catalogueChanged();
    },
  );
  const closeObjectsPanel = () => {
    setObjectsPanel(null);
  };

  return (
    <div className="app">
      <TopBar
        clock={clock}
        site={site}
        siteOverridden={siteOverride !== null}
        siteStored={saves.site.saved}
        onSiteSave={changeSite}
        onSiteReset={() => {
          changeSite(null);
        }}
        tz={tz}
        localZoneName={localZoneName}
        onTzChange={setTz}
        onThemeSave={noteThemeSave}
      />

      <WorkingStatus text={slowText()} />
      <StorageNotice revision={catalogueRevision} onChanged={catalogueChanged} />

      <div className="app__columns no-print">
        <div className="app__controls">
          <PlanControls
            timeMode={timeMode}
            time={planned}
            onLive={goLive}
            onFixedTime={planFor}
            windowHours={windowHours}
            onWindowChange={changeWindow}
            tz={tz}
            zoneName={zoneAt(planIso)}
          />
          <ControlGroup title={t('pointing.title')} beam>
            <PointingControl settings={pointing} onChange={changePointing} latDeg={site.lat} />
          </ControlGroup>
          <ShowControls
            minAlt={minAlt}
            onMinAltChange={setMinAlt}
            filters={filters}
            onFiltersChange={setFilters}
            kinds={kinds}
            dataMinAlt={dataMinAlt}
            counts={
              visiblePositions && positions ? { shown: visiblePositions.length, total: positions.length } : undefined
            }
            openPanel={objectsPanel}
            onPanelToggle={(panel) => {
              setObjectsPanel((open) => (open === panel ? null : panel));
            }}
          />
        </div>

        <main className="app__sky" aria-labelledby="sky-heading">
          <div className="app__sky-head">
            <h2 id="sky-heading" className="app__sky-title">
              <span title={skyTitle}>{skyTitle}</span>
              <WorkingMark slow={skySlow} />
            </h2>
            <Answer
              standing={standingWithMarks(skyStanding, passesBeamStanding)}
              skeleton={<p className="app__sky-summary">{'\u00a0'}</p>}
              failure={null}
            >
              {visiblePositions && (
                <p className="app__sky-summary num" data-testid="sky-summary">
                  <span>
                    {rich(
                      'sky.above',
                      {
                        up: visiblePositions.filter((p) => p.is_up).length,
                        total: visiblePositions.length,
                        limit: format.deg(dataMinAlt, 0),
                      },
                      { up: (text) => <strong>{text}</strong> },
                    )}
                  </span>
                  {beamCount !== null && (
                    <span>
                      {' \u00b7 '}
                      {rich(
                        'sky.crossBeam',
                        { count: beamCount, window: windowLabel },
                        { beam: (text) => <strong className="in-beam">{text}</strong> },
                      )}
                    </span>
                  )}
                </p>
              )}
            </Answer>
          </div>

          {objectsPanel === 'add' && (
            <AddObjectForm
              onCreated={(created) => {
                closeObjectsPanel();
                catalogueChanged();
                setSelectedId(created.id);
              }}
              onCancel={closeObjectsPanel}
            />
          )}
          {objectsPanel === 'transfer' && (
            <CustomObjectsPanel revision={catalogueRevision} onChanged={catalogueChanged} onClose={closeObjectsPanel} />
          )}

          <Answer
            standing={domeStanding}
            skeleton={null}
            failure={
              skyError && <ErrorNotice title={t('status.sky.failed')} error={skyError} onRetry={skyQuery.reload} />
            }
          >
            <LiveDome
              controller={playback}
              positions={visiblePositions}
              observer={observer}
              planMs={planMs}
              minAlt={minAlt}
              beam={dishes}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          </Answer>
          <PlaybackBar controller={playback} planMs={planMs} lonDeg={site.lon} tz={tz} />
        </main>

        <div className="app__beam">
          <BeamHeadlines
            state={{ standing: passesBeamStanding, slow: passesSlow }}
            beamFailed={onlyBeamFailed}
            passes={visiblePasses}
            beam={passBeam}
            timeIso={listsIso}
            end={endLabel}
            tz={tz}
            zoneName={passZone}
            onSelect={setSelectedId}
          />
          <NextTransits
            state={{ standing: standingWithMarks(skyStanding, skyBeamStanding), slow: skySlow }}
            positions={visiblePositions}
            timeIso={listsIso}
            minAlt={dataMinAlt}
            tz={tz}
            zoneName={skyZone}
            showBeam={dishes !== null && skyBeamStanding !== 'failed'}
            onSelect={setSelectedId}
          />
        </div>
      </div>

      <section className="app__section no-print" aria-labelledby="passes-heading">
        <div className="app__section-head">
          <h2 id="passes-heading" className="label">
            {t('timeline.title', { limit: format.deg(passesResult?.min_alt ?? minAlt, 0) })}
            <WorkingMark slow={passesSlow} />
          </h2>
          <p className="app__section-sub num">
            {t('timeline.range', {
              from: format.fullDateTime(fromIso, tz),
              to: format.fullDateTime(endIso, tz),
              zone: passZone,
            })}
          </p>
        </div>
        <Answer
          standing={standingWithMarks(passesStanding, passesBeamStanding)}
          skeleton={<PassTimelineSkeleton rows={USUAL_ROWS.timeline} beam={dishes !== null} />}
          failure={
            passesError && (
              <ErrorNotice title={t('status.passes.failed')} error={passesError} onRetry={passesQuery.reload} />
            )
          }
        >
          {passesResult && visiblePasses && (
            <PassTimeline
              from={passesResult.from}
              to={passesResult.to}
              passes={visiblePasses}
              nowMs={nowMs}
              tz={tz}
              beam={passBeam}
              selectedId={selectedId}
              onSelect={setSelectedId}
              cursor={<TimelineCursor controller={playback} />}
              onScrub={(fraction) => {
                playback.dispatch({ type: 'seek', offsetMs: fraction * windowHours * MS_PER_HOUR });
              }}
            />
          )}
        </Answer>
      </section>

      <section className="app__section no-print" aria-labelledby="objects-heading">
        <div className="app__section-head">
          <h2 id="objects-heading" className="label">
            {t('table.title')}
            <WorkingMark slow={skySlow} />
          </h2>
          <p className="app__section-sub num">
            {t('format.timeInZone', { time: format.fullDateTime(listsIso, tz), zone: skyZone })}
          </p>
        </div>
        <Answer
          standing={skyStanding}
          skeleton={<ObjectTableSkeleton rows={USUAL_ROWS.objects} aliased={USUAL_ROWS.aliased} />}
          failure={<p className="empty">{t('status.sky.unavailable')}</p>}
        >
          {visiblePositions && (
            <ObjectTable
              positions={visiblePositions}
              timeIso={listsIso}
              minAlt={dataMinAlt}
              tz={tz}
              zoneName={skyZone}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
        </Answer>
      </section>

      <section id="transit-schedule" className="app__section" aria-labelledby="schedule-heading">
        <h2 id="schedule-heading" className="label no-print">
          {t('schedule.title')}
          <WorkingMark slow={passesSlow} />
        </h2>
        <Answer
          standing={passesBeamStanding}
          skeleton={
            <TransitScheduleSkeleton
              rowsPerDay={dishes ? USUAL_ROWS.scheduleInBeam : USUAL_ROWS.schedule}
              from={fromIso}
              to={endIso}
              minAlt={minAlt}
              tz={tz}
              zoneName={passZone}
              siteLabel={siteLabel}
              beam={dishes && { pointing: dishes, latDeg: site.lat, culminations: [] }}
              showAll={showAllTransits}
            />
          }
          failure={<p className="empty">{t(onlyBeamFailed ? 'status.beam.failed' : 'status.passes.unavailable')}</p>}
        >
          {passesResult && visiblePasses && (
            <TransitSchedule
              passes={visiblePasses}
              from={passesResult.from}
              to={passesResult.to}
              nowMs={nowMs}
              minAlt={passesResult.min_alt}
              tz={tz}
              zoneName={passZone}
              siteLabel={siteLabel}
              beam={passBeam}
              showAll={showAllTransits}
              onShowAllChange={setShowAllTransits}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
        </Answer>
      </section>

      <div className="app__messages no-print">
        {skyError && skyResult && skyStanding !== 'failed' && (
          <ErrorNotice
            title={t('status.sky.updateFailed')}
            error={skyError}
            showing={t('status.sky.showing', {
              time: t('format.timeInZone', { time: format.dateTime(skyResult.time, tz), zone: skyZone }),
            })}
            onRetry={skyQuery.reload}
          />
        )}
        {passesError && passesResult && passesStanding !== 'failed' && (
          <ErrorNotice
            title={t('status.passes.updateFailed')}
            error={passesError}
            showing={t('status.passes.showing', {
              time: t('format.timeInZone', { time: format.dateTime(passesResult.from, tz), zone: passZone }),
            })}
            onRetry={passesQuery.reload}
          />
        )}
        <SettingsNotice saves={{ ...saves, language: choiceSaved }} />
      </div>

      {selectedObject && (
        <ObjectDetail
          // The question whether to delete is about one object.
          key={selectedObject.id}
          object={i18n.object(selectedObject)}
          position={selectedPosition}
          observer={observer}
          timeIso={listsIso}
          nowMs={nowMs}
          minAlt={dataMinAlt}
          tz={tz}
          zoneName={skyZone}
          standing={skyStanding}
          beamStanding={skyBeamStanding}
          pointing={pointing}
          onPointingChange={changePointing}
          onClose={() => {
            setSelectedId(null);
          }}
          deletion={deletions.of(selectedObject.id)}
          onDelete={() => {
            deletions.begin(selectedObject.id);
          }}
        />
      )}
    </div>
  );
}

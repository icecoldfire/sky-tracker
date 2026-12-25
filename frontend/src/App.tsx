import { useMemo, useState } from 'react';
import type { ObjectKind, Observer, SkyObject } from './model/types';
import { AddObjectForm } from './components/AddObjectForm';
import { BeamHeadlines } from './components/BeamHeadlines';
import { ControlGroup } from './components/ControlGroup';
import { CustomObjectsPanel } from './components/CustomObjectsPanel';
import { LiveDome } from './components/LiveDome';
import { NextTransits } from './components/NextTransits';
import { ObjectDetail } from './components/ObjectDetail';
import { ObjectTable } from './components/ObjectTable';
import { PassTimeline } from './components/PassTimeline';
import { PlanControls } from './components/PlanControls';
import type { TimeMode } from './components/PlanControls';
import { PlaybackBar } from './components/PlaybackBar';
import { PointingControl } from './components/PointingControl';
import { CalculationStatus } from './components/CalculationStatus';
import { ShowControls } from './components/ShowControls';
import type { ObjectsPanel } from './components/ShowControls';
import { StorageNotice } from './components/StorageNotice';
import type { SettingSaves } from './components/StorageNotice';
import { TimelineCursor } from './components/TimelineCursor';
import { TopBar } from './components/TopBar';
import { TransitSchedule } from './components/TransitSchedule';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useDeletions } from './hooks/useDeletions';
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
import { useLanguage } from './i18n/context';
import { beamAnswerFor, countInBeam } from './lib/beamSchedule';
import type { WindowBeam } from './lib/beamSchedule';
import { MS_PER_HOUR } from './lib/duration';
import { DEFAULT_FILTERS, filterCulminations, filterPasses, filterPositions } from './lib/filter';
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
  const zoneName = zoneAt(timeIso);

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
  // Answers stay usable across times, altitudes, pointings and windows (they say which they are for), but
  // not across sites or catalogue changes: those make older answers wrong, so they end the scope.
  const scope = `${catalogueRevision}|${JSON.stringify(observer)}`;
  const conditions = {
    ...observer,
    min_alt: debouncedMinAlt,
    // The elevation comes from a slider and is waited for; switching the pointing on or off is not.
    pointing: appliedPointing(debouncedPointing.enabled === pointing.enabled ? debouncedPointing : pointing),
  };
  const skyParams = { ...conditions, time: timeIso };
  const sky = useQuery(`${scope}|${JSON.stringify(skyParams)}`, scope, (signal) => skyData.sky(skyParams, signal));
  const passParams = { ...conditions, from: planIso, hours: windowHours };
  const passes = useQuery(`${scope}|${JSON.stringify(passParams)}`, scope, (signal) =>
    skyData.passes(passParams, signal),
  );

  const positions = sky.data?.positions;
  // Filtered on the names in every language, then shown in the one in use.
  const visiblePositions = useMemo(
    () => filterPositions(positions ?? [], filters).map((p) => ({ ...p, object: i18n.object(p.object) })),
    [positions, filters, i18n],
  );
  const passList = passes.data?.passes;
  const visiblePasses = useMemo(
    () => filterPasses(passList ?? [], filters).map((p) => ({ ...p, object: i18n.object(p.object) })),
    [passList, filters, i18n],
  );
  const kinds = useMemo<ObjectKind[]>(
    () =>
      [...new Set((positions ?? []).map((p) => p.object.kind))].sort((a, b) =>
        t(`kinds.${a}`).localeCompare(t(`kinds.${b}`), locale),
      ),
    [positions, t, locale],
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
  // What an answer says of the beam is shown only when it is about the dishes as they point now.
  const passData = passes.data;
  const passBeamAnswer = beamAnswerFor(dishes, passData?.pointing, passes.error !== undefined);
  const skyBeamAnswer = beamAnswerFor(dishes, sky.data?.pointing, sky.error !== undefined);
  const passBeam = useMemo<WindowBeam | null>(() => {
    if (dishes === null || passData === undefined) return null;
    const culminations =
      passBeamAnswer === 'current' ? filterCulminations(passData.beam_culminations, positions ?? [], filters) : [];
    return {
      pointing: dishes,
      latDeg: passData.site.lat,
      answer: passBeamAnswer,
      culminations: culminations.map((c) => ({ ...c, object: i18n.object(c.object) })),
    };
  }, [dishes, passData, passBeamAnswer, positions, filters, i18n]);

  const skyZone = sky.data ? zoneAt(sky.data.time) : zoneName;
  const passZone = passes.data ? zoneAt(passes.data.from) : zoneName;
  const dataMinAlt = sky.data?.min_alt ?? debouncedMinAlt;
  const windowLabel = format.windowLength(windowHours);
  /** Objects in the beam at some moment of the window; null while that is not known. */
  const beamCount = passBeam?.answer === 'current' ? countInBeam(passBeam.culminations) : null;

  const siteLabel = `${site.name} (${format.latLon(site.lat, site.lon)})`;
  const catalogueChanged = () => {
    setCatalogueRevision((r) => r + 1);
  };
  const deletions = useDeletions((id) => skyData.deleteObject(id), (id) => {
    setSelectedId((selected) => (selected === id ? null : selected));
    catalogueChanged();
  });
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

      <StorageNotice
        saves={{ ...saves, language: choiceSaved }}
        revision={catalogueRevision}
        onChanged={catalogueChanged}
      />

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
            counts={sky.data ? { shown: visiblePositions.length, total: sky.data.positions.length } : undefined}
            openPanel={objectsPanel}
            onPanelToggle={(panel) => {
              setObjectsPanel((open) => (open === panel ? null : panel));
            }}
          />
        </div>

        <main className="app__sky" aria-labelledby="sky-heading">
          <div className="app__sky-head">
            <h2 id="sky-heading" className="app__sky-title">
              {siteOverride === null ? t('sky.stationTitle') : t('sky.title', { site: siteOverride.name })}
            </h2>
            {sky.data && (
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

          <CalculationStatus
            what="sky"
            loading={sky.loading}
            hasData={sky.data !== undefined}
            error={sky.error}
            showing={
              sky.stale && sky.data
                ? t('format.timeInZone', { time: format.dateTime(sky.data.time, tz), zone: skyZone })
                : undefined
            }
            onRetry={sky.reload}
          />

          {sky.data && (
            <>
              <LiveDome
                controller={playback}
                positions={visiblePositions}
                observer={observer}
                planMs={planMs}
                minAlt={dataMinAlt}
                beam={dishes}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
              <PlaybackBar controller={playback} planMs={planMs} lonDeg={site.lon} tz={tz} />
            </>
          )}
        </main>

        <div className="app__beam">
          {passes.data && (
            <BeamHeadlines
              passes={visiblePasses}
              beam={passBeam}
              timeIso={timeIso}
              windowLabel={windowLabel}
              tz={tz}
              zoneName={passZone}
              onSelect={setSelectedId}
            />
          )}
          {sky.data && (
            <NextTransits
              positions={visiblePositions}
              timeIso={sky.data.time}
              minAlt={dataMinAlt}
              tz={tz}
              zoneName={skyZone}
              showBeam={dishes !== null && skyBeamAnswer === 'current'}
              onSelect={setSelectedId}
            />
          )}
        </div>
      </div>

      <section className="app__section no-print" aria-labelledby="passes-heading">
        <div className="app__section-head">
          <h2 id="passes-heading" className="label">
            {t('timeline.title', { limit: format.deg(passes.data?.min_alt ?? debouncedMinAlt, 0) })}
          </h2>
          {passes.data && (
            <p className="app__section-sub num">
              {t('timeline.range', {
                from: format.fullDateTime(passes.data.from, tz),
                to: format.fullDateTime(passes.data.to, tz),
                zone: passZone,
              })}
            </p>
          )}
        </div>
        <CalculationStatus
          what="passes"
          loading={passes.loading}
          hasData={passes.data !== undefined}
          error={passes.error}
          showing={
            passes.stale && passes.data
              ? t('format.timeInZone', { time: format.dateTime(passes.data.from, tz), zone: passZone })
              : undefined
          }
          onRetry={passes.reload}
        />
        {passes.data && (
          <PassTimeline
            from={passes.data.from}
            to={passes.data.to}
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
      </section>

      {sky.data && (
        <section className="app__section no-print" aria-labelledby="objects-heading">
          <div className="app__section-head">
            <h2 id="objects-heading" className="label">
              {t('table.title')}
            </h2>
            <p className="app__section-sub num">
              {t('format.timeInZone', { time: format.fullDateTime(sky.data.time, tz), zone: skyZone })}
            </p>
          </div>
          <ObjectTable
            positions={visiblePositions}
            timeIso={sky.data.time}
            minAlt={dataMinAlt}
            tz={tz}
            zoneName={skyZone}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </section>
      )}

      {passes.data && (
        <section id="transit-schedule" className="app__section" aria-labelledby="schedule-heading">
          <h2 id="schedule-heading" className="label no-print">
            {t('schedule.title')}
          </h2>
          <TransitSchedule
            passes={visiblePasses}
            from={passes.data.from}
            to={passes.data.to}
            nowMs={nowMs}
            minAlt={passes.data.min_alt}
            tz={tz}
            zoneName={passZone}
            siteLabel={siteLabel}
            beam={passBeam}
            showAll={showAllTransits}
            onShowAllChange={setShowAllTransits}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </section>
      )}

      {selectedObject && (
        <ObjectDetail
          // The question whether to delete is about one object.
          key={selectedObject.id}
          object={i18n.object(selectedObject)}
          position={selectedPosition}
          observer={observer}
          timeIso={timeIso}
          nowMs={nowMs}
          minAlt={dataMinAlt}
          tz={tz}
          zoneName={zoneName}
          beamAnswer={skyBeamAnswer}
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

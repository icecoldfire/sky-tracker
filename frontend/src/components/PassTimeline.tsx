import { useMemo } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { HOURS_PER_DAY } from '../astro/time';
import type { BeamCrossing, Pass, Transit } from '../model/types';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { beamNotes, crossingText, passSpanText } from '../i18n/phrases';
import { buildBeamSchedule, crossesBeam, isInProgress } from '../lib/beamSchedule';
import type { BeamScheduleEntry, WindowBeam } from '../lib/beamSchedule';
import { MS_PER_MINUTE } from '../lib/duration';
import type { TimeZoneMode } from '../lib/format';
import {
  axisTicks,
  buildTimelineRows,
  clamp01,
  intervalWithin,
  passGeometry,
  tickStepHours,
  timeToFraction,
} from '../lib/timeline';
import type { AxisTick } from '../lib/timeline';
import './PassTimeline.css';

const FALLBACK_SCALE_WIDTH = 640;
/** Room one axis label needs, in CSS pixels. */
const PIXELS_PER_TICK = 72;
const MIN_TICKS = 2;
const PERCENT = 100;
/** Decimals kept in percentage positions; enough for sub-pixel accuracy on wide screens. */
const PERCENT_DIGITS = 3;

function percent(fraction: number): string {
  return `${(fraction * PERCENT).toFixed(PERCENT_DIGITS)}%`;
}

/** Where a time in the beam sits in the window, as fractions of it; null when it is outside. */
function beamSpan(crossing: BeamCrossing, fromMs: number, toMs: number): { left: number; width: number } | null {
  if (crossing.kind === 'miss') return null;
  if (crossing.kind === 'stays') return { left: 0, width: 1 };
  return intervalWithin(Date.parse(crossing.entry), Date.parse(crossing.exit), fromMs, toMs);
}

/** The class of a time in the beam: with a pointed end where the crossing goes on beyond the window. */
function beamSpanClass({ crossing, starts_before_window, ends_after_window, pass }: BeamScheduleEntry): string {
  const clipped = crossing.kind === 'crossing';
  return [
    'beam-span',
    pass === null ? 'beam-span--alone' : '',
    clipped && starts_before_window ? 'beam-span--open-start' : '',
    clipped && ends_after_window ? 'beam-span--open-end' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function culminationText(
  { transit, culmination }: BeamScheduleEntry,
  clock: (iso: string) => string,
  i18n: I18n,
): string {
  return i18n.t(culmination === 'upper' ? 'timeline.transitAt' : 'timeline.lowerCulminationAt', {
    time: clock(transit.time),
    altitude: i18n.format.deg(transit.alt_deg),
  });
}

/** The time in the beam with the remarks on it: "in the beam 17:30 – 18:09, began before the window". */
function inBeamText(entry: BeamScheduleEntry, clock: (iso: string) => string, i18n: I18n): string {
  const interval = crossingText(entry.crossing, clock, i18n) ?? '';
  const text = entry.crossing.kind === 'stays' ? interval : i18n.t('timeline.inBeam', { interval });
  return [text, ...beamNotes(entry, i18n)].join(', ');
}

/** Whether an instant is on the time scale. */
const isWithin = ({ time }: Transit, fromMs: number, toMs: number): boolean => {
  const timeMs = Date.parse(time);
  return timeMs >= fromMs && timeMs <= toMs;
};

function passDescription(
  pass: Pass,
  culminations: readonly BeamScheduleEntry[],
  clock: (iso: string) => string,
  i18n: I18n,
): string {
  const { t, format } = i18n;
  const upper = pass.transits.map(({ time, alt_deg }) =>
    t('timeline.transitAt', { time: clock(time), altitude: format.deg(alt_deg) }),
  );
  const lower = culminations
    .filter(
      ({ culmination, transit }) =>
        culmination === 'lower' && isWithin(transit, Date.parse(pass.start), Date.parse(pass.end)),
    )
    .map((entry) => culminationText(entry, clock, i18n));
  const transits =
    upper.length === 0
      ? [t('timeline.noTransit', { altitude: format.deg(pass.max_alt_deg) }), ...lower]
      : [...upper, ...lower];
  const inBeam = culminations
    .filter(({ crossing }) => crossesBeam(crossing))
    .map((entry) => inBeamText(entry, clock, i18n));
  return t('timeline.description', {
    name: pass.object.name,
    span: passSpanText(pass, clock, i18n),
    details: [transits.join(', '), ...inBeam].join('; '),
  });
}

/** What is drawn on the track of one object, with the texts that say the same. */
interface Track {
  bars: { pass: Pass; description: string }[];
  /** The times in the beam; `description` is null where that of the bar covers it. */
  spans: { entry: BeamScheduleEntry; left: number; width: number; description: string | null }[];
  /** The culminations inside the window. */
  ticks: { time: string; left: number; inBeam: boolean }[];
}

function trackOf(
  passes: readonly Pass[],
  culminations: readonly BeamScheduleEntry[],
  [fromMs, toMs]: readonly [number, number],
  clock: (iso: string) => string,
  i18n: I18n,
): Track {
  const crossings = culminations.filter(({ crossing }) => crossesBeam(crossing));
  const spans = crossings.flatMap((entry) => {
    const span = beamSpan(entry.crossing, fromMs, toMs);
    if (span === null) return [];
    const description =
      entry.pass === null
        ? i18n.t('timeline.beamOnly', {
            name: entry.object.name,
            details: `${culminationText(entry, clock, i18n)}; ${inBeamText(entry, clock, i18n)}`,
          })
        : null;
    return [{ entry, ...span, description }];
  });
  const times = new Set(
    [
      ...passes.flatMap((pass) => pass.transits),
      ...culminations
        .filter(({ culmination, crossing }) => culmination === 'lower' || crossesBeam(crossing))
        .map(({ transit }) => transit)
        .filter((transit) => isWithin(transit, fromMs, toMs)),
    ].map(({ time }) => time),
  );
  return {
    bars: passes.map((pass) => ({
      pass,
      description: passDescription(
        pass,
        culminations.filter((entry) => entry.pass === pass),
        clock,
        i18n,
      ),
    })),
    spans,
    ticks: [...times].map((time) => ({
      time,
      left: timeToFraction(Date.parse(time), fromMs, toMs),
      inBeam: crossings.some(({ crossing }) => crossing.kind === 'stays' || isInProgress(crossing, Date.parse(time))),
    })),
  };
}

interface TimelineFootProps {
  /** The dish pointing is on. */
  beam: boolean;
  cursor: boolean;
  canScrub: boolean;
}

/** What stands under the rows: the line for the details of a row, and the key to the signs. */
function TimelineFoot({ beam, cursor, canScrub }: TimelineFootProps) {
  const { t } = useI18n();
  return (
    <>
      <p className="timeline__detail-hint" aria-hidden="true">
        {t('timeline.hint')}
      </p>

      <p className="timeline__legend">
        <span className="timeline__legend-item">
          <span className="bar bar--sample" aria-hidden="true">
            <span className="transit-tick transit-tick--sample" />
          </span>
          {t('timeline.legendBar')}
        </span>
        <span className="timeline__legend-item">
          <span className="bar bar--sample bar--open-end" aria-hidden="true" />
          {t('timeline.legendOpen')}
        </span>
        {cursor && (
          <span className="timeline__legend-item">
            <span className="timeline__cursor timeline__cursor--sample" aria-hidden="true" />
            {t(canScrub ? 'timeline.legendCursorDrag' : 'timeline.legendCursor')}
          </span>
        )}
        {/* Its room is there while the pointing is off as well. */}
        <span className={`timeline__legend-item${beam ? '' : ' timeline__legend-item--away'}`}>
          <span className="bar bar--sample" aria-hidden="true">
            <span className="beam-span beam-span--sample" />
          </span>
          {t('timeline.legendBeam')}
        </span>
      </p>
    </>
  );
}

/** The timeline without anything on it, with its axis, `rows` empty rows and its key. */
export function PassTimelineSkeleton({ rows, beam }: { rows: number; beam: boolean }) {
  const { t } = useI18n();
  return (
    <div className="timeline" aria-hidden="true">
      <div className="timeline__axis">
        <span className="timeline__corner">{t('timeline.object')}</span>
        <div className="timeline__scale" />
      </div>
      <ul className="timeline__rows">
        {Array.from({ length: rows }, (_, row) => (
          <li key={row} className="timeline__row">
            <span />
            <div className="timeline__track" />
          </li>
        ))}
      </ul>
      <TimelineFoot beam={beam} cursor canScrub />
    </div>
  );
}

/** The primary (usually left) mouse button, as a bit of `PointerEvent.buttons`. */
const PRIMARY_BUTTON = 1;

interface PassTimelineProps {
  /** Bounds of the window the passes were worked out for (ISO). */
  from: string;
  to: string;
  passes: readonly Pass[];
  /** Current wall-clock time; the "now" line is drawn when it falls inside the window. */
  nowMs: number;
  tz: TimeZoneMode;
  /** Dish pointing when it is on: the time in the beam is marked, also where that is below the minimum altitude. */
  beam: WindowBeam | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Drawn across all rows, over the time scale: the cursor of the animated time. */
  cursor?: ReactNode;
  /**
   * Called with a position in the window, 0..1, while the pointer is pressed on the time axis or
   * dragged along it: a shortcut for the scrubber of the playback bar.
   */
  onScrub?: (fraction: number) => void;
}

export function PassTimeline({
  from,
  to,
  passes,
  nowMs,
  tz,
  beam,
  selectedId,
  onSelect,
  cursor,
  onScrub,
}: PassTimelineProps) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  const rows = useMemo(() => {
    const culminations = beam?.culminations ?? [];
    const schedule = buildBeamSchedule(passes, culminations);
    return buildTimelineRows(passes, culminations).map((row) => ({
      ...row,
      culminations: schedule.filter(({ object }) => object.id === row.object.id),
    }));
  }, [passes, beam]);
  const [scaleRef, scaleWidth] = useElementWidth(FALLBACK_SCALE_WIDTH);
  const maxTicks = Math.max(MIN_TICKS, Math.floor(scaleWidth / PIXELS_PER_TICK));
  const ticks = useMemo(
    () =>
      axisTicks(fromMs, toMs, tz, maxTicks).map((tick) => ({
        ...tick,
        left: percent(timeToFraction(tick.timeMs, fromMs, toMs)),
      })),
    [fromMs, toMs, tz, maxTicks],
  );
  // Day-or-longer steps are labelled with the date, shorter ones with the clock time; a tick on
  // midnight always shows the date so that day changes stand out.
  const dayTicks = tickStepHours(toMs - fromMs, maxTicks) >= HOURS_PER_DAY;
  const tickLabel = ({ timeMs, dayStart }: AxisTick): string =>
    dayTicks || dayStart ? format.day(timeMs, tz) : format.clockRelative(new Date(timeMs).toISOString(), from, tz);

  const clock = (iso: string): string => format.clockRelative(iso, from, tz);

  const nowFraction = timeToFraction(nowMs, fromMs, toMs);
  // The window usually starts "now"; allow a minute of slack so the line does not flicker out.
  const slack = MS_PER_MINUTE / Math.max(toMs - fromMs, MS_PER_MINUTE);
  const showNow = nowFraction >= -slack && nowFraction <= 1;
  const nowLeft = percent(Math.max(0, nowFraction));

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    if (onScrub === undefined || (e.buttons & PRIMARY_BUTTON) === 0) return;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    if (width > 0) onScrub(clamp01((e.clientX - left) / width));
  };

  if (rows.length === 0) {
    return <p className="empty">{t('timeline.empty')}</p>;
  }

  return (
    <div className="timeline">
      <div className="timeline__axis" aria-hidden="true">
        <span className="timeline__corner">{t('timeline.object')}</span>
        <div
          className={`timeline__scale${onScrub ? ' timeline__scale--scrub' : ''}`}
          data-testid="timeline-scale"
          ref={scaleRef}
          onPointerDown={scrub}
          onPointerMove={scrub}
        >
          {ticks.map((tick) => (
            <span
              key={tick.timeMs}
              className={`timeline__tick-label num${tick.dayStart ? ' timeline__tick-label--day' : ''}`}
              style={{ left: tick.left }}
            >
              {tickLabel(tick)}
            </span>
          ))}
          {showNow && (
            <span className="timeline__now-label" style={{ left: nowLeft }}>
              {t('timeline.now')}
            </span>
          )}
        </div>
      </div>

      <ul className="timeline__rows">
        {cursor !== undefined && (
          <li className="timeline__overlay" aria-hidden="true">
            {cursor}
          </li>
        )}
        {rows.map((row) => {
          const selected = row.object.id === selectedId;
          const track = trackOf(row.passes, row.culminations, [fromMs, toMs], clock, i18n);
          const descriptions = [...track.bars, ...track.spans].flatMap(({ description }) => description ?? []);
          return (
            <li key={row.object.id} className={`timeline__row${selected ? ' timeline__row--selected' : ''}`}>
              <button
                type="button"
                className="timeline__label"
                aria-pressed={selected}
                onClick={() => {
                  onSelect(row.object.id);
                }}
              >
                {row.object.name}
              </button>
              <div className="timeline__track">
                {ticks.map((tick) => (
                  <span
                    key={tick.timeMs}
                    className={`timeline__grid${tick.dayStart ? ' timeline__grid--day' : ''}`}
                    style={{ left: tick.left }}
                  />
                ))}
                {track.bars.map(({ pass, description }) => {
                  const geometry = passGeometry(pass, fromMs, toMs);
                  const classes = [
                    'bar',
                    pass.starts_before_window ? 'bar--open-start' : '',
                    pass.ends_after_window ? 'bar--open-end' : '',
                  ];
                  return (
                    <div
                      key={pass.start}
                      className={classes.filter(Boolean).join(' ')}
                      role="img"
                      aria-label={description}
                      title={description}
                      style={{ left: percent(geometry.left), width: percent(geometry.width) }}
                    />
                  );
                })}
                {track.spans.map(({ entry, left, width, description }) => (
                  <span
                    key={entry.transit.time}
                    className={beamSpanClass(entry)}
                    data-testid="beam-interval"
                    style={{ left: percent(left), width: percent(width) }}
                    {...(description === null ? {} : { role: 'img', 'aria-label': description, title: description })}
                  />
                ))}
                {track.ticks.map(({ time, left, inBeam }) => (
                  <span
                    key={time}
                    className={`transit-tick${inBeam ? ' transit-tick--in-beam' : ''}`}
                    data-testid="transit-tick"
                    style={{ left: percent(left) }}
                  />
                ))}
                {showNow && <span className="timeline__now" data-testid="now-line" style={{ left: nowLeft }} />}
              </div>
              {/* Shown in the detail line under the chart while the row is pointed at or focused
                  (CSS); a visible copy of the bars' accessible names, so hidden from assistive tech. */}
              <p className="timeline__row-detail num" aria-hidden="true">
                {descriptions.join(' ')}
              </p>
            </li>
          );
        })}
      </ul>

      <TimelineFoot beam={beam !== null} cursor={cursor !== undefined} canScrub={onScrub !== undefined} />
    </div>
  );
}

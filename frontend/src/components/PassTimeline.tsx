import { useMemo } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { HOURS_PER_DAY } from '../astro/time';
import type { Pass, Transit } from '../model/types';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { crossingText, passSpanText } from '../i18n/phrases';
import type { BeamCrossing } from '../lib/beam';
import { crossesBeam, passCulminations } from '../lib/beamSchedule';
import type { Beam } from '../lib/beamSchedule';
import { MS_PER_MINUTE } from '../lib/duration';
import type { TimeZoneMode } from '../lib/format';
import {
  axisTicks,
  clamp01,
  buildTimelineRows,
  buildTransitSchedule,
  intervalWithin,
  passGeometry,
  tickStepHours,
  timeToFraction,
} from '../lib/timeline';
import type { AxisTick, ScheduleEntry } from '../lib/timeline';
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

/** Where the beam crossing of one transit sits on its pass's bar, as fractions of the bar. */
function beamSpan(crossing: BeamCrossing, pass: Pass): { left: number; width: number } | null {
  if (crossing.kind === 'miss') return null;
  if (crossing.kind === 'stays') return { left: 0, width: 1 };
  return intervalWithin(crossing.entryMs, crossing.exitMs, Date.parse(pass.start), Date.parse(pass.end));
}

/** Where a culmination sits on its pass's bar, 0..1. */
function transitFraction(transit: Transit, pass: Pass): number {
  return clamp01(timeToFraction(Date.parse(transit.time), Date.parse(pass.start), Date.parse(pass.end)));
}

/** One culmination of a pass that is marked on its bar; `crossing` is null without a beam. */
type Mark = ScheduleEntry & { crossing: BeamCrossing | null };

function marksOf(pass: Pass, beam: Beam | null): Mark[] {
  if (beam !== null) return passCulminations(pass, beam);
  return buildTransitSchedule([pass]).map((entry) => ({ ...entry, crossing: null }));
}

function passDescription(pass: Pass, marks: readonly Mark[], from: string, tz: TimeZoneMode, i18n: I18n): string {
  const { t, format } = i18n;
  const clock = (iso: string): string => format.clockRelative(iso, from, tz);
  const culminations = marks.map(({ transit, culmination }) =>
    t(culmination === 'upper' ? 'timeline.transitAt' : 'timeline.lowerCulminationAt', {
      time: clock(transit.time),
      altitude: format.deg(transit.alt_deg),
    }),
  );
  if (pass.transits.length === 0) {
    culminations.unshift(t('timeline.noTransit', { altitude: format.deg(pass.max_alt_deg) }));
  }
  const inBeam = marks.flatMap(({ crossing }) => {
    if (crossing === null) return [];
    const text = crossingText(crossing, (ms) => clock(new Date(ms).toISOString()), i18n);
    if (text === null) return [];
    return [crossing.kind === 'stays' ? text : t('timeline.inBeam', { interval: text })];
  });
  return t('timeline.description', {
    name: pass.object.name,
    span: passSpanText(pass, clock, i18n),
    details: [culminations.join(', '), ...inBeam].join('; '),
  });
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
  /** Dish pointing when it is on: the in-beam interval is marked on each bar that crosses it. */
  beam: Beam | null;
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
  const rows = useMemo(() => buildTimelineRows(passes), [passes]);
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
          const described = row.passes.map((pass) => {
            const marks = marksOf(pass, beam);
            return { pass, marks, description: passDescription(pass, marks, from, tz, i18n) };
          });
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
                {described.map(({ pass, marks, description }) => {
                  const geometry = passGeometry(pass, fromMs, toMs);
                  const classes = [
                    'bar',
                    pass.starts_before_window ? 'bar--open-start' : '',
                    pass.ends_after_window ? 'bar--open-end' : '',
                    marks.some(({ crossing }) => crossing !== null && crossesBeam(crossing)) ? 'bar--in-beam' : '',
                  ];
                  return (
                    <div
                      key={pass.start}
                      className={classes.filter(Boolean).join(' ')}
                      role="img"
                      aria-label={description}
                      title={description}
                      style={{ left: percent(geometry.left), width: percent(geometry.width) }}
                    >
                      {marks.map(({ transit, crossing }) => {
                        const span = crossing && beamSpan(crossing, pass);
                        return (
                          span && (
                            <span
                              key={transit.time}
                              className="bar__beam"
                              data-testid="beam-interval"
                              style={{ left: percent(span.left), width: percent(span.width) }}
                            />
                          )
                        );
                      })}
                      {marks.map(({ transit }) => (
                        <span
                          key={transit.time}
                          className="bar__transit"
                          data-testid="transit-tick"
                          style={{ left: percent(transitFraction(transit, pass)) }}
                        />
                      ))}
                    </div>
                  );
                })}
                {showNow && <span className="timeline__now" data-testid="now-line" style={{ left: nowLeft }} />}
              </div>
              {/* Shown in the detail line under the chart while the row is pointed at or focused
                  (CSS); a visible copy of the bars' accessible names, so hidden from assistive tech. */}
              <p className="timeline__row-detail num" aria-hidden="true">
                {described.map((d) => d.description).join(' ')}
              </p>
            </li>
          );
        })}
      </ul>

      <p className="timeline__detail-hint" aria-hidden="true">
        {t('timeline.hint')}
      </p>

      <p className="timeline__legend">
        <span className="timeline__legend-item">
          <span className="bar bar--sample" aria-hidden="true">
            <span className="bar__transit bar__transit--sample" />
          </span>
          {t('timeline.legendBar')}
        </span>
        <span className="timeline__legend-item">
          <span className="bar bar--sample bar--open-end" aria-hidden="true" />
          {t('timeline.legendOpen')}
        </span>
        {beam && (
          <span className="timeline__legend-item">
            <span className="bar bar--sample" aria-hidden="true">
              <span className="bar__beam bar__beam--sample" />
            </span>
            {t('timeline.legendBeam')}
          </span>
        )}
        {cursor !== undefined && (
          <span className="timeline__legend-item">
            <span className="timeline__cursor timeline__cursor--sample" aria-hidden="true" />
            {t(onScrub === undefined ? 'timeline.legendCursor' : 'timeline.legendCursorDrag')}
          </span>
        )}
      </p>
    </div>
  );
}

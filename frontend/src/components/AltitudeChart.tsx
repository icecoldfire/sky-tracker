import { useId, useMemo } from 'react';
import type { TrackPoint } from '../model/types';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n/context';
import { areaPath, indexOfMax, linePath, linearScale } from '../lib/chart';
import { formatClock } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { axisTicks } from '../lib/timeline';
import './AltitudeChart.css';

const HEIGHT = 230;
const FALLBACK_WIDTH = 420;
const MARGIN = { top: 26, right: 14, bottom: 26, left: 38 } as const;
/** Where the transit marker is this far across the plot, its label goes to the left of it. */
const LABEL_EDGE_FRACTION = 0.8;
/** Altitude range drawn; the curve is clipped below ALT_MIN. */
const ALT_MIN = -30;
const ALT_MAX = 90;
const ALT_GRID = [-30, 0, 30, 60, 90] as const;
const PIXELS_PER_TIME_TICK = 70;
const TICK_LENGTH = 4;
const AXIS_LABEL_GAP = 6;
const TIME_LABEL_OFFSET = 16;
const TRANSIT_DOT_RADIUS = 3.5;
const TRANSIT_LABEL_OFFSET = 7;
const MIN_ALT_LABEL_OFFSET = 4;
const NOW_LABEL_OFFSET = { x: 4, y: 7 } as const;
const MIN_TIME_TICKS = 2;

interface AltitudeChartProps {
  points: readonly TrackPoint[];
  minAlt: number;
  /** Current wall-clock time; marked when inside the charted range. */
  nowMs: number;
  /** Exact upper transit from the sky calculation, used for the marker when it falls inside the track. */
  transit: { time: string; altDeg: number } | undefined;
  tz: TimeZoneMode;
  zoneName: string;
  /** Length of the charted time, e.g. "24 h". */
  windowLabel: string;
  objectName: string;
}

type CaptionProps = Pick<AltitudeChartProps, 'minAlt' | 'zoneName' | 'windowLabel'>;

function Caption({ minAlt, zoneName, windowLabel }: CaptionProps) {
  const { t, format } = useI18n();
  return (
    <p className="alt-chart__caption">
      {t('chart.caption', { window: windowLabel, zone: zoneName, limit: format.deg(minAlt, 0) })}
    </p>
  );
}

/** As high as the chart, for as long as there is no track. */
export function AltitudeChartSkeleton(caption: CaptionProps) {
  return (
    <div className="alt-chart" aria-hidden="true">
      <div className="alt-chart__blank" style={{ height: HEIGHT }} />
      <Caption {...caption} />
    </div>
  );
}

export function AltitudeChart({
  points,
  minAlt,
  nowMs,
  transit,
  tz,
  zoneName,
  windowLabel,
  objectName,
}: AltitudeChartProps) {
  const { t, format } = useI18n();
  const [ref, width] = useElementWidth(FALLBACK_WIDTH);
  const clipId = useId();

  const first = points[0];
  const last = points[points.length - 1];
  const fromMs = first ? Date.parse(first.time) : 0;
  const toMs = last ? Date.parse(last.time) : 0;

  const plot = useMemo(() => {
    const x = linearScale(fromMs, toMs, MARGIN.left, width - MARGIN.right);
    const y = linearScale(ALT_MIN, ALT_MAX, HEIGHT - MARGIN.bottom, MARGIN.top);
    const xy = points.map((p) => ({ x: x(Date.parse(p.time)), y: y(Math.max(p.alt_deg, ALT_MIN)) }));
    // Marker: the exact transit when it is inside the track, else the highest sampled point.
    const transitMs = transit ? Date.parse(transit.time) : Number.NaN;
    if (transit && transitMs >= fromMs && transitMs <= toMs) {
      const peak = { time: transit.time, alt_deg: transit.altDeg };
      return { x, y, xy, peak, peakXY: { x: x(transitMs), y: y(Math.max(transit.altDeg, ALT_MIN)) } };
    }
    const peakIndex = indexOfMax(points.map((p) => p.alt_deg));
    return { x, y, xy, peak: points[peakIndex], peakXY: xy[peakIndex] };
  }, [points, fromMs, toMs, width, transit]);

  const { x, y, xy, peak, peakXY } = plot;
  if (!first || !last || peak === undefined || peakXY === undefined) {
    return <p className="empty">{t('chart.empty')}</p>;
  }

  const plotLeft = MARGIN.left;
  const plotRight = width - MARGIN.right;
  const plotBottom = HEIGHT - MARGIN.bottom;
  const maxTicks = Math.max(MIN_TIME_TICKS, Math.floor((plotRight - plotLeft) / PIXELS_PER_TIME_TICK));
  const ticks = axisTicks(fromMs, toMs, tz, maxTicks);
  const nowVisible = nowMs >= fromMs && nowMs <= toMs;
  const peakNearRightEdge = peakXY.x > plotLeft + (plotRight - plotLeft) * LABEL_EDGE_FRACTION;

  const summary = t(peak.alt_deg >= minAlt ? 'chart.summary' : 'chart.summaryLow', {
    name: objectName,
    from: formatClock(first.time, tz),
    to: formatClock(last.time, tz),
    zone: zoneName,
    altitude: format.deg(peak.alt_deg),
    time: formatClock(peak.time, tz),
    limit: format.deg(minAlt, 0),
  });

  return (
    <div className="alt-chart" ref={ref}>
      <svg className="alt-chart__svg" width={width} height={HEIGHT} role="img" aria-label={summary}>
        <defs>
          <clipPath id={clipId}>
            <rect
              x={plotLeft}
              y={MARGIN.top}
              width={Math.max(0, plotRight - plotLeft)}
              height={Math.max(0, y(minAlt) - MARGIN.top)}
            />
          </clipPath>
        </defs>

        {ALT_GRID.map((alt) => (
          <g key={alt}>
            <line
              className={alt === 0 ? 'alt-chart__horizon' : 'alt-chart__grid'}
              x1={plotLeft}
              x2={plotRight}
              y1={y(alt)}
              y2={y(alt)}
            />
            <text
              className="alt-chart__axis-label"
              x={plotLeft - AXIS_LABEL_GAP}
              y={y(alt)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {format.deg(alt, 0)}
            </text>
          </g>
        ))}

        {ticks.map(({ timeMs }) => (
          <g key={timeMs}>
            <line
              className="alt-chart__tick"
              x1={x(timeMs)}
              x2={x(timeMs)}
              y1={plotBottom}
              y2={plotBottom + TICK_LENGTH}
            />
            <text
              className="alt-chart__axis-label"
              x={x(timeMs)}
              y={plotBottom + TIME_LABEL_OFFSET}
              textAnchor="middle"
            >
              {format.clockRelative(new Date(timeMs).toISOString(), first.time, tz)}
            </text>
          </g>
        ))}

        <path className="alt-chart__area" d={areaPath(xy, plotBottom)} clipPath={`url(#${clipId})`} />
        <line className="alt-chart__min-alt" x1={plotLeft} x2={plotRight} y1={y(minAlt)} y2={y(minAlt)} />
        <text className="alt-chart__min-label" x={plotRight} y={y(minAlt) - MIN_ALT_LABEL_OFFSET} textAnchor="end">
          {t('chart.minimum', { limit: format.deg(minAlt, 0) })}
        </text>
        <path className="alt-chart__line" d={linePath(xy)} />

        {nowVisible && (
          <g data-testid="chart-now">
            <line className="alt-chart__now" x1={x(nowMs)} x2={x(nowMs)} y1={MARGIN.top} y2={plotBottom} />
            <text
              className="alt-chart__now-label"
              x={x(nowMs) + NOW_LABEL_OFFSET.x}
              y={MARGIN.top + NOW_LABEL_OFFSET.y}
            >
              {t('chart.now')}
            </text>
          </g>
        )}

        <g data-testid="chart-transit">
          <line className="alt-chart__transit" x1={peakXY.x} x2={peakXY.x} y1={peakXY.y} y2={plotBottom} />
          <circle className="alt-chart__transit-dot" cx={peakXY.x} cy={peakXY.y} r={TRANSIT_DOT_RADIUS} />
          <text
            className="alt-chart__transit-label"
            x={peakXY.x + (peakNearRightEdge ? -TRANSIT_LABEL_OFFSET : TRANSIT_LABEL_OFFSET)}
            y={peakXY.y - TRANSIT_LABEL_OFFSET}
            textAnchor={peakNearRightEdge ? 'end' : 'start'}
          >
            {formatClock(peak.time, tz)} · {format.deg(peak.alt_deg)}
          </text>
        </g>
      </svg>
      <Caption minAlt={minAlt} zoneName={zoneName} windowLabel={windowLabel} />
    </div>
  );
}

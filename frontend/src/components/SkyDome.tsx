import { useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Position } from '../model/types';
import { toRadians } from '../astro/angles';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { pointingAzimuth } from '../astro/pointing';
import { isDirectionInBeam } from '../lib/beam';
import type { Pointing } from '../astro/pointing';
import { altAzToXY, altToRadius, placeLabels, skyCircleOutline, textRect } from '../lib/dome';
import type { LabelInput, LabelOptions, PlacedLabel, Rect, TextAnchor } from '../lib/dome';
import { shortName } from '../lib/filter';
import { KindGlyph, KindIcon } from './KindGlyph';
import './SkyDome.css';

// All geometry is in SVG user units; the dome radius is 100 and the SVG scales to its container.
const RADIUS = 100;
/** Half the viewBox: the dome plus room for the cardinal letters. */
const VIEW_HALF = 122;
const VIEW_SIZE = VIEW_HALF * 2;
const PERCENT = 100;
/** Decimals kept in marker transforms. */
const COORD_DIGITS = 2;
const ALTITUDE_RINGS = [30, 60] as const;
/** Bearing (from the top, towards the left) along which ring labels sit, clear of the meridian. */
const RING_LABEL_BEARING_DEG = 35;
const RING_LABEL_ANGLE = toRadians(RING_LABEL_BEARING_DEG);
const RING_LABEL_GAP = 1.5;
const CARDINAL_GAP = 6;
const CARDINAL_BASELINE_SHIFT = 4;
const CARDINAL_SOUTH_DROP = 15;
const MERIDIAN_LABEL_INSET = { x: 3, y: 5 } as const;
const ZENITH_DOT_RADIUS = 1.4;
const GLYPH_RADIUS = 3.6;
const GLYPH_STROKE = 1;
const HIT_RADIUS = 9;
const SELECTION_RADIUS = 8;
// Font sizes in user units; they mirror SkyDome.css.
const LABEL_FONT_SIZE = 7;
const CAPTION_FONT_SIZE = 6;
const CARDINAL_FONT_SIZE = 9;
const LABEL_GAP = 7.5;
const MARKER_CLEARANCE = 4.5;
/** Points in the polygon that outlines the beam. */
const BEAM_OUTLINE_STEPS = 48;
const BEAM_CAPTION_GAP = 2.5;
/** Drop of the caption's baseline below the beam centre, so the text is centred on it. */
const BEAM_CAPTION_BASELINE_SHIFT = 2;
/** Kind used for the marker samples in the legend. */
const LEGEND_SAMPLE_KIND = 'radio_galaxy';
const VIEW_BOUNDS: Rect = { x0: -VIEW_HALF, y0: -VIEW_HALF, x1: VIEW_HALF, y1: VIEW_HALF };

/** A fixed caption of the dome itself; object labels keep out of its box. */
interface Caption {
  key: string;
  className: string;
  x: number;
  y: number;
  anchor: TextAnchor;
  text: string;
  fontSize: number;
}

const RING_LABEL_X = Math.sin(RING_LABEL_ANGLE);
const RING_LABEL_Y = Math.cos(RING_LABEL_ANGLE);

const cardinal = (key: string, text: string, x: number, y: number, anchor: TextAnchor): Caption => ({
  key,
  className: 'dome__cardinal',
  x,
  y,
  anchor,
  text,
  fontSize: CARDINAL_FONT_SIZE,
});

/** The captions that are always there: altitude rings, the meridian and the points of the compass. */
const fixedCaptions = ({ t, format }: I18n): Caption[] => [
  ...ALTITUDE_RINGS.map((alt): Caption => {
    const r = altToRadius(alt, RADIUS);
    return {
      key: `ring-${alt}`,
      className: 'dome__ring-label',
      x: -r * RING_LABEL_X - RING_LABEL_GAP,
      y: -r * RING_LABEL_Y - RING_LABEL_GAP,
      anchor: 'end',
      text: format.deg(alt, 0),
      fontSize: CAPTION_FONT_SIZE,
    };
  }),
  {
    key: 'meridian',
    className: 'dome__meridian-label',
    x: MERIDIAN_LABEL_INSET.x,
    y: RADIUS - MERIDIAN_LABEL_INSET.y,
    anchor: 'start',
    text: t('dome.meridian'),
    fontSize: CAPTION_FONT_SIZE,
  },
  cardinal('north', t('compass.n'), 0, -RADIUS - CARDINAL_GAP, 'middle'),
  cardinal('south', t('compass.s'), 0, RADIUS + CARDINAL_SOUTH_DROP, 'middle'),
  cardinal('east', t('compass.e'), -RADIUS - CARDINAL_GAP, CARDINAL_BASELINE_SHIFT, 'end'),
  cardinal('west', t('compass.w'), RADIUS + CARDINAL_GAP, CARDINAL_BASELINE_SHIFT, 'start'),
];

/** Caption of the dashed minimum-altitude ring; none at 0°, where the ring is the horizon. */
function minAltCaption(minAlt: number, { t, format }: I18n): Caption | null {
  if (minAlt <= 0) return null;
  const r = altToRadius(minAlt, RADIUS);
  return {
    key: 'min-alt',
    className: 'dome__ring-label dome__ring-label--min',
    x: r * RING_LABEL_X + RING_LABEL_GAP,
    y: -r * RING_LABEL_Y - RING_LABEL_GAP,
    anchor: 'start',
    text: t('dome.minimum', { limit: format.deg(minAlt, 0) }),
    fontSize: CAPTION_FONT_SIZE,
  };
}

/** Share of the radius, measured up from the centre, beyond which a tooltip flips. */
const TOOLTIP_FLIP_FRACTION = 0.35;
/** Markers above this line get their tooltip below them so it stays inside the dome box. */
const TOOLTIP_FLIP_Y = -RADIUS * TOOLTIP_FLIP_FRACTION;

/** Coordinate for a transform attribute; avoids printing "-0.00" for tiny negative values. */
function coordinate(value: number): string {
  const text = value.toFixed(COORD_DIGITS);
  return text === '-0.00' ? '0.00' : text;
}

function toPercent(value: number): string {
  return `${((value + VIEW_HALF) / VIEW_SIZE) * PERCENT}%`;
}

interface Marker {
  position: Position;
  x: number;
  y: number;
  label: string;
}

/** Where a label sits, relative to the marker it belongs to. */
interface LabelOffset {
  dx: number;
  dy: number;
  anchor: TextAnchor;
}

type LabelLayout = Omit<LabelOptions, 'previous'>;

interface Placement {
  inputs: readonly LabelInput[];
  layout: LabelLayout;
  labels: ReadonlyMap<string, PlacedLabel>;
}

/**
 * The labels placed for `inputs`. When the inputs or the layout change, every label first tries
 * the side of its marker it had before, so that a moving sky does not make the labels jump.
 * Both arguments must keep their identity between renders that change nothing.
 */
function usePlacedLabels(inputs: readonly LabelInput[], layout: LabelLayout): ReadonlyMap<string, PlacedLabel> {
  const [placement, setPlacement] = useState<Placement>(() => ({
    inputs,
    layout,
    labels: placeLabels(inputs, layout),
  }));
  if (placement.inputs === inputs && placement.layout === layout) return placement.labels;
  const previous = new Map([...placement.labels].map(([id, label]) => [id, label.slot]));
  const labels = placeLabels(inputs, { ...layout, previous });
  setPlacement({ inputs, layout, labels });
  return labels;
}

interface DomeMarkerProps {
  marker: Marker;
  label: LabelOffset | undefined;
  selected: boolean;
  inBeam: boolean;
  /** The element that adds to the name of the marker, while the tooltip is there. */
  describedBy: string | undefined;
  onSelect: (id: string) => void;
  onHoverChange: (id: string, hovered: boolean) => void;
  onFocusChange: (id: string, focused: boolean) => void;
}

function DomeMarker({
  marker,
  label,
  selected,
  inBeam,
  describedBy,
  onSelect,
  onHoverChange,
  onFocusChange,
}: DomeMarkerProps) {
  const { t, format } = useI18n();
  const { position, x, y } = marker;
  const { object } = position;
  const classes = [
    'dome__marker',
    selected ? 'dome__marker--selected' : '',
    position.is_up ? '' : 'dome__marker--low',
    inBeam ? 'dome__marker--in-beam' : '',
  ];

  const description = position.is_up
    ? inBeam
      ? 'dome.markerInBeam'
      : 'dome.marker'
    : inBeam
      ? 'dome.markerLowInBeam'
      : 'dome.markerLow';

  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(object.id);
    }
  };

  return (
    <g
      className={classes.filter(Boolean).join(' ')}
      transform={`translate(${coordinate(x)} ${coordinate(y)})`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={t(description, {
        name: object.name,
        kind: t(`kinds.${object.kind}`),
        altitude: format.deg(position.alt_deg),
        azimuth: format.deg(position.az_deg),
      })}
      aria-describedby={describedBy}
      onClick={() => {
        onSelect(object.id);
      }}
      onKeyDown={onKeyDown}
      onMouseEnter={() => {
        onHoverChange(object.id, true);
      }}
      onMouseLeave={() => {
        onHoverChange(object.id, false);
      }}
      onFocus={() => {
        onFocusChange(object.id, true);
      }}
      onBlur={() => {
        onFocusChange(object.id, false);
      }}
    >
      <circle className="dome__hit" r={HIT_RADIUS} />
      {selected && <circle className="dome__selection" r={SELECTION_RADIUS} />}
      <KindGlyph kind={object.kind} r={GLYPH_RADIUS} filled={position.is_up} strokeWidth={GLYPH_STROKE} />
      {label && (
        <text className="dome__label" x={label.dx} y={label.dy} textAnchor={label.anchor}>
          {marker.label}
        </text>
      )}
    </g>
  );
}

interface SkyDomeProps {
  /** Positions to plot; anything at or below the horizon is skipped. Undefined while they are not known. */
  positions: readonly Position[] | undefined;
  /**
   * The positions the labels are placed for, when that is not `positions`: during an animation
   * the markers move every frame while the labels are placed anew only a few times a second,
   * and travel with their markers in between.
   */
  labelPositions?: readonly Position[] | undefined;
  minAlt: number;
  /** Instant of the positions (ISO), for the "transit in ..." tooltip line. */
  timeIso: string;
  /** Dish pointing when it is on: the beam is drawn at its place on the meridian. */
  beam: Pointing | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Outline of the beam on the dome and the caption next to it. */
function beamShape(beam: Pointing, captionText: string): { points: string; caption: Caption } {
  const outline = skyCircleOutline(
    beam.elevationDeg,
    pointingAzimuth(beam),
    beam.beamWidthDeg / 2,
    RADIUS,
    BEAM_OUTLINE_STEPS,
  );
  const centre = altAzToXY(beam.elevationDeg, pointingAzimuth(beam), RADIUS);
  const rightEdge = Math.max(...outline.map((p) => p.x));
  return {
    points: outline.map((p) => `${coordinate(p.x)},${coordinate(p.y)}`).join(' '),
    caption: {
      key: 'beam',
      className: 'dome__beam-label',
      x: rightEdge + BEAM_CAPTION_GAP,
      y: centre.y + BEAM_CAPTION_BASELINE_SHIFT,
      anchor: 'start',
      text: captionText,
      fontSize: CAPTION_FONT_SIZE,
    },
  };
}

function markersOf(positions: readonly Position[]): Marker[] {
  return positions
    .filter((p) => p.alt_deg > 0)
    .map((p) => ({ position: p, ...altAzToXY(p.alt_deg, p.az_deg, RADIUS), label: shortName(p.object) }));
}

/** The id after `id` has gained or lost the pointer or the focus; another one that has it keeps it. */
const nextId = (current: string | null, id: string, gained: boolean): string | null =>
  gained ? id : current === id ? null : current;

/**
 * Which marker has its tooltip shown: the one under the pointer, or else the one with the focus.
 * Escape hides the tooltip, until the pointer or the focus comes to a marker again.
 */
function useTooltip() {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const activeId = hoveredId ?? focusedId;
  const shown = activeId !== null;

  useEffect(() => {
    if (!shown) return;
    // On the document, because the focus may be anywhere while the pointer is on a marker.
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setHoveredId(null);
      setFocusedId(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [shown]);

  return {
    activeId,
    onHoverChange: (id: string, hovered: boolean) => {
      setHoveredId((current) => nextId(current, id, hovered));
    },
    onFocusChange: (id: string, focused: boolean) => {
      setFocusedId((current) => nextId(current, id, focused));
    },
  };
}

const NOTHING: readonly Position[] = [];

export function SkyDome({ positions, labelPositions, minAlt, timeIso, beam, selectedId, onSelect }: SkyDomeProps) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const transitLineId = useId();
  const { activeId, onHoverChange, onFocusChange } = useTooltip();

  const markers = useMemo(() => markersOf(positions ?? NOTHING), [positions]);
  const beamOutline = useMemo(() => (beam ? beamShape(beam, t('dome.beam')) : null), [beam, t]);
  const captions = useMemo(() => {
    const extra = [minAltCaption(minAlt, i18n), beamOutline?.caption].filter((c) => c !== null && c !== undefined);
    return [...fixedCaptions(i18n), ...extra];
  }, [minAlt, beamOutline, i18n]);

  const labelBasis = labelPositions ?? positions ?? NOTHING;
  const labelInputs = useMemo<LabelInput[]>(
    () =>
      markersOf(labelBasis).map((m) => ({
        id: m.position.object.id,
        x: m.x,
        y: m.y,
        text: m.label,
        altDeg: m.position.alt_deg,
        isUp: m.position.is_up,
      })),
    [labelBasis],
  );
  const labelLayout = useMemo<LabelLayout>(
    () => ({
      fontSize: LABEL_FONT_SIZE,
      gap: LABEL_GAP,
      markerClearance: MARKER_CLEARANCE,
      selectedId,
      reserved: captions.map((c) => textRect(c.x, c.y, c.anchor, c.text, c.fontSize)),
      bounds: VIEW_BOUNDS,
    }),
    [captions, selectedId],
  );
  const placed = usePlacedLabels(labelInputs, labelLayout);
  const labels = useMemo(() => {
    const offsets = new Map<string, LabelOffset>();
    for (const input of labelInputs) {
      const label = placed.get(input.id);
      if (label) offsets.set(input.id, { dx: label.x - input.x, dy: label.y - input.y, anchor: label.anchor });
    }
    return offsets;
  }, [labelInputs, placed]);

  const active = markers.find((m) => m.position.object.id === activeId);
  const minAltRadius = altToRadius(minAlt, RADIUS);

  return (
    <div className="dome">
      <svg
        className="dome__svg"
        viewBox={`${-VIEW_HALF} ${-VIEW_HALF} ${VIEW_SIZE} ${VIEW_SIZE}`}
        role="group"
        aria-label={t('dome.name', { count: markers.length })}
      >
        <circle className="dome__sky" r={RADIUS} />
        {ALTITUDE_RINGS.map((alt) => (
          <circle key={alt} className="dome__ring" r={altToRadius(alt, RADIUS)} />
        ))}
        <line className="dome__axis" x1={-RADIUS} y1={0} x2={RADIUS} y2={0} />
        {minAlt > 0 && <circle className="dome__min-alt" data-testid="dome-min-alt" r={minAltRadius} />}
        <circle className="dome__horizon" r={RADIUS} />
        <line className="dome__meridian" x1={0} y1={-RADIUS} x2={0} y2={RADIUS} />
        <circle className="dome__zenith" r={ZENITH_DOT_RADIUS} />
        {beamOutline && <polygon className="dome__beam" data-testid="dome-beam" points={beamOutline.points} />}
        {captions.map((c) => (
          <text key={c.key} className={c.className} x={c.x} y={c.y} textAnchor={c.anchor}>
            {c.text}
          </text>
        ))}

        {markers.map((m) => (
          <DomeMarker
            key={m.position.object.id}
            marker={m}
            label={labels.get(m.position.object.id)}
            selected={m.position.object.id === selectedId}
            inBeam={beam !== null && isDirectionInBeam(m.position.alt_deg, m.position.az_deg, beam)}
            onSelect={onSelect}
            // The rest of the tooltip is in the name of the marker already.
            describedBy={m.position.object.id === activeId ? transitLineId : undefined}
            onHoverChange={onHoverChange}
            onFocusChange={onFocusChange}
          />
        ))}
      </svg>
      {positions !== undefined && markers.length === 0 && <p className="dome__empty">{t('dome.empty')}</p>}

      {active && (
        // Reaches up to the marker, so that the pointer can move onto the tooltip without losing it.
        <div
          className={`dome__tooltip-area dome__tooltip-area--${active.y < TOOLTIP_FLIP_Y ? 'below' : 'above'}`}
          role="presentation"
          style={{ left: toPercent(active.x), top: toPercent(active.y) }}
          onMouseEnter={() => {
            onHoverChange(active.position.object.id, true);
          }}
          onMouseLeave={() => {
            onHoverChange(active.position.object.id, false);
          }}
        >
          <div className="dome__tooltip" role="tooltip">
            <strong>{active.position.object.name}</strong>
            <span>{t(`kinds.${active.position.object.kind}`)}</span>
            <span className="num">
              {t('dome.place', {
                altitude: format.deg(active.position.alt_deg),
                azimuth: format.deg(active.position.az_deg),
                compass: format.compass(active.position.az_deg),
              })}
            </span>
            <span id={transitLineId} className="num">
              {t('dome.transitAt', {
                transit: format.transitPhrase(active.position.hour_angle_deg, timeIso, active.position.next_transit),
                altitude: format.deg(active.position.transit_alt_deg),
              })}
            </span>
            {!active.position.is_up && <span>{t('dome.belowLimit')}</span>}
          </div>
        </div>
      )}

      <ul className="dome__legend">
        <li>
          <KindIcon kind={LEGEND_SAMPLE_KIND} />
          {t('dome.legendFilled')}
        </li>
        <li>
          <KindIcon kind={LEGEND_SAMPLE_KIND} filled={false} />
          {t('dome.legendOutlined')}
        </li>
        {/* Its room is there while the pointing is off as well. */}
        <li className={beam ? undefined : 'dome__legend-item--away'}>
          <span className="dome__legend-beam" aria-hidden="true" />
          {t('dome.legendBeam', { width: format.deg(beam?.beamWidthDeg ?? 0) })}
        </li>
      </ul>
    </div>
  );
}

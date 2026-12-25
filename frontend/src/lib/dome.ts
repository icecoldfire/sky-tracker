// Sky-dome projection: zenith at the centre, horizon on the outer ring (equidistant in altitude),
// north up and EAST ON THE LEFT, i.e. the view you get lying on your back looking up.

import { clampUnit, toDegrees, toRadians } from '../astro/angles';
import { ZENITH_ALT_DEG } from '../astro/coords';

interface Point {
  x: number;
  y: number;
}

/** Distance from the centre for an altitude; clamped to the dome (alt 90 → 0, alt ≤ 0 → radius). */
export function altToRadius(altDeg: number, radius: number): number {
  const clamped = Math.min(ZENITH_ALT_DEG, Math.max(0, altDeg));
  return ((ZENITH_ALT_DEG - clamped) / ZENITH_ALT_DEG) * radius;
}

/**
 * Alt/az → SVG coordinates relative to the zenith (y grows downwards).
 * az 0 (N) → up, az 90 (E) → left, az 180 (S) → down, az 270 (W) → right.
 */
export function altAzToXY(altDeg: number, azDeg: number, radius: number): Point {
  const r = altToRadius(altDeg, radius);
  const az = toRadians(azDeg);
  // "+ 0" normalises negative zero.
  return { x: -r * Math.sin(az) + 0, y: -r * Math.cos(az) + 0 };
}

const FULL_TURN_RAD = 2 * Math.PI;

/**
 * Outline of a small circle on the sky (all directions `radiusDeg` away from the centre at
 * `centerAltDeg`/`centerAzDeg`), projected onto the dome as a closed polygon of `steps` points.
 * The projection is not conformal, so the outline is only a true circle at the zenith; towards the
 * horizon it widens sideways, as the same patch of sky does on the dome. Parts below the horizon
 * are drawn on the horizon ring.
 */
export function skyCircleOutline(
  centerAltDeg: number,
  centerAzDeg: number,
  radiusDeg: number,
  radius: number,
  steps: number,
): Point[] {
  const alt0 = toRadians(centerAltDeg);
  const az0 = toRadians(centerAzDeg);
  const d = toRadians(radiusDeg);
  const outline: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const bearing = (FULL_TURN_RAD * i) / steps;
    // Destination on the sphere after going the distance d from the centre along `bearing`.
    const sinAlt = Math.sin(alt0) * Math.cos(d) + Math.cos(alt0) * Math.sin(d) * Math.cos(bearing);
    const alt = Math.asin(clampUnit(sinAlt));
    const az =
      az0 + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(alt0), Math.cos(d) - Math.sin(alt0) * sinAlt);
    outline.push(altAzToXY(toDegrees(alt), toDegrees(az), radius));
  }
  return outline;
}

// ---- Label placement ----

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type TextAnchor = 'start' | 'end' | 'middle';

// Text cannot be measured outside a browser, so its size is estimated from the font size. The
// factors below are in em and were calibrated against a semi-bold UI sans-serif (Segoe UI, Inter),
// rounded up a little: an estimate that is too wide costs a label, one too narrow an overlap.
const WIDE_GLYPHS = 'MWm@';
const NARROW_GLYPHS = " .,:;'|!()ijlI1ftr-\u00b0";
const GLYPH_ADVANCE_EM = { wide: 1, upper: 0.68, normal: 0.57, narrow: 0.36 } as const;
/** Height of the box a line of text is given, above and below its baseline, in em. */
const BOX_ABOVE_BASELINE_EM = 0.9;
const BOX_BELOW_BASELINE_EM = 0.3;
/** Height of capitals and digits, in em: how far a label drops to sit just below a point. */
const CAP_HEIGHT_EM = 0.75;
/** Baseline shift, in em, that centres capitals and digits vertically on a point. */
const MIDLINE_SHIFT_EM = 0.3;

function glyphAdvanceEm(glyph: string): number {
  if (WIDE_GLYPHS.includes(glyph)) return GLYPH_ADVANCE_EM.wide;
  if (NARROW_GLYPHS.includes(glyph)) return GLYPH_ADVANCE_EM.narrow;
  return glyph !== glyph.toLowerCase() || glyph === '+' ? GLYPH_ADVANCE_EM.upper : GLYPH_ADVANCE_EM.normal;
}

/** Estimated width of a line of text at the given font size. */
export function textWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const glyph of text) em += glyphAdvanceEm(glyph);
  return em * fontSize;
}

/** A diagonal placement moves the label by this share of the gap along each axis (45°). */
const DIAGONAL_SHARE = Math.SQRT1_2;

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x0 >= outer.x0 && inner.x1 <= outer.x1 && inner.y0 >= outer.y0 && inner.y1 <= outer.y1;

/** Bounding box of a line of SVG text whose anchor point is (x, y) on the baseline. */
export function textRect(x: number, y: number, anchor: TextAnchor, text: string, fontSize: number): Rect {
  const width = textWidth(text, fontSize);
  const x0 = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
  return {
    x0,
    y0: y - fontSize * BOX_ABOVE_BASELINE_EM,
    x1: x0 + width,
    y1: y + fontSize * BOX_BELOW_BASELINE_EM,
  };
}

export interface LabelInput {
  id: string;
  x: number;
  y: number;
  text: string;
  altDeg: number;
  /** At or above the minimum altitude. */
  isUp: boolean;
}

/** Where a label sits relative to its marker. */
type LabelSlot = 'right' | 'left' | 'above' | 'below' | 'upperRight' | 'upperLeft' | 'lowerRight' | 'lowerLeft';

export interface PlacedLabel {
  x: number;
  y: number;
  anchor: TextAnchor;
  slot: LabelSlot;
}

export interface LabelOptions {
  /** Font size of the labels, user units. */
  fontSize: number;
  /** Distance between marker centre and label. */
  gap: number;
  /** Half the side of the square around each marker that labels of other objects keep clear. */
  markerClearance: number;
  /** The selected object's label is placed before all others. */
  selectedId: string | null;
  /** Areas labels must stay out of: ring, cardinal and meridian captions. */
  reserved: readonly Rect[];
  /** Labels must lie completely inside this box (the visible drawing area). */
  bounds: Rect;
  /**
   * Where each label sat the last time, by object id. A label keeps its side of the marker for
   * as long as that side is free, so that labels do not jump about while the sky moves.
   */
  previous?: ReadonlyMap<string, LabelSlot>;
}

/**
 * Order in which labels claim space: the selected object, then objects at or above the minimum
 * altitude from the highest down, then the ones below the limit from the highest down.
 */
function byLabelPriority(markers: readonly LabelInput[], selectedId: string | null): LabelInput[] {
  const rank = (m: LabelInput): number => (m.id === selectedId ? 0 : m.isUp ? 1 : 2);
  return [...markers].sort((a, b) => rank(a) - rank(b) || b.altDeg - a.altDeg);
}

/**
 * Candidate positions around a marker, preferred first: the side it had before, if any, then the
 * side facing the dome centre.
 */
function candidates(m: LabelInput, { gap, fontSize, previous }: LabelOptions): PlacedLabel[] {
  const capHeight = fontSize * CAP_HEIGHT_EM;
  const midline = m.y + fontSize * MIDLINE_SHIFT_EM;
  const diagonal = gap * DIAGONAL_SHARE;
  const upperBaseline = m.y - diagonal;
  const lowerBaseline = m.y + diagonal + capHeight;
  const right: PlacedLabel = { x: m.x + gap, y: midline, anchor: 'start', slot: 'right' };
  const left: PlacedLabel = { x: m.x - gap, y: midline, anchor: 'end', slot: 'left' };
  const above: PlacedLabel = { x: m.x, y: m.y - gap, anchor: 'middle', slot: 'above' };
  const below: PlacedLabel = { x: m.x, y: m.y + gap + capHeight, anchor: 'middle', slot: 'below' };
  const upperRight: PlacedLabel = { x: m.x + diagonal, y: upperBaseline, anchor: 'start', slot: 'upperRight' };
  const upperLeft: PlacedLabel = { x: m.x - diagonal, y: upperBaseline, anchor: 'end', slot: 'upperLeft' };
  const lowerRight: PlacedLabel = { x: m.x + diagonal, y: lowerBaseline, anchor: 'start', slot: 'lowerRight' };
  const lowerLeft: PlacedLabel = { x: m.x - diagonal, y: lowerBaseline, anchor: 'end', slot: 'lowerLeft' };
  const byPreference =
    m.x > 0
      ? [left, right, above, below, upperLeft, lowerLeft, upperRight, lowerRight]
      : [right, left, above, below, upperRight, lowerRight, upperLeft, lowerLeft];
  const kept = previous?.get(m.id);
  if (kept === undefined) return byPreference;
  return [...byPreference.filter((c) => c.slot === kept), ...byPreference.filter((c) => c.slot !== kept)];
}

/**
 * Greedy label declutter. In priority order (see `byLabelPriority`) each label takes the first
 * candidate position that lies inside `bounds` and touches neither a reserved area, nor another
 * object's marker, nor a label placed earlier. A label with no free position is left out of the
 * result: the marker is then drawn without a label rather than with an overlapping one. With
 * `options.previous`, a label stays on the side it had for as long as that side is free.
 */
export function placeLabels(markers: readonly LabelInput[], options: LabelOptions): Map<string, PlacedLabel> {
  const { markerClearance, selectedId, reserved, bounds } = options;
  const markerRects = new Map<string, Rect>(
    markers.map((m) => [
      m.id,
      { x0: m.x - markerClearance, y0: m.y - markerClearance, x1: m.x + markerClearance, y1: m.y + markerClearance },
    ]),
  );
  const taken: Rect[] = [...reserved];
  const result = new Map<string, PlacedLabel>();

  for (const m of byLabelPriority(markers, selectedId)) {
    for (const candidate of candidates(m, options)) {
      const rect = textRect(candidate.x, candidate.y, candidate.anchor, m.text, options.fontSize);
      const hitsMarker = [...markerRects].some(([id, r]) => id !== m.id && overlaps(rect, r));
      if (contains(bounds, rect) && !hitsMarker && !taken.some((r) => overlaps(rect, r))) {
        taken.push(rect);
        result.set(m.id, candidate);
        break;
      }
    }
  }
  return result;
}

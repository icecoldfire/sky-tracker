import type { ReactNode } from 'react';
import type { ObjectKind } from '../model/types';
import { kindShape } from '../lib/kinds';
import type { GlyphShape } from '../lib/kinds';

// Proportions of each glyph relative to its nominal radius `r`. They are tuned so that all
// shapes look the same optical size next to each other.
const SUN = { disc: 0.58, rayInner: 0.8, rayOuter: 1.25, rays: 8 } as const;
const CRESCENT = { tipX: 0.35, innerRadiusX: 0.72 } as const;
const RINGED = { disc: 0.6, ringX: 1.25, ringY: 0.36, tilt: -20 } as const;
const STAR = { outer: 1.15, inner: 0.48, points: 5 } as const;
const SQUARE_HALF = 0.82;
const DIAMOND_HALF = 1.1;
const PLUS_ARM_HALF = 0.36;
const TRIANGLE = { top: 1.1, base: 0.8 } as const;
const TARGET_DOT = 0.42;
const ELLIPSE = { x: 1.15, y: 0.58, tilt: -30 } as const;
const CIRCLE = 0.9;
/** Dash length of the "below minimum altitude" outline, in stroke widths. */
const HOLLOW_DASH = 1.6;

/** Glyphs take the text colour of where they are drawn; what they mean is in their shape. */
const INK = 'currentColor';

const FULL_TURN = 2 * Math.PI;
/** Rotates the star so that one point is straight up. */
const QUARTER_TURN = Math.PI / 2;
/** Decimals kept in generated polygon coordinates. */
const COORD_DIGITS = 2;

type Pt = readonly [number, number];

function polygon(points: readonly Pt[]): string {
  return points.map(([x, y]) => `${x.toFixed(COORD_DIGITS)},${y.toFixed(COORD_DIGITS)}`).join(' ');
}

function starPoints(r: number): string {
  const pts: Pt[] = [];
  const steps = STAR.points * 2;
  for (let i = 0; i < steps; i++) {
    const radius = r * (i % 2 === 0 ? STAR.outer : STAR.inner);
    const angle = (FULL_TURN * i) / steps - QUARTER_TURN;
    pts.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
  }
  return polygon(pts);
}

function plusPoints(r: number): string {
  const a = r * PLUS_ARM_HALF;
  return polygon([
    [-a, -r],
    [a, -r],
    [a, -a],
    [r, -a],
    [r, a],
    [a, a],
    [a, r],
    [-a, r],
    [-a, a],
    [-r, a],
    [-r, -a],
    [-a, -a],
  ]);
}

function sunRays(r: number): ReactNode[] {
  const rays: ReactNode[] = [];
  for (let i = 0; i < SUN.rays; i++) {
    const angle = (FULL_TURN * i) / SUN.rays;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    rays.push(
      <line
        key={i}
        x1={cos * r * SUN.rayInner}
        y1={sin * r * SUN.rayInner}
        x2={cos * r * SUN.rayOuter}
        y2={sin * r * SUN.rayOuter}
      />,
    );
  }
  return rays;
}

function shapeElements(shape: GlyphShape, r: number, fill: string, stroke: string): ReactNode {
  switch (shape) {
    case 'sun':
      return (
        <>
          {sunRays(r)}
          <circle r={r * SUN.disc} fill={fill} />
        </>
      );
    case 'crescent': {
      const x = r * CRESCENT.tipX;
      return (
        <path
          d={`M ${x} ${-r} A ${r} ${r} 0 1 0 ${x} ${r} A ${r * CRESCENT.innerRadiusX} ${r} 0 0 1 ${x} ${-r} Z`}
          fill={fill}
        />
      );
    }
    case 'ringed':
      return (
        <>
          <circle r={r * RINGED.disc} fill={fill} />
          <ellipse rx={r * RINGED.ringX} ry={r * RINGED.ringY} fill="none" transform={`rotate(${RINGED.tilt})`} />
        </>
      );
    case 'star':
      return <polygon points={starPoints(r)} fill={fill} />;
    case 'square': {
      const half = r * SQUARE_HALF;
      return <rect x={-half} y={-half} width={half * 2} height={half * 2} fill={fill} />;
    }
    case 'diamond': {
      const half = r * DIAMOND_HALF;
      return (
        <polygon
          points={polygon([
            [0, -half],
            [half, 0],
            [0, half],
            [-half, 0],
          ])}
          fill={fill}
        />
      );
    }
    case 'cross':
      return <polygon points={plusPoints(r)} fill={fill} />;
    case 'triangle':
      return (
        <polygon
          points={polygon([
            [0, -r * TRIANGLE.top],
            [r, r * TRIANGLE.base],
            [-r, r * TRIANGLE.base],
          ])}
          fill={fill}
        />
      );
    case 'target':
      return (
        <>
          <circle r={r} fill="none" />
          <circle r={r * TARGET_DOT} fill={fill === 'none' ? 'none' : stroke} />
        </>
      );
    case 'ellipse':
      return <ellipse rx={r * ELLIPSE.x} ry={r * ELLIPSE.y} fill={fill} transform={`rotate(${ELLIPSE.tilt})`} />;
    case 'circle':
      return <circle r={r * CIRCLE} fill={fill} />;
  }
}

interface KindGlyphProps {
  kind: ObjectKind;
  /** Nominal radius in user units. */
  r: number;
  /** Filled = at/above min altitude. Hollow + dashed = above the horizon but below it. */
  filled: boolean;
  strokeWidth: number;
}

/** SVG fragment (a `<g>` centred on 0,0); place it with a transform on a parent group. */
export function KindGlyph({ kind, r, filled, strokeWidth }: KindGlyphProps) {
  const dash = strokeWidth * HOLLOW_DASH;
  return (
    <g
      stroke={INK}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      strokeLinecap="round"
      {...(filled ? {} : { strokeDasharray: `${dash} ${dash}` })}
    >
      {shapeElements(kindShape(kind), r, filled ? INK : 'none', INK)}
    </g>
  );
}

const ICON_VIEW_HALF = 8;
const ICON_GLYPH_RADIUS = 5;
const ICON_STROKE = 1.3;
const ICON_DEFAULT_SIZE = 14;

interface KindIconProps {
  kind: ObjectKind;
  /** Rendered size in CSS pixels. */
  size?: number;
  /** Hollow, dashed variant used for "below the minimum altitude"; filled by default. */
  filled?: boolean;
}

/** Stand-alone decorative icon for tables, chips and legends. */
export function KindIcon({ kind, size = ICON_DEFAULT_SIZE, filled = true }: KindIconProps) {
  return (
    <svg
      className="kind-icon"
      width={size}
      height={size}
      viewBox={`${-ICON_VIEW_HALF} ${-ICON_VIEW_HALF} ${ICON_VIEW_HALF * 2} ${ICON_VIEW_HALF * 2}`}
      aria-hidden="true"
      focusable="false"
    >
      <KindGlyph kind={kind} r={ICON_GLYPH_RADIUS} filled={filled} strokeWidth={ICON_STROKE} />
    </svg>
  );
}

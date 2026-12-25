// A lazily tabulated ephemeris: the geocentric apparent place of a slowly moving body is
// computed on a fixed grid of instants and interpolated in between.
//
// A rise/set scan samples a body thousands of times per calculation, while an evaluation of the
// VSOP87 series costs tens of microseconds. The apparent places of the Sun and the planets
// are smooth on a scale of days, so a cubic through four grid points three hours apart
// reproduces the direct computation to better than 0.01″ (asserted by the tests) at a small
// fraction of the cost. Grid points are computed on first use and kept for the lifetime of the
// table, which is one calculation.

import { norm360, toDegrees, toRadians } from './angles';
import { geocentric } from './body';
import type { Body, Place } from './body';

/** Spacing of the grid in days (three hours). */
const NODE_SPACING_DAYS = 0.125;

/**
 * What is interpolated: the unit vector of the place (free of the wrap of right ascension at
 * 360°), the distance and the equation of the equinoxes that goes with the place.
 */
type Node = readonly [x: number, y: number, z: number, distanceKm: number, equationOfEquinoxesDeg: number];

/** Four interpolation weights, for the grid points −1, 0, 1 and 2. */
type Weights = readonly [number, number, number, number];

/** Positions of the interpolated quantities in a {@link Node}. */
const COMPONENT_X = 0;
const COMPONENT_Y = 1;
const COMPONENT_Z = 2;
const COMPONENT_DISTANCE = 3;
const COMPONENT_EQUATION_OF_EQUINOXES = 4;
type NodeComponent =
  | typeof COMPONENT_X
  | typeof COMPONENT_Y
  | typeof COMPONENT_Z
  | typeof COMPONENT_DISTANCE
  | typeof COMPONENT_EQUATION_OF_EQUINOXES;

/**
 * Weights of the cubic Lagrange polynomial through the grid points −1, 0, 1 and 2 at the
 * fraction `p` (0 ≤ p < 1) of the way from point 0 to point 1.
 */
export function lagrangeWeights(p: number): Weights {
  return [
    (-p * (p - 1) * (p - 2)) / 6,
    ((p + 1) * (p - 1) * (p - 2)) / 2,
    (-(p + 1) * p * (p - 2)) / 2,
    ((p + 1) * p * (p - 1)) / 6,
  ];
}

function nodeOf(place: Place): Node {
  const ra = toRadians(place.ofDate.position.raDeg);
  const dec = toRadians(place.ofDate.position.decDeg);
  const cosDec = Math.cos(dec);
  const equationOfEquinoxesDeg =
    place.ofDate.equinox.kind === 'trueOfDate' ? place.ofDate.equinox.equationOfEquinoxesDeg : 0;
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec), place.distanceKm, equationOfEquinoxesDeg];
}

/** A table of geocentric apparent places of one body, filled on demand. */
export class Tabulated {
  readonly #body: Body;
  /**
   * Grid points computed so far, keyed by their Julian date (a multiple of the spacing, which
   * is a power of two, so the dates are exact).
   */
  readonly #nodes = new Map<number, Node>();

  constructor(body: Body) {
    this.#body = body;
  }

  /** Number of grid points computed so far. */
  get computedNodeCount(): number {
    return this.#nodes.size;
  }

  #node(jdUt: number): Node {
    const known = this.#nodes.get(jdUt);
    if (known !== undefined) return known;
    const node = nodeOf(geocentric(this.#body, jdUt));
    this.#nodes.set(jdUt, node);
    return node;
  }

  /** The interpolated place at `jdUt`. */
  place(jdUt: number): Place {
    const position = jdUt / NODE_SPACING_DAYS;
    const base = Math.floor(position);
    const [weightBefore, weight0, weight1, weightAfter] = lagrangeWeights(position - base);
    const nodeBefore = this.#node((base - 1) * NODE_SPACING_DAYS);
    const node0 = this.#node(base * NODE_SPACING_DAYS);
    const node1 = this.#node((base + 1) * NODE_SPACING_DAYS);
    const nodeAfter = this.#node((base + 2) * NODE_SPACING_DAYS);
    const interpolate = (component: NodeComponent): number =>
      weightBefore * nodeBefore[component] +
      weight0 * node0[component] +
      weight1 * node1[component] +
      weightAfter * nodeAfter[component];
    const x = interpolate(COMPONENT_X);
    const y = interpolate(COMPONENT_Y);
    const z = interpolate(COMPONENT_Z);
    const distanceKm = interpolate(COMPONENT_DISTANCE);
    const equationOfEquinoxesDeg = interpolate(COMPONENT_EQUATION_OF_EQUINOXES);
    return {
      ofDate: {
        position: {
          raDeg: norm360(toDegrees(Math.atan2(y, x))),
          decDeg: toDegrees(Math.atan2(z, Math.hypot(x, y))),
        },
        equinox: { kind: 'trueOfDate', equationOfEquinoxesDeg },
      },
      distanceKm,
    };
  }
}

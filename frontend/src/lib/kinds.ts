import type { ObjectKind } from '../model/types';

/** Marker outline. Every kind has its own shape: shape, not colour, tells the kinds apart. */
export type GlyphShape =
  | 'sun'
  | 'crescent'
  | 'ringed'
  | 'star'
  | 'square'
  | 'diamond'
  | 'cross'
  | 'triangle'
  | 'target'
  | 'ellipse'
  | 'circle';

const KIND_SHAPES: Readonly<Record<ObjectKind, GlyphShape>> = {
  sun: 'sun',
  moon: 'crescent',
  planet: 'ringed',
  supernova_remnant: 'star',
  pulsar: 'cross',
  hii_region: 'square',
  galactic_center: 'target',
  radio_galaxy: 'diamond',
  quasar: 'triangle',
  galaxy: 'ellipse',
  other: 'circle',
};

export function kindShape(kind: ObjectKind): GlyphShape {
  return KIND_SHAPES[kind];
}

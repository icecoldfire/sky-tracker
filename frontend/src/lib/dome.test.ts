import { describe, expect, it } from 'vitest';
import { altAzToXY, altToRadius, placeLabels, skyCircleOutline, textRect, textWidth } from './dome';
import type { LabelInput, LabelOptions, PlacedLabel, Rect } from './dome';

const R = 100;
const OPTIONS: LabelOptions = {
  fontSize: 7,
  gap: 8,
  markerClearance: 5,
  selectedId: null,
  reserved: [],
  bounds: { x0: -120, y0: -120, x1: 120, y1: 120 },
};

describe('altToRadius', () => {
  it('maps zenith to the centre and the horizon to the edge', () => {
    expect(altToRadius(90, R)).toBe(0);
    expect(altToRadius(0, R)).toBe(R);
    expect(altToRadius(30, R)).toBeCloseTo(66.667, 3);
  });

  it('clamps out-of-range altitudes', () => {
    expect(altToRadius(-10, R)).toBe(R);
    expect(altToRadius(95, R)).toBe(0);
  });
});

describe('altAzToXY', () => {
  it('puts north up, east LEFT, south down, west right', () => {
    const north = altAzToXY(0, 0, R);
    const east = altAzToXY(0, 90, R);
    const south = altAzToXY(0, 180, R);
    const west = altAzToXY(0, 270, R);
    expect(north.x).toBeCloseTo(0, 9);
    expect(north.y).toBeCloseTo(-R, 9);
    expect(east.x).toBeCloseTo(-R, 9);
    expect(east.y).toBeCloseTo(0, 9);
    expect(south.x).toBeCloseTo(0, 9);
    expect(south.y).toBeCloseTo(R, 9);
    expect(west.x).toBeCloseTo(R, 9);
    expect(west.y).toBeCloseTo(0, 9);
  });

  it('puts the zenith at the origin without negative zero', () => {
    const zenith = altAzToXY(90, 123, R);
    expect(Object.is(zenith.x, 0)).toBe(true);
    expect(Object.is(zenith.y, 0)).toBe(true);
  });

  it('scales with altitude along a bearing', () => {
    const p = altAzToXY(45, 180, R);
    expect(p.x).toBeCloseTo(0, 9);
    expect(p.y).toBeCloseTo(50, 9);
  });
});

describe('skyCircleOutline', () => {
  it('is a true circle of radius r/90 of the dome at the zenith', () => {
    const outline = skyCircleOutline(90, 180, 9, R, 16);
    expect(outline).toHaveLength(16);
    for (const p of outline) expect(Math.hypot(p.x, p.y)).toBeCloseTo(10, 6);
  });

  it('spans the right altitudes along the meridian and is symmetric about it', () => {
    // 5° beam centred 60° up in the south: reaches from 57.5° to 62.5° altitude on the meridian.
    const outline = skyCircleOutline(60, 180, 2.5, R, 32);
    const ys = outline.map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(altToRadius(62.5, R), 6);
    expect(Math.max(...ys)).toBeCloseTo(altToRadius(57.5, R), 6);
    const [first, , , , quarter] = outline;
    const mirror = outline[28];
    expect(first?.x).toBeCloseTo(0, 9);
    expect(quarter?.x).toBeCloseTo(-(mirror?.x ?? Number.NaN), 9);
    expect(quarter?.y).toBeCloseTo(mirror?.y ?? Number.NaN, 9);
  });

  it('is wider across than along the meridian away from the zenith, as the sky is on the dome', () => {
    const outline = skyCircleOutline(30, 180, 5, R, 64);
    const width = Math.max(...outline.map((p) => p.x)) - Math.min(...outline.map((p) => p.x));
    const height = Math.max(...outline.map((p) => p.y)) - Math.min(...outline.map((p) => p.y));
    expect(height).toBeCloseTo((10 / 90) * R, 6);
    expect(width).toBeGreaterThan(height);
  });

  it('sits on the north side for a northern azimuth and stops at the horizon ring', () => {
    const northern = skyCircleOutline(60, 0, 2.5, R, 16);
    expect(northern.every((p) => p.y < 0)).toBe(true);
    const low = skyCircleOutline(1, 180, 5, R, 16);
    expect(Math.max(...low.map((p) => Math.hypot(p.x, p.y)))).toBeCloseTo(R, 9);
  });
});

const marker = (id: string, x: number, y: number, text: string, altDeg = 45, isUp = true): LabelInput => ({
  id,
  x,
  y,
  text,
  altDeg,
  isUp,
});

function place(markers: readonly LabelInput[], overrides: Partial<LabelOptions> = {}) {
  return placeLabels(markers, { ...OPTIONS, ...overrides });
}

/** The box a placed label occupies. */
function boxOf(labels: ReadonlyMap<string, PlacedLabel>, m: LabelInput): Rect {
  const label = labels.get(m.id);
  if (!label) throw new Error(`label ${m.id} was not placed`);
  return textRect(label.x, label.y, label.anchor, m.text, OPTIONS.fontSize);
}

const intersect = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

describe('textRect', () => {
  it('extends from the anchor according to text-anchor, mostly above the baseline', () => {
    const width = textWidth('abcd', 10);
    expect(textRect(10, 20, 'start', 'abcd', 10)).toEqual({ x0: 10, x1: 10 + width, y0: 11, y1: 23 });
    expect(textRect(10, 20, 'end', 'abcd', 10)).toMatchObject({ x0: 10 - width, x1: 10 });
    expect(textRect(10, 20, 'middle', 'abcd', 10)).toMatchObject({ x0: 10 - width / 2, x1: 10 + width / 2 });
  });
});

describe('textWidth', () => {
  it('scales with the font size and the number of glyphs', () => {
    expect(textWidth('', 7)).toBe(0);
    expect(textWidth('aa', 7)).toBeCloseTo(2 * textWidth('a', 7), 9);
    expect(textWidth('a', 14)).toBeCloseTo(2 * textWidth('a', 7), 9);
  });

  it('gives wide, upper-case, ordinary and narrow glyphs different advances', () => {
    expect(textWidth('W', 10)).toBeGreaterThan(textWidth('A', 10));
    expect(textWidth('A', 10)).toBeGreaterThan(textWidth('a', 10));
    expect(textWidth('3', 10)).toBe(textWidth('a', 10));
    expect(textWidth('a', 10)).toBeGreaterThan(textWidth('.', 10));
    expect(textWidth('W44', 7)).toBeGreaterThan(textWidth('3C 58', 7) / 2);
  });

  it('stays within a fifth of widths measured in a browser for typical labels', () => {
    // Measured in Chromium with the app font at 7 units, semi-bold.
    const measured: Record<string, number> = { 'Cas A': 17.5, '3C 390.3': 27.3, W44: 14.8, 'J0332+5434': 38.9 };
    for (const [text, width] of Object.entries(measured)) {
      expect(textWidth(text, 7) / width).toBeGreaterThan(0.95);
      expect(textWidth(text, 7) / width).toBeLessThan(1.2);
    }
  });
});

describe('placeLabels', () => {
  it('labels towards the centre line: right of markers on the left half, left on the right half', () => {
    const labels = place([marker('left', -50, 0, 'Cas A'), marker('right', 50, 40, 'Cyg A')]);
    expect(labels.get('left')).toMatchObject({ anchor: 'start', x: -42, slot: 'right' });
    expect(labels.get('right')).toMatchObject({ anchor: 'end', x: 42, slot: 'left' });
  });

  it('keeps a label on the side it had before while that side is free', () => {
    // Without a history the label of a marker that has crossed to the right half flips to its left.
    const crossed = marker('cas-a', 5, 0, 'Cas A');
    expect(place([crossed]).get('cas-a')?.slot).toBe('left');
    const kept = place([crossed], { previous: new Map([['cas-a', 'right']]) });
    expect(kept.get('cas-a')).toMatchObject({ slot: 'right', anchor: 'start', x: 13 });
  });

  it('gives up the side a label had before once something else is there', () => {
    const m = marker('cas-a', -50, 0, 'Cas A');
    const previous = new Map([['cas-a', 'above' as const]]);
    const wanted = boxOf(place([m], { previous }), m);
    expect(place([m], { previous }).get('cas-a')?.slot).toBe('above');
    expect(place([m], { previous, reserved: [wanted] }).get('cas-a')?.slot).toBe('right');
  });

  it('moves a label that would cover a neighbouring marker', () => {
    const a = marker('a', -20, 0, 'Virgo A', 60);
    const b = marker('b', 0, 0, '3C 273', 50);
    // "Virgo A" to the right of a would run over marker b, so it goes to the left instead.
    expect(place([a, b]).get('a')?.anchor).toBe('end');
  });

  it('keeps labels out of reserved areas', () => {
    const m = marker('cas-a', -50, 0, 'Cas A');
    const preferred = boxOf(place([m]), m);
    // Reserve exactly the spot the label would normally take (e.g. a ring caption sits there).
    const labels = place([m], { reserved: [preferred] });
    expect(labels.has('cas-a')).toBe(true);
    expect(intersect(boxOf(labels, m), preferred)).toBe(false);
  });

  it('keeps labels inside the bounds', () => {
    const m = marker('edge', -98, 0, 'Sgr A*');
    const tight: Rect = { x0: -100, y0: -100, x1: 100, y1: 100 };
    const box = boxOf(place([m], { bounds: tight }), m);
    expect(box.x0).toBeGreaterThanOrEqual(-100);
    expect(box.x1).toBeLessThanOrEqual(100);
  });

  it('drops a label instead of overlapping when no position is free', () => {
    const m = marker('boxed-in', 0, 0, 'Kepler');
    const everything: Rect = { x0: -60, y0: -60, x1: 60, y1: 60 };
    expect(place([m], { reserved: [everything] }).has('boxed-in')).toBe(false);
  });

  it('never lets two labels, or a label and a foreign marker, overlap in a crowd', () => {
    const crowd = Array.from({ length: 12 }, (_, i) =>
      marker(`m${i}`, (i % 4) * 9, Math.floor(i / 4) * 6, 'Label', 80 - i),
    );
    const labels = place(crowd);
    expect(labels.size).toBeGreaterThan(0);
    expect(labels.size).toBeLessThan(crowd.length);
    const placed = crowd.filter((m) => labels.has(m.id));
    for (const a of placed) {
      for (const b of placed) {
        if (a.id < b.id) expect(intersect(boxOf(labels, a), boxOf(labels, b))).toBe(false);
      }
      for (const other of crowd) {
        if (other.id === a.id) continue;
        const clearance = OPTIONS.markerClearance;
        const glyph: Rect = {
          x0: other.x - clearance,
          y0: other.y - clearance,
          x1: other.x + clearance,
          y1: other.y + clearance,
        };
        expect(intersect(boxOf(labels, a), glyph)).toBe(false);
      }
    }
  });

  describe('priority when two objects compete for the only free spot', () => {
    // Two markers at the same place, hemmed in so that only one label fits.
    const hemmedIn: Rect[] = [
      { x0: -60, y0: -60, x1: -8, y1: 60 },
      { x0: -60, y0: -60, x1: 60, y1: -6 },
      { x0: -60, y0: 6, x1: 60, y1: 60 },
    ];
    const competing = (a: LabelInput, b: LabelInput, selectedId: string | null = null) => [
      ...place([a, b], { reserved: hemmedIn, selectedId, markerClearance: 0 }).keys(),
    ];

    it('prefers the higher object among those above the minimum altitude', () => {
      const high = marker('high', 0, 0, 'High', 70);
      const low = marker('low', 0, 0, 'Low', 30);
      expect(competing(low, high)).toEqual(['high']);
      expect(competing(high, low)).toEqual(['high']);
    });

    it('prefers an object above the limit over a higher-sorted one below it', () => {
      const up = marker('up', 0, 0, 'Up', 21, true);
      const below = marker('below', 0, 0, 'Below', 19, false);
      expect(competing(below, up)).toEqual(['up']);
    });

    it('orders objects below the limit by altitude too', () => {
      const a = marker('a', 0, 0, 'A', 5, false);
      const b = marker('b', 0, 0, 'B', 15, false);
      expect(competing(a, b)).toEqual(['b']);
    });

    it('puts the selected object first, whatever its altitude', () => {
      const high = marker('high', 0, 0, 'High', 70);
      const selected = marker('selected', 0, 0, 'Selected', 3, false);
      expect(competing(high, selected, 'selected')).toEqual(['selected']);
    });
  });
});

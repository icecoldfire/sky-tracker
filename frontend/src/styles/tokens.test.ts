import { describe, expect, it } from 'vitest';
import tokens from './tokens.css?raw';

// jsdom cannot compute colours, so the axe checks in the component tests skip contrast. This
// test covers it instead: every pairing of colour tokens the styles use must meet WCAG AA, in
// the light theme, the dark theme and on paper.

const AA_TEXT = 4.5;
const AA_GRAPHICS = 3;
/** Relative luminance below which a surface counts as dark, and above which as light. */
const DARK_SURFACE_MAX = 0.03;
const LIGHT_SURFACE_MIN = 0.85;

type Theme = Record<string, string>;

const printStart = tokens.indexOf('@media print');
const screenCss = tokens.slice(0, printStart);
const printCss = tokens.slice(printStart);

/** The tokens written as `light-dark(light, dark)`, one theme of the two. */
function readScheme(css: string, scheme: 'light' | 'dark'): Theme {
  const theme: Theme = {};
  for (const match of css.matchAll(/(--[\w-]+):\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)\s*;/gi)) {
    const [, name, lightValue, darkValue] = match;
    const value = scheme === 'light' ? lightValue : darkValue;
    if (name !== undefined && value !== undefined) theme[name] = value;
  }
  return theme;
}

/** The tokens written as one plain colour. */
function readPlain(css: string): Theme {
  const theme: Theme = {};
  for (const match of css.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) theme[name] = value;
  }
  return theme;
}

const light = readScheme(screenCss, 'light');
const dark = readScheme(screenCss, 'dark');
// Paper uses the light scheme, with the overrides of the print block.
const print = { ...light, ...readPlain(printCss) };

function luminance(hex: string): number {
  const channel = (offset: number): number => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function colour(theme: Theme, token: string): string {
  const value = theme[token];
  if (value === undefined) throw new Error(`missing token ${token}`);
  return value;
}

function contrast(theme: Theme, foreground: string, background: string): number {
  const a = luminance(colour(theme, foreground));
  const b = luminance(colour(theme, background));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const SURFACES = ['--ground', '--well', '--field'] as const;

const TEXT_PAIRS: readonly (readonly [string, string])[] = [
  ...SURFACES.flatMap((surface) => [
    ['--ink', surface] as const,
    ['--muted', surface] as const,
    ['--beam', surface] as const,
  ]),
  // The chosen option of a segmented control, the pressed toggle: the page inverted.
  ['--ground', '--ink'],
  // The "Now" button and the dish switch while on.
  ['--on-beam', '--beam-fill'],
];

const GRAPHIC_PAIRS: readonly (readonly [string, string])[] = [
  // Outlines of controls.
  ...SURFACES.map((surface) => ['--edge', surface] as const),
  // Focus rings and glyphs.
  ...SURFACES.map((surface) => ['--ink', surface] as const),
  // Bars of the timeline, the transit tick on them and the outline of the beam mark on them.
  ['--bar', '--ground'],
  ['--ink', '--bar'],
  ['--beam-edge', '--bar'],
  // Amber fills are told from the page by their outline.
  ...SURFACES.map((surface) => ['--beam-edge', surface] as const),
];

describe.each([
  ['light', light],
  ['dark', dark],
  ['print', print],
])('%s theme contrast', (_name, theme) => {
  it.each(TEXT_PAIRS)('text %s on %s meets AA', (fg, bg) => {
    expect(contrast(theme, fg, bg)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(GRAPHIC_PAIRS)('graphic %s on %s meets 3:1', (fg, bg) => {
    expect(contrast(theme, fg, bg)).toBeGreaterThanOrEqual(AA_GRAPHICS);
  });
});

describe('colour tokens', () => {
  it('are all written for both schemes', () => {
    expect(Object.keys(light)).toEqual(Object.keys(dark));
    expect(Object.keys(light)).toEqual([
      '--ground',
      '--well',
      '--field',
      '--rule',
      '--rule-faint',
      '--edge',
      '--ink',
      '--muted',
      '--beam',
      '--beam-fill',
      '--beam-edge',
      '--on-beam',
      '--bar',
    ]);
    // Outside the print block no colour is fixed to one scheme.
    expect(readPlain(screenCss)).toEqual({});
  });

  it('keep every surface dark in the dark theme and light in the light theme', () => {
    for (const surface of SURFACES) {
      expect(luminance(colour(dark, surface))).toBeLessThan(DARK_SURFACE_MAX);
      expect(luminance(colour(light, surface))).toBeGreaterThan(LIGHT_SURFACE_MIN);
    }
  });

  it('keep the amber of the beam the same fill in both themes', () => {
    expect(light['--beam-fill']).toBe('#f2b544');
    expect(dark['--beam-fill']).toBe('#f2b544');
    expect(dark['--beam']).toBe('#f2b544');
  });
});

describe('theme selection', () => {
  it('follows the system unless the root says which theme was chosen', () => {
    expect(screenCss).toMatch(/:root\s*\{\s*color-scheme:\s*light dark;/);
    expect(screenCss).toMatch(/:root\[data-theme='light'\]\s*\{\s*color-scheme:\s*light;\s*\}/);
    expect(screenCss).toMatch(/:root\[data-theme='dark'\]\s*\{\s*color-scheme:\s*dark;\s*\}/);
  });
});

describe('print theme', () => {
  it('comes last and applies whatever theme was chosen', () => {
    expect(printStart).toBeGreaterThan(tokens.indexOf(":root[data-theme='dark']"));
    expect(printCss).toMatch(/:root,\s*:root\[data-theme\]\s*\{\s*color-scheme:\s*light;/);
  });

  it('is black ink on white paper', () => {
    for (const surface of SURFACES) expect(print[surface]).toBe('#ffffff');
    for (const ink of ['--ink', '--muted', '--beam', '--beam-edge', '--edge']) expect(print[ink]).toBe('#000000');
  });
});

// The page holds still: while something is worked out nothing comes into it, leaves it or is replaced.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SLIDER_DEBOUNCE_MS, SLOW_CALCULATION_MS } from './lib/settings';
import { controlGroup, renderApp, renderAppNow, WHOLE_PAGE_TIMEOUT_MS } from './test/appHarness';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

const POINTING_KEY = 'sky-tracker.pointing.v1';
const SOUTH = { enabled: true, elevationDeg: 60, direction: 'south', beamWidthDeg: 5 };

afterEach(() => {
  vi.useRealTimers();
});

/** The sections that show what was worked out, with the text of their headings. */
const SECTIONS = {
  headlines: /^(Through the beam|Next transits) · /,
  nextTransit: /^Next transit \(/,
  timeline: /^Passes above/,
  schedule: 'Transit schedule',
} as const;
const section = (name: keyof typeof SECTIONS) => screen.getByRole('region', { name: SECTIONS[name] });
const dimmed = (name: keyof typeof SECTIONS) => section(name).querySelector('.answer--updating') !== null;

/** Every element of the sections, as they are nested; the elements themselves, not their looks. */
const elements = (): Element[] =>
  [...document.querySelectorAll('.app__section, .app__beam, .app__messages, .app__sky-summary')].flatMap((part) => [
    part,
    ...part.querySelectorAll('*'),
  ]);
const controlElements = (): Element[] => [...document.querySelectorAll('.app__controls *, .playback *')];
const marksOn = () => document.querySelectorAll('.working-mark--on').length;
const pageStatus = () => document.querySelector('.app > [role="status"]')?.textContent;

async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** The page with the dishes on, its calculations held up, and time standing still. */
async function renderHeld() {
  localStorage.setItem(POINTING_KEY, JSON.stringify(SOUTH));
  const app = await renderApp();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  return { ...app, release: app.holdEngine() };
}

const HOUR_MS = 3_600_000;
function scrubTo(offsetMs: number): void {
  const scrubber = screen.getByRole('slider', { name: 'Animated time within the window' });
  fireEvent.change(scrubber, { target: { value: String(offsetMs) } });
}

const change = {
  date: () => fireEvent.change(screen.getByLabelText(/^Date and time/), { target: { value: '2027-01-15T22:30' } }),
  length: () => fireEvent.click(screen.getByRole('radio', { name: '48 h' })),
  minimumAltitude: () =>
    fireEvent.change(screen.getByRole('slider', { name: /^Minimum altitude/ }), { target: { value: '35' } }),
  elevation: () =>
    fireEvent.change(screen.getByRole('slider', { name: 'Elevation slider' }), { target: { value: '40' } }),
  direction: () => fireEvent.click(screen.getByRole('radio', { name: 'North' })),
  scrubber: () => {
    scrubTo(2 * HOUR_MS);
  },
  pointing: () => fireEvent.click(screen.getByRole('checkbox', { name: 'Apply dish pointing' })),
  place: () => {
    fireEvent.click(controlGroup('Station').getByRole('button', { name: 'Change location' }));
    const form = within(screen.getByRole('form', { name: 'Observing location' }));
    fireEvent.change(form.getByRole('textbox', { name: /^Latitude/ }), { target: { value: '40' } });
    fireEvent.click(form.getByRole('button', { name: 'Save location' }));
  },
};

describe('App: while something is worked out', () => {
  it.each([
    { control: 'date', all: true, beam: true },
    { control: 'length', all: true, beam: true },
    { control: 'minimumAltitude', all: true, beam: true },
    { control: 'place', all: true, beam: true },
    { control: 'direction', all: false, beam: true },
    { control: 'elevation', all: false, beam: true },
    // Only the time moves on, and the lists say of which time they are.
    { control: 'scrubber', all: false, beam: false },
  ] as const)('keeps every element in place after a change of the $control', async ({ control, all, beam }) => {
    const { release, holdEngine } = await renderHeld();
    // The timeline has a cursor for as long as the animation is away from the start.
    if (control === 'scrubber') scrubTo(HOUR_MS);
    release();
    await pass(SLOW_CALCULATION_MS);
    const letGo = holdEngine();
    const before = elements();
    change[control]();
    expect(elements()).toEqual(before);
    expect(dimmed('headlines')).toBe(beam);
    expect(dimmed('schedule')).toBe(beam);
    expect(document.querySelector('[aria-labelledby="objects-heading"] .answer--updating') !== null).toBe(
      // How long the window is does not matter to the table of the sky at one instant.
      all && control !== 'length',
    );

    // Sliders are waited for before the calculation starts; only then does the wait count.
    await pass(SLIDER_DEBOUNCE_MS);
    await pass(SLOW_CALCULATION_MS);
    expect(marksOn()).toBeGreaterThan(0);
    expect(pageStatus()).toMatch(/^Updating the /);
    const waiting = elements();
    expect(waiting).toHaveLength(before.length);
    expect(waiting.every((element, i) => element === before[i])).toBe(true);

    letGo();
    await pass(0);
    expect(marksOn()).toBe(0);
    expect(pageStatus()).toBe('');
    expect(document.querySelector('.answer--updating')).toBeNull();
    // What was there is still the same: the sections were changed, not replaced.
    expect(section('schedule').isConnected).toBe(true);
    expect(
      before.filter((element) => element.matches('section, h2, .answer')).every((element) => element.isConnected),
    ).toBe(true);
  });

  it.each([
    // What crosses the beam has to be worked out first; to leave it out needs nothing more.
    { enabled: false, when: 'once it is worked out' },
    { enabled: true, when: 'at once' },
  ])('changes the sections in one step, $when, when the pointing was $enabled and is switched', async ({ enabled }) => {
    localStorage.setItem(POINTING_KEY, JSON.stringify({ ...SOUTH, enabled }));
    const { holdEngine } = await renderApp();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const letGo = holdEngine();
    const before = elements();
    const controls = controlElements();
    const heading = () => within(section('headlines')).getByRole('heading').textContent;

    change.pointing();
    const switched = elements();
    if (!enabled) expect(switched).toEqual(before);
    await pass(SLIDER_DEBOUNCE_MS + SLOW_CALCULATION_MS);
    expect(elements()).toEqual(switched);
    letGo();
    await pass(0);
    if (enabled) expect(elements()).toEqual(switched);
    expect(heading()).toMatch(enabled ? /^Next transits/ : /^Through the beam/);
    // The controls have the same elements all the while.
    expect(controlElements()).toEqual(controls);
  });

  it('shows no sign of a calculation that is done before the threshold', async () => {
    const { release } = await renderHeld();
    change.date();
    await pass(SLOW_CALCULATION_MS - 1);
    expect(marksOn()).toBe(0);
    expect(pageStatus()).toBe('');
    release();
    await pass(SLOW_CALCULATION_MS);
    expect(marksOn()).toBe(0);
    expect(screen.getByText('Fri 15 Jan 2027 22:30 CET')).toBeTruthy();
  });

  it('keeps the crossings of the pointing before, marked as busy, until the new ones replace them in one step', async () => {
    const { release } = await renderHeld();
    const [first] = within(section('headlines')).getAllByRole('listitem');
    change.direction();
    expect(first?.closest('[aria-busy="true"]')).not.toBeNull();
    // Until then the line under the schedule names the pointing it is for.
    expect(screen.getByText(/dishes at 60\.0° south/)).toBeTruthy();
    release();
    await pass(SLIDER_DEBOUNCE_MS);
    expect(section('headlines').querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.getByText(/dishes at 60\.0° north/)).toBeTruthy();
  });

  it('keeps the focus and lets every control be used', async () => {
    await renderHeld();
    const slider = screen.getByRole('slider', { name: 'Elevation slider' });
    slider.focus();
    const usable = document.querySelectorAll('button:disabled, input:disabled, select:disabled').length;
    change.elevation();
    await pass(SLIDER_DEBOUNCE_MS + SLOW_CALCULATION_MS);
    expect(document.activeElement).toBe(slider);
    expect(screen.getByRole('textbox', { name: 'Elevation' })).toHaveProperty('value', '40.0');
    expect(document.querySelectorAll('button:disabled, input:disabled, select:disabled')).toHaveLength(usable);
  });

  it('does not take the failure of an earlier question for one of the question asked now', async () => {
    localStorage.setItem(POINTING_KEY, JSON.stringify(SOUTH));
    const { breakEngine } = await renderApp();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    breakEngine('crash');
    change.direction();
    await pass(SLIDER_DEBOUNCE_MS);
    const failure = () => within(section('headlines')).queryByText('Could not work out what is in the beam');
    expect(failure()).not.toBeNull();
    expect(screen.getByText('Could not update the passes')).toBeTruthy();

    // For as long as the slider is waited for, nothing is known of this pointing.
    breakEngine(null);
    change.elevation();
    expect(failure()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(dimmed('headlines')).toBe(true);
    await pass(SLIDER_DEBOUNCE_MS);
    expect(screen.getByText(/dishes at 40\.0° north/)).toBeTruthy();
    expect(dimmed('headlines')).toBe(false);
  });

  it('has every section, with room for what is to come, before anything was worked out', async () => {
    renderAppNow();
    const headings = Object.keys(SECTIONS).length;
    const first = screen.getAllByRole('heading', { level: 2 });
    expect(first.length).toBeGreaterThan(headings);
    expect(document.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
    await screen.findByRole('table', { name: /^Transit schedule/ });
    expect(screen.getAllByRole('heading', { level: 2 })).toEqual(first);
    expect(document.querySelector('.skeleton')).toBeNull();
  });
});

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  controlGroup,
  expectNoAxeViolations,
  jobParams,
  objectsTable,
  renderApp,
  renderAppNow,
  WHOLE_PAGE_TIMEOUT_MS,
} from './test/appHarness';

const POINTING_KEY = 'sky-tracker.pointing.v1';
/** Cassiopeia A culminates 82° above the northern horizon at Broechem. */
const AT_CAS_A = { enabled: true, elevationDeg: 82, direction: 'north', beamWidthDeg: 5 };
const DEFAULT_ON = { enabled: true, elevationDeg: 60, direction: 'south', beamWidthDeg: 5 };

const schedule = () => screen.findByRole('table', { name: /^Transit schedule/ });
/** Data rows of the transit schedule (those with an object button). */
async function scheduleNames(): Promise<string[]> {
  return within(await schedule())
    .getAllByRole('button')
    .map((button) => button.textContent);
}
/** "7 of 52 transits cross the beam" → [7, 52]. */
function beamCount(): [number, number] {
  const section = screen.getByRole('region', { name: 'Transit schedule' });
  const match = /^(\d+) of (\d+) transits cross the beam$/.exec(within(section).getByRole('status').textContent);
  return [Number(match?.[1]), Number(match?.[2])];
}
const savedPointing = (): unknown => JSON.parse(localStorage.getItem(POINTING_KEY) ?? 'null');
const headlines = () => within(screen.getByRole('region', { name: /^(Through the beam|Next transits) · / }));

function renderWithPointing(pointing: object) {
  localStorage.setItem(POINTING_KEY, JSON.stringify(pointing));
  return renderApp();
}

describe('App: planning ahead', () => {
  it('starts live, with the date-time field in view', async () => {
    await renderApp();
    const plan = controlGroup('Plan for');
    expect(plan.getByLabelText('Date and time (CET)')).toHaveProperty('value', '2026-12-24T19:00');
    expect(plan.getByRole('button', { name: 'Now' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('time-mode').textContent).toBe('Live: follows the clock, refreshes every minute');
    expect(plan.getByRole('radio', { name: '24 h' })).toHaveProperty('checked', true);
  });

  it('plans for a picked time: fixed mode is unmistakable and every calculation uses that time', async () => {
    const { jobs } = await renderApp();
    fireEvent.change(screen.getByLabelText('Date and time (CET)'), { target: { value: '2027-01-15T22:30' } });

    expect(controlGroup('Plan for').getByRole('button', { name: 'Now' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('time-mode').textContent).toBe('Fixed time: not following the clock');
    expect(await screen.findByText('Fri 15 Jan 2027 22:30 CET')).toBeTruthy();
    expect(await screen.findByText('Fri 15 Jan 2027 22:30 to Sat 16 Jan 2027 22:30 CET')).toBeTruthy();
    expect(screen.getByTestId('playback-readout').textContent).toMatch(/^Fri 15 Jan 22:30 CET/);
    expect(jobParams(jobs(), 'sky').at(-1)).toMatchObject({ time: '2027-01-15T21:30:00Z' });
    expect(jobParams(jobs(), 'passes').at(-1)).toMatchObject({ from: '2027-01-15T21:30:00Z', hours: 24 });
  });

  it('steps a week and a day ahead, from the time on screen', async () => {
    const { jobs, user } = await renderApp();
    const plan = controlGroup('Plan for');
    await user.click(plan.getByRole('button', { name: 'One week later' }));
    expect(await screen.findByText('Thu 31 Dec 2026 19:00 CET')).toBeTruthy();
    await user.click(plan.getByRole('button', { name: 'One day later' }));
    expect(await screen.findByText('Fri 1 Jan 2027 19:00 CET')).toBeTruthy();
    expect(plan.getByLabelText('Date and time (CET)')).toHaveProperty('value', '2027-01-01T19:00');
    expect(jobParams(jobs(), 'passes').at(-1)).toMatchObject({ from: '2027-01-01T18:00:00Z' });
  });

  it('steps a day back and returns to the clock with "Now"', async () => {
    const { user } = await renderApp();
    const plan = controlGroup('Plan for');
    await user.click(plan.getByRole('button', { name: 'One day earlier' }));
    expect(await screen.findByText('Wed 23 Dec 2026 19:00 CET')).toBeTruthy();
    expect(screen.getByTestId('time-mode').textContent).toBe('Fixed time: not following the clock');

    await user.click(plan.getByRole('button', { name: 'Now' }));
    expect(plan.getByRole('button', { name: 'Now' }).getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();
  });

  it('offers a 72 h window', async () => {
    const { jobs, user } = await renderApp();
    await user.click(screen.getByRole('radio', { name: '72 h' }));
    await screen.findByText('Thu 24 Dec 2026 19:00 to Sun 27 Dec 2026 19:00 CET');
    expect(jobParams(jobs(), 'passes').at(-1)).toMatchObject({ hours: 72 });
    expect(headlines().getByRole('heading').textContent).toBe('Next transits · next 72 h');
  });
});

describe('App: dish pointing', () => {
  it('is off at first: next transits as the headline, no beam columns, nothing stored', async () => {
    await renderApp();
    expect(screen.getByRole('checkbox', { name: 'Apply dish pointing' })).toHaveProperty('checked', false);
    expect(headlines().getByRole('heading').textContent).toBe('Next transits · next 24 h');
    expect(headlines().getAllByRole('listitem')).toHaveLength(5);
    expect(headlines().getByText(/^and \d+ more in the/)).toBeTruthy();
    expect(within(await schedule()).queryByRole('columnheader', { name: 'In beam' })).toBeNull();
    expect(screen.getByTestId('sky-summary').textContent).not.toContain('beam');
    expect(screen.queryByTestId('dome-beam')).toBeNull();
    expect(localStorage.getItem(POINTING_KEY)).toBeNull();
  });

  it('switches on at 60° south with a 5° beam, saves it, and applies it everywhere', async () => {
    const { user } = await renderApp();
    const all = await scheduleNames();
    await user.click(screen.getByRole('checkbox', { name: 'Apply dish pointing' }));

    expect(savedPointing()).toEqual(DEFAULT_ON);
    expect(screen.getByTestId('pointing-declination').textContent).toBe('+21.2°');
    expect(screen.getByTestId('dome-beam')).toBeTruthy();
    expect(headlines().getByRole('heading').textContent).toBe('Through the beam · next 24 h');

    const [crossing, total] = beamCount();
    expect(total).toBe(all.length);
    expect(crossing).toBeGreaterThan(0);
    expect(crossing).toBeLessThan(total);
    expect(await scheduleNames()).toHaveLength(crossing);
    expect(screen.getByTestId('sky-summary').textContent).toMatch(
      new RegExp(`^\\d+ of 49 above 20° · ${crossing} cross(es)? the beam in 24 h$`),
    );
    expect(within(await schedule()).getByRole('columnheader', { name: 'Offset' })).toBeTruthy();
    expect(within(await schedule()).getByRole('columnheader', { name: 'In beam' })).toBeTruthy();
    expect(screen.getByText(/dishes at 60\.0° south \(declination \+21\.2°\), beam 5\.0°$/)).toBeTruthy();
  });

  it('lists what crosses the beam as the headline, with the time in the beam', async () => {
    await renderWithPointing(AT_CAS_A);
    const items = headlines().getAllByRole('listitem');
    const casA = items.find((item) => within(item).queryByRole('button', { name: 'Cassiopeia A' }) !== null);
    expect(casA?.textContent).toMatch(/Cassiopeia A.*\d\d:\d\d \u2013 (\w{3} )?\d\d:\d\d.*Supernova remnant · transit .* CET at 82\.\d°.*off centre · \d+m$/);
  });

  it('shows all transits again in the schedule, on request', async () => {
    const { user } = await renderWithPointing(DEFAULT_ON);
    const [crossing, total] = beamCount();
    expect(await scheduleNames()).toHaveLength(crossing);

    await user.click(screen.getByRole('checkbox', { name: 'Show all transits' }));
    expect(await scheduleNames()).toHaveLength(total);
    // The headline keeps to the beam.
    expect(headlines().getByRole('heading').textContent).toBe('Through the beam · next 24 h');
  });

  it('starts from the saved pointing on the next page load', async () => {
    await renderWithPointing(AT_CAS_A);
    expect(screen.getByRole('checkbox', { name: 'Apply dish pointing' })).toHaveProperty('checked', true);
    expect(screen.getByRole('textbox', { name: 'Elevation' })).toHaveProperty('value', '82.0');
    expect(screen.getByRole('radio', { name: 'North' })).toHaveProperty('checked', true);
    expect(await scheduleNames()).toContain('Cassiopeia A');
  });

  it('ignores a damaged saved pointing', async () => {
    localStorage.setItem(POINTING_KEY, '{"enabled":true,"elevationDeg":400}');
    await renderApp();
    expect(screen.getByRole('checkbox', { name: 'Apply dish pointing' })).toHaveProperty('checked', false);
  });

  it('marks the beam crossing on the timeline bars', async () => {
    await renderWithPointing(AT_CAS_A);
    const passes = within(screen.getByRole('region', { name: /^Passes above/ }));
    const casA = passes.getAllByRole('img', { name: /^Cassiopeia A/ })[0] ?? document.body;
    expect(within(casA).getAllByTestId('beam-interval').length).toBeGreaterThan(0);
    expect(casA.getAttribute('aria-label')).toMatch(/in the beam (\w{3} )?\d\d:\d\d \u2013 /);
  });

  it('says so, with a way out, when nothing crosses the beam', async () => {
    // Straight at the southern horizon with the narrowest beam: nothing above 20° comes close.
    localStorage.setItem(POINTING_KEY, JSON.stringify({ enabled: true, elevationDeg: 0, direction: 'south', beamWidthDeg: 0.1 }));
    renderAppNow();
    await objectsTable();
    await screen.findByText(/^0 of \d+ transits cross the beam$/);
    expect(beamCount()[0]).toBe(0);
    expect(screen.queryByRole('table', { name: /^Transit schedule/ })).toBeNull();
    expect(screen.getByText(/^Nothing crosses the beam in this window\. Try a longer window or a wider beam/)).toBeTruthy();
    expect(headlines().getByText(/^Nothing crosses the beam in this window\. Try a wider beam/)).toBeTruthy();
    expect(screen.getByTestId('sky-summary').textContent).toMatch(/ · 0 cross the beam in 24 h$/);
  });

  it('points the dishes at a source from its detail panel', async () => {
    const { user } = await renderApp();
    await user.click(within(await objectsTable()).getByRole('button', { name: /^Cassiopeia A/ }));
    const detail = within(await screen.findByRole('complementary', { name: /Cassiopeia A/ }));
    expect(detail.getByText('Dish pointing is off.')).toBeTruthy();
    await user.click(detail.getByRole('button', { name: 'Point dishes at this source' }));

    expect(screen.getByRole('checkbox', { name: 'Apply dish pointing' })).toHaveProperty('checked', true);
    expect(screen.getByRole('radio', { name: 'North' })).toHaveProperty('checked', true);
    expect(screen.getByRole('textbox', { name: 'Beam width (HPBW)' })).toHaveProperty('value', '5.0');
    expect(savedPointing()).toMatchObject({ enabled: true, direction: 'north', beamWidthDeg: 5 });
    expect(detail.getByText('The dishes are centred on this transit.')).toBeTruthy();
    expect(detail.getByRole('button', { name: 'Point dishes at this source' })).toHaveProperty('disabled', true);
    await waitFor(async () => {
      expect(await scheduleNames()).toContain('Cassiopeia A');
    });
  });

  it('has no accessibility violations with pointing on', async () => {
    const { container } = await renderWithPointing(AT_CAS_A);
    await expectNoAxeViolations(container);
  }, WHOLE_PAGE_TIMEOUT_MS);
});

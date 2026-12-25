import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  controlGroup,
  expectNoAxeViolations,
  jobParams,
  renderApp,
  tableNames,
  timelineNames,
  WHOLE_PAGE_TIMEOUT_MS,
} from './test/appHarness';
import { CATALOGUE_SIZE } from './test/localData';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

const STATION = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };

describe('App: loaded', () => {
  it('shows the station, the clocks, the sky and the passes', async () => {
    const { jobs, fetched } = await renderApp();
    expect(screen.getByRole('heading', { level: 1, name: 'Sky Tracker' })).toBeTruthy();
    const station = controlGroup('Station');
    expect(station.getByText('Urania interferometer')).toBeTruthy();
    expect(station.getByText('51.190° N, 4.581° E')).toBeTruthy();
    expect(station.getByText(/1420\.4 MHz · baseline 149 wavelengths east–west/)).toBeTruthy();
    expect(screen.getByTestId('clock-lst').textContent).toMatch(/^\d\d:\d\d:\d\d$/);
    expect(screen.getByTestId('clock-time').textContent).toBe('19:00:00');
    expect(screen.getByRole('heading', { name: 'Sky over Urania interferometer' })).toBeTruthy();
    expect(screen.getByTestId('sky-summary').textContent).toMatch(/^\d+ of 49 above 20°$/);
    expect(screen.getByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();
    expect(screen.getByText('Thu 24 Dec 2026 19:00 to Fri 25 Dec 2026 19:00 CET')).toBeTruthy();
    expect(await tableNames()).toHaveLength(CATALOGUE_SIZE);
    expect(timelineNames().length).toBeGreaterThan(5);

    // One calculation each, for the station and the frozen time; nothing is fetched.
    expect(jobParams(jobs(), 'sky')).toEqual([
      { ...STATION, min_alt: 20, pointing: null, time: '2026-12-24T18:00:00Z' },
    ]);
    expect(jobParams(jobs(), 'passes')).toEqual([
      { ...STATION, min_alt: 20, pointing: null, from: '2026-12-24T18:00:00Z', hours: 24 },
    ]);
    expect(fetched()).toEqual([]);
  });

  it('works the passes out for a longer window when one is chosen', async () => {
    const { jobs, user } = await renderApp();
    await user.click(screen.getByRole('radio', { name: '7 d' }));
    await screen.findByText('Thu 24 Dec 2026 19:00 to Thu 31 Dec 2026 19:00 CET');
    expect(jobParams(jobs(), 'passes').map((params) => params.hours)).toEqual([24, 168]);
  });

  it('has no accessibility violations', async () => {
    const { container } = await renderApp();
    await expectNoAxeViolations(container);
  });
});

describe('App: minimum altitude', () => {
  it('follows the slider at once on screen but works the sky out once, when it rests', async () => {
    const { jobs } = await renderApp();
    const slider = screen.getByRole('slider', { name: 'Minimum altitude' });
    for (const value of ['30', '35', '40']) fireEvent.change(slider, { target: { value } });
    expect(controlGroup('Show').getByRole('status').textContent).toBe('40°');
    const limits = () => jobParams(jobs(), 'sky').map((params) => params.min_alt);
    expect(limits()).toEqual([20]);

    await waitFor(() => {
      expect(limits()).toEqual([20, 40]);
    });
    expect(await screen.findByTestId('dome-min-alt')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('sky-summary').textContent).toMatch(/^\d+ of 49 above 40°$/);
    });
    expect(screen.getByRole('heading', { name: 'Passes above 40°' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Only objects that reach 40°' })).toBeTruthy();
  });
});

describe('App: filters', () => {
  it('searches names and aliases, in the table, the dome and the passes', async () => {
    const { user } = await renderApp();
    await user.type(screen.getByRole('searchbox', { name: 'Search name or alias' }), '3c 461');
    expect(await tableNames()).toEqual(['Cassiopeia A']);
    expect(screen.getByText('1 of 49 objects')).toBeTruthy();
    expect(screen.getByTestId('sky-summary').textContent).toBe('1 of 1 above 20°');
    expect(timelineNames()).toEqual(['Cassiopeia A']);
    expect(
      within(screen.getByRole('group', { name: /^Sky dome/ })).queryByRole('button', { name: /^Cygnus A/ }),
    ).toBeNull();
  });

  it('filters by one or more kinds', async () => {
    const { user } = await renderApp();
    await user.click(screen.getByRole('checkbox', { name: 'Pulsar' }));
    const pulsars = ['PSR B0329+54', 'Vela pulsar'];
    expect((await tableNames()).sort()).toEqual(pulsars);
    await user.click(screen.getByRole('checkbox', { name: 'Quasar' }));
    const quasars = ['3C 138', '3C 147', '3C 196', '3C 273', '3C 279', '3C 286', '3C 380', '3C 454.3', '3C 48'];
    expect((await tableNames()).sort()).toEqual([...quasars, ...pulsars]);
    expect(screen.getByText('Kind (2 selected)')).toBeTruthy();
  });

  it('keeps only objects that reach the minimum altitude', async () => {
    const { user } = await renderApp();
    expect(await tableNames()).toContain('Centaurus A');
    await user.click(screen.getByRole('checkbox', { name: 'Only objects that reach 20°' }));
    const names = await tableNames();
    expect(names).not.toContain('Centaurus A');
    expect(names).toContain('Cassiopeia A');
  });

  it('applies a minimum flux', async () => {
    const { user } = await renderApp();
    await user.type(screen.getByRole('textbox', { name: 'Min flux at 1.4 GHz (Jy)' }), '1000');
    expect((await tableNames()).sort()).toEqual(['Cassiopeia A', 'Cygnus A']);
    expect(timelineNames().sort()).toEqual(['Cassiopeia A', 'Cygnus A']);
  });

  it('clears all filters at once and has an empty state', async () => {
    const { user } = await renderApp();
    await user.type(screen.getByRole('searchbox', { name: 'Search name or alias' }), 'no such thing');
    expect(screen.getByText('No objects match the filters.')).toBeTruthy();
    expect(screen.getByText('No passes above the minimum altitude in this window.')).toBeTruthy();
    await user.click(screen.getByText('Clear filters'));
    expect(await tableNames()).toHaveLength(CATALOGUE_SIZE);
  });
});

describe('App: time zone', () => {
  it('shows local time by default and switches every rendered time to UTC', async () => {
    const { user } = await renderApp();
    const schedule = await screen.findByRole('table', { name: /^Transit schedule/ });
    const firstTime = () => within(schedule).getAllByRole('row')[2]?.querySelector('td')?.textContent;

    expect(screen.getByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();
    expect(within(schedule).getByRole('columnheader', { name: 'Transit (CET)' })).toBeTruthy();
    expect(screen.getByTestId('playback-readout').textContent).toMatch(
      /^Thu 24 Dec 19:00 CET · LST \d\d:\d\d · start of the window$/,
    );
    const localTime = firstTime();

    await user.click(screen.getByRole('radio', { name: 'UTC' }));
    expect(screen.getByText('Thu 24 Dec 2026 18:00 UTC')).toBeTruthy();
    expect(screen.getByTestId('clock-time').textContent).toBe('18:00:00');
    expect(screen.getByTestId('playback-readout').textContent).toMatch(/^Thu 24 Dec 18:00 UTC/);
    expect(within(schedule).getByRole('columnheader', { name: 'Transit (UTC)' })).toBeTruthy();
    const utcTime = firstTime();
    expect(localTime).toMatch(/^\d\d:\d\d/);
    expect(utcTime).not.toBe(localTime);

    await user.click(screen.getByRole('radio', { name: 'Local time (CET)' }));
    expect(firstTime()).toBe(localTime);
  });
});

describe('App: theme', () => {
  it('follows the system until a theme is chosen, and remembers the choice', async () => {
    const { user } = await renderApp();
    const theme = within(screen.getByRole('group', { name: 'Theme' }));
    expect(theme.getByRole('radio', { name: 'System' })).toHaveProperty('checked', true);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);

    await user.click(theme.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('sky-tracker.theme.v1')).toBe('light');

    await user.click(theme.getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('sky-tracker.theme.v1')).toBeNull();
  });
});

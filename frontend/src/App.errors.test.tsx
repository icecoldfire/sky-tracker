import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  controlGroup,
  expectNoAxeViolations,
  jobParams,
  objectsTable,
  renderApp,
  renderAppNow,
  tableNames,
  timelineNames,
  WHOLE_PAGE_TIMEOUT_MS,
} from './test/appHarness';
import { CATALOGUE_SIZE } from './test/localData';
import { TEST_NOW_ISO } from './test/fixtures';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

const MS_PER_MINUTE = 60_000;
const ENGINE_MESSAGE = 'The calculation could not be carried out (the worker stopped).';

afterEach(() => {
  vi.useRealTimers();
});

const alertTexts = (): (string | null)[] => screen.getAllByRole('alert').map((alert) => alert.textContent);
async function retryAll(user: Awaited<ReturnType<typeof renderApp>>['user']): Promise<void> {
  for (const alert of screen.getAllByRole('alert')) {
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
  }
}

describe('App: the calculation fails', () => {
  it('says so for the sky and for the passes, each with a retry, and recovers', async () => {
    const { breakEngine, user, container } = renderAppNow({ engineBrokenBy: 'the worker stopped' });

    await screen.findByText('Could not work out the passes');
    expect(alertTexts()).toEqual([
      'Could not work out the sky' + ENGINE_MESSAGE + 'Retry',
      'Could not work out the passes' + ENGINE_MESSAGE + 'Retry',
    ]);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('group', { name: /^Sky dome/ })).toBeNull();
    // What does not depend on the calculation is there all the same.
    expect(controlGroup('Station').getByText('Urania interferometer')).toBeTruthy();
    expect(screen.getByTestId('clock-time').textContent).toBe('19:00:00');
    await expectNoAxeViolations(container);

    breakEngine(null);
    await retryAll(user);
    await objectsTable();
    await screen.findByRole('table', { name: /^Transit schedule/ });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the last good sky and passes on screen, says from when they are, and recovers', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let current = Date.parse(TEST_NOW_ISO);
    const { breakEngine, user } = await renderApp({ clock: () => new Date(current) });
    const before = await tableNames();

    breakEngine('the worker stopped');
    current += MS_PER_MINUTE;
    act(() => {
      vi.advanceTimersByTime(MS_PER_MINUTE);
    });

    await screen.findByText('Could not update the passes');
    expect(alertTexts()).toEqual([
      'Could not update the sky' + ENGINE_MESSAGE + 'Showing the sky of Thu 24 Dec 19:00 CET.' + 'Retry',
      'Could not update the passes' + ENGINE_MESSAGE + 'Showing the window starting Thu 24 Dec 19:00 CET.' + 'Retry',
    ]);
    expect(await tableNames()).toEqual(before);
    expect(timelineNames().length).toBeGreaterThan(5);
    expect(screen.getByRole('group', { name: /^Sky dome/ })).toBeTruthy();
    // The data on screen keeps the label of its own time.
    expect(screen.getByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();

    breakEngine(null);
    await retryAll(user);
    await screen.findByText('Thu 24 Dec 2026 19:01 CET');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("does not show the old site's sky when the calculation for a new site fails", async () => {
    const { breakEngine, user } = await renderApp();
    breakEngine('the worker stopped');

    await user.click(controlGroup('Station').getByRole('button', { name: 'Change location' }));
    const form = screen.getByRole('form', { name: 'Observing location' });
    const lat = within(form).getByRole('textbox', { name: /^Latitude/ });
    const lon = within(form).getByRole('textbox', { name: /^Longitude/ });
    await user.clear(lat);
    await user.type(lat, '50.85');
    await user.clear(lon);
    await user.type(lon, '4.35');
    await user.click(within(form).getByRole('button', { name: 'Save location' }));

    await screen.findByText('Could not work out the passes');
    expect(alertTexts()).toEqual([
      'Could not work out the sky' + ENGINE_MESSAGE + 'Retry',
      'Could not work out the passes' + ENGINE_MESSAGE + 'Retry',
    ]);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('group', { name: /^Sky dome/ })).toBeNull();
    expect(screen.queryByText(/Showing/)).toBeNull();
  });
});

describe('App: a time the calculation does not cover', () => {
  it('reports it, keeps the last good data and its time on screen', async () => {
    await renderApp();
    // jsdom does not enforce min/max, so this is what a hand-typed value does.
    fireEvent.change(screen.getByLabelText(/^Date and time/), { target: { value: '2050-06-01T12:00' } });

    await screen.findByText('Could not update the passes');
    expect(alertTexts()).toEqual([
      'Could not update the sky' +
        'The date must lie between the years 1800 and 2049.' +
        'Showing the sky of Thu 24 Dec 19:00 CET.' +
        'Retry',
      'Could not update the passes' +
        'The date must lie between the years 1800 and 2049.' +
        'Showing the window starting Thu 24 Dec 19:00 CET.' +
        'Retry',
    ]);
    expect(screen.getByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();
    expect(await tableNames()).toHaveLength(CATALOGUE_SIZE);
    // The dome cannot be moved to that time either: it stays where the data is.
    expect(screen.getByRole('group', { name: /^Sky dome/ })).toBeTruthy();
  });

  it('limits the picker to the years that are covered', async () => {
    await renderApp();
    const input = screen.getByLabelText(/^Date and time/);
    expect(input.getAttribute('min')).toBe('1800-01-02T00:00');
    expect(input.getAttribute('max')).toBe('2049-12-30T23:59');
    expect(input).toHaveProperty('value', '2026-12-24T19:00');
  });
});

describe('App: live refresh', () => {
  it('works the sky out once a minute in "Now" mode, pauses while hidden, and stops for a picked time', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let current = Date.parse(TEST_NOW_ISO);
    const { jobs, user } = await renderApp({ clock: () => new Date(current) });
    const skyTimes = () => jobParams(jobs(), 'sky').map((params) => params.time);
    const tick = (ms: number) => {
      current += ms;
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };
    expect(skyTimes()).toEqual(['2026-12-24T18:00:00Z']);

    tick(MS_PER_MINUTE);
    await waitFor(() => {
      expect(skyTimes()).toHaveLength(2);
    });
    expect(skyTimes()[1]).toBe('2026-12-24T18:01:00Z');
    await screen.findByText('Thu 24 Dec 2026 19:01 CET');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    tick(5 * MS_PER_MINUTE);
    expect(skyTimes()).toHaveLength(2);

    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(skyTimes()).toHaveLength(3);
    });
    expect(skyTimes()[2]).toBe('2026-12-24T18:06:00Z');

    await user.click(controlGroup('Plan for').getByRole('button', { name: 'One day later' }));
    await waitFor(() => {
      expect(skyTimes()).toHaveLength(4);
    });
    expect(skyTimes()[3]).toBe('2026-12-25T18:06:00Z');
    tick(3 * MS_PER_MINUTE);
    expect(skyTimes()).toHaveLength(4);
  });
});

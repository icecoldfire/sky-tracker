import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { controlGroup, jobParams, objectsTable, renderApp, WHOLE_PAGE_TIMEOUT_MS } from './test/appHarness';
import { TEST_NOW_ISO } from './test/fixtures';
import type { ManualFrames } from './test/frames';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
/** Real time between two frames of the stand-in scheduler. */
const FRAME_MS = 200;

afterEach(() => {
  vi.useRealTimers();
});

/** Lets `ms` of real time pass, one frame at a time. */
function watch(frames: ManualFrames, ms: number): void {
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    act(() => {
      frames.tick(FRAME_MS);
    });
  }
}
/** Starts the animation and lets its first frame, which only notes the time, pass. */
async function pressPlay(user: Awaited<ReturnType<typeof renderApp>>['user'], frames: ManualFrames): Promise<void> {
  await user.click(controlGroup('Time animation').getByRole('button', { name: 'Play' }));
  act(() => {
    frames.tick(0);
  });
}

const readout = (): string => screen.getByTestId('playback-readout').textContent;
const scrubber = () => screen.getByRole('slider', { name: 'Animated time within the window' });
const seek = (offsetMs: number): void => {
  fireEvent.change(scrubber(), { target: { value: String(offsetMs) } });
};
const domeMarker = (name: string): string | null =>
  within(screen.getByRole('group', { name: /^Sky dome/ }))
    .getByRole('button', { name: new RegExp(`^${name},`) })
    .getAttribute('aria-label');
const cursorPercent = (): number => Number.parseFloat(screen.getByTestId('timeline-cursor').style.left);

describe('App: time animation', () => {
  it('plays the window: the dome, the read-out and the timeline cursor move; the lists follow on pause', async () => {
    const { user, frames, jobs } = await renderApp();
    const bar = controlGroup('Time animation');
    expect(readout()).toMatch(/^Thu 24 Dec 19:00 CET · LST \d\d:\d\d · start of the window$/);
    expect(screen.queryByTestId('timeline-cursor')).toBeNull();
    expect(bar.getByRole('button', { name: 'Back to start' })).toHaveProperty('disabled', true);
    expect(frames.waiting()).toBe(0);
    const casAtStart = domeMarker('Cassiopeia A');

    await user.click(bar.getByRole('radio', { name: '1 hour per second' }));
    await pressPlay(user, frames);
    expect(bar.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(bar.getByRole('status').textContent).toBe('Playing at 1 hour per second');

    watch(frames, 2000);
    expect(readout()).toMatch(/^Thu 24 Dec 21:00 CET · LST \d\d:\d\d · \+2h 00m$/);
    expect(cursorPercent()).toBeCloseTo((2 / 24) * 100, 5);
    await waitFor(() => {
      expect(domeMarker('Cassiopeia A')).not.toBe(casAtStart);
    });
    // The lists and the table wait: they still show, and say, the time they were worked out for.
    expect(bar.getByText(/they follow when the animation pauses/)).toBeTruthy();
    expect(screen.getByText('Thu 24 Dec 2026 19:00 CET')).toBeTruthy();
    expect(jobParams(jobs(), 'sky')).toHaveLength(1);

    await user.click(bar.getByRole('button', { name: 'Pause' }));
    expect(bar.getByRole('status').textContent).toBe('Paused');
    expect(frames.waiting()).toBe(0);
    await screen.findByText('Thu 24 Dec 2026 21:00 CET');
    expect(jobParams(jobs(), 'sky').map((params) => params.time)).toEqual([
      '2026-12-24T18:00:00Z',
      '2026-12-24T20:00:00Z',
    ]);
    // The window itself has not moved.
    expect(jobParams(jobs(), 'passes')).toHaveLength(1);
    expect(readout()).toContain('+2h 00m');
  });

  it('stops at the end of the window, and Play starts it over', async () => {
    const { user, frames } = await renderApp();
    const bar = controlGroup('Time animation');
    await user.click(bar.getByRole('radio', { name: '6 hours per second' }));
    await pressPlay(user, frames);

    watch(frames, 5000);
    expect(bar.getByRole('status').textContent).toBe('Paused at the end of the window');
    expect(readout()).toMatch(/^Fri 25 Dec 19:00 CET · LST \d\d:\d\d · \+1d$/);
    expect(cursorPercent()).toBe(100);
    expect(bar.getByRole('button', { name: 'Step forward 10 minutes' })).toHaveProperty('disabled', true);
    expect(frames.waiting()).toBe(0);

    await pressPlay(user, frames);
    expect(readout()).toContain('start of the window');
    expect(bar.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('steps and scrubs, with the buttons, the slider and the keyboard', async () => {
    const { user, frames } = await renderApp();
    const bar = controlGroup('Time animation');
    await user.click(bar.getByRole('button', { name: 'Step forward 10 minutes' }));
    expect(readout()).toMatch(/^Thu 24 Dec 19:10 CET .* \+10m$/);
    await user.click(bar.getByRole('button', { name: 'Step back 10 minutes' }));
    expect(readout()).toContain('start of the window');

    seek(3 * MS_PER_HOUR);
    expect(readout()).toMatch(/^Thu 24 Dec 22:00 CET .* \+3h 00m$/);
    expect(scrubber().getAttribute('aria-valuetext')).toMatch(/^Thu 24 Dec 22:00 CET, sidereal time \d\d:\d\d$/);

    scrubber().focus();
    await user.keyboard('{ArrowRight}');
    expect(readout()).toContain('+3h 10m');
    await user.keyboard('{PageDown}');
    expect(readout()).toContain('+2h 10m');
    await user.keyboard('{ArrowLeft}');
    expect(readout()).toContain('+2h 00m');

    await user.keyboard(' ');
    expect(bar.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(frames.waiting()).toBe(1);
    await user.keyboard(' ');
    expect(bar.getByRole('button', { name: 'Play' })).toBeTruthy();

    await user.click(bar.getByRole('button', { name: 'Back to start' }));
    expect(readout()).toContain('start of the window');
    expect(screen.queryByTestId('timeline-cursor')).toBeNull();
  });

  it('works the lists out once for where a drag of the slider ends', async () => {
    const { jobs } = await renderApp();
    for (const hours of [1, 2, 3, 4]) seek(hours * MS_PER_HOUR);
    await screen.findByText('Thu 24 Dec 2026 23:00 CET');
    expect(jobParams(jobs(), 'sky').map((params) => params.time)).toEqual([
      '2026-12-24T18:00:00Z',
      '2026-12-24T22:00:00Z',
    ]);
    // The headline list counts from the animated time as well.
    const firstHeadline = within(screen.getByRole('region', { name: /^Next transits · / })).getAllByRole('listitem')[0];
    expect(firstHeadline?.textContent).toMatch(/· in \d+m|· in \dh \d\dm/);
  });

  it('goes back to the start when another time or window is planned', async () => {
    const { user } = await renderApp();
    const plan = controlGroup('Plan for');

    seek(3 * MS_PER_HOUR);
    await user.click(plan.getByRole('button', { name: 'One day later' }));
    expect(readout()).toMatch(/^Fri 25 Dec 19:00 CET .* start of the window$/);

    seek(3 * MS_PER_HOUR);
    await user.click(plan.getByRole('radio', { name: '48 h' }));
    expect(readout()).toMatch(/^Fri 25 Dec 19:00 CET .* start of the window$/);
    expect(scrubber().getAttribute('max')).toBe(String(48 * MS_PER_HOUR));

    seek(3 * MS_PER_HOUR);
    await user.click(plan.getByRole('button', { name: 'Now' }));
    expect(readout()).toMatch(/^Thu 24 Dec 19:00 CET .* start of the window$/);
  });

  it('goes back to the start when the site changes', async () => {
    localStorage.setItem(
      'sky-tracker.site.v1',
      JSON.stringify({ name: 'Back garden', lat: 50.85, lon: 4.35, elevationM: 60 }),
    );
    const { user } = await renderApp();
    seek(3 * MS_PER_HOUR);
    expect(readout()).toContain('+3h 00m');

    await user.click(controlGroup('Station').getByRole('button', { name: 'Change location' }));
    await user.click(screen.getByRole('button', { name: 'Reset to the station' }));
    expect(readout()).toContain('start of the window');
    await objectsTable();
  });

  it('holds the window still under a running animation in "Now" mode, and follows the clock again at the start', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let current = Date.parse(TEST_NOW_ISO);
    const { user, frames, jobs } = await renderApp({ clock: () => new Date(current) });
    const passStarts = () => jobParams(jobs(), 'passes').map((params) => params.from);
    const minutePasses = () => {
      current += MS_PER_MINUTE;
      act(() => {
        vi.advanceTimersByTime(MS_PER_MINUTE);
      });
    };

    await pressPlay(user, frames);
    watch(frames, 1000);
    minutePasses();
    // The clock in the top bar goes on; the window that is being played does not move.
    expect(screen.getByTestId('clock-time').textContent).toBe('19:01:00');
    expect(readout()).toMatch(/^Thu 24 Dec 19:10 CET/);
    expect(passStarts()).toEqual(['2026-12-24T18:00:00Z']);
    expect(controlGroup('Plan for').getByLabelText('Date and time (CET)')).toHaveProperty('value', '2026-12-24T19:00');

    await user.click(controlGroup('Time animation').getByRole('button', { name: 'Back to start' }));
    await waitFor(() => {
      expect(passStarts()).toEqual(['2026-12-24T18:00:00Z', '2026-12-24T18:01:00Z']);
    });
    expect(readout()).toMatch(/^Thu 24 Dec 19:01 CET .* start of the window$/);
  });

  it('pauses when the page is hidden', async () => {
    const { user, frames } = await renderApp();
    await pressPlay(user, frames);
    watch(frames, 400);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const bar = controlGroup('Time animation');
    expect(bar.getByRole('button', { name: 'Play' })).toBeTruthy();
    expect(bar.getByRole('status').textContent).toBe('Paused');
    expect(frames.waiting()).toBe(0);
  });

  it('with reduced motion: starts nothing by itself and plays in steps of a second', async () => {
    const { user, frames } = await renderApp({ reducedMotion: true });
    expect(frames.waiting()).toBe(0);
    expect(controlGroup('Time animation').getByRole('button', { name: 'Play' })).toBeTruthy();

    await pressPlay(user, frames);
    watch(frames, 800);
    expect(readout()).toContain('start of the window');
    watch(frames, 200);
    expect(readout()).toContain('+10m');
    watch(frames, 800);
    expect(readout()).toContain('+10m');
    watch(frames, 200);
    expect(readout()).toContain('+20m');
  });
});

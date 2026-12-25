import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TimeZoneMode } from '../lib/format';
import { createPlaybackController } from '../lib/playbackController';
import { expectNoAxeViolations, renderWithSkyData, setupUser } from '../test/appHarness';
import { fakeSkyData } from '../test/fakeSkyData';
import { TEST_NOW_ISO } from '../test/fixtures';
import { manualFrames } from '../test/frames';
import { PlaybackBar } from './PlaybackBar';

const MS_PER_HOUR = 3_600_000;
const WINDOW_MS = 24 * MS_PER_HOUR;
const PLAN_MS = Date.parse(TEST_NOW_ISO);
const LON = 4.581456;
/** Real time between two frames of the stand-in scheduler. */
const FRAME_MS = 250;

function renderBar({ reducedMotion = false, tz = 'utc' }: { reducedMotion?: boolean; tz?: TimeZoneMode } = {}) {
  const frames = manualFrames();
  const controller = createPlaybackController({
    scheduler: frames.scheduler,
    windowMs: WINDOW_MS,
    prefersReducedMotion: () => reducedMotion,
  });
  // A sidereal clock that runs at the rate of the ordinary one keeps the read-out predictable.
  const skyData = fakeSkyData({ siderealHoursAt: (_lon, time) => (time.getTime() - PLAN_MS) / MS_PER_HOUR });
  const view = renderWithSkyData(
    <PlaybackBar controller={controller} planMs={PLAN_MS} lonDeg={LON} tz={tz} />,
    skyData,
  );
  /** Lets `ms` of real time pass, one frame at a time. */
  const watch = (ms: number): void => {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      act(() => {
        frames.tick(FRAME_MS);
      });
    }
  };
  /** Presses Play and lets the first frame, which only notes the time, pass. */
  const play = async (): Promise<void> => {
    await user.click(screen.getByRole('button', { name: 'Play' }));
    act(() => {
      frames.tick(0);
    });
  };
  const user = setupUser();
  return { controller, frames, watch, play, user, ...view };
}

const readout = (): string => screen.getByTestId('playback-readout').textContent;
const scrubber = () => screen.getByRole('slider', { name: 'Animated time within the window' });
const status = (): string => screen.getByRole('status').textContent;
const button = (name: string) => screen.getByRole('button', { name });

describe('PlaybackBar', () => {
  it('rests at the start of the window, with nothing running', () => {
    const { frames } = renderBar();
    expect(screen.getByRole('group', { name: 'Time animation' })).toBeTruthy();
    expect(readout()).toBe('Thu 24 Dec 18:00 UTC · LST 00:00 · start of the window');
    expect(scrubber()).toHaveProperty('value', '0');
    expect(scrubber().getAttribute('max')).toBe(String(WINDOW_MS));
    expect(status()).toBe('Paused');
    expect(button('Back to start')).toHaveProperty('disabled', true);
    expect(button('Step back 10 minutes')).toHaveProperty('disabled', true);
    expect(button('Step forward 10 minutes')).toHaveProperty('disabled', false);
    expect(screen.getByRole('radio', { name: '10 minutes per second' })).toHaveProperty('checked', true);
    expect(frames.waiting()).toBe(0);
  });

  it('shows the read-out in the chosen zone', () => {
    renderBar({ tz: 'local' });
    expect(readout()).toBe('Thu 24 Dec 19:00 CET · LST 00:00 · start of the window');
  });

  it('plays at the chosen speed and pauses', async () => {
    const { user, watch, play, frames } = renderBar();
    await play();
    expect(button('Pause')).toBeTruthy();
    expect(status()).toBe('Playing at 10 minutes per second');
    expect(screen.getByText(/they follow when the animation pauses/)).toBeTruthy();

    watch(3000);
    expect(readout()).toBe('Thu 24 Dec 18:30 UTC · LST 00:30 · +30m');
    expect(scrubber()).toHaveProperty('value', String(MS_PER_HOUR / 2));

    await user.click(screen.getByRole('radio', { name: '1 hour per second' }));
    expect(status()).toBe('Playing at 1 hour per second');
    watch(1000);
    expect(readout()).toBe('Thu 24 Dec 19:30 UTC · LST 01:30 · +1h 30m');

    await user.click(button('Pause'));
    expect(status()).toBe('Paused');
    // The note is always there: one that came and went would move the page at every Play and Pause.
    expect(screen.getByText(/they follow when the animation pauses/)).toBeTruthy();
    expect(frames.waiting()).toBe(0);
    expect(readout()).toContain('+1h 30m');
  });

  it('stops at the end of the window without starting over, and starts over on Play', async () => {
    const { user, watch, play, frames, controller } = renderBar();
    await user.click(screen.getByRole('radio', { name: '6 hours per second' }));
    await play();
    watch(4000);
    expect(status()).toBe('Paused at the end of the window');
    expect(readout()).toBe('Fri 25 Dec 18:00 UTC · LST 00:00 · +1d');
    expect(button('Play')).toBeTruthy();
    expect(button('Step forward 10 minutes')).toHaveProperty('disabled', true);
    expect(frames.waiting()).toBe(0);
    // More frames change nothing: there is no loop.
    watch(1000);
    expect(controller.getSnapshot().offsetMs).toBe(WINDOW_MS);

    await play();
    expect(readout()).toContain('start of the window');
    expect(status()).toBe('Playing at 6 hours per second');
  });

  it('steps with the buttons and returns to the start', async () => {
    const { user } = renderBar();
    await user.click(button('Step forward 10 minutes'));
    await user.click(button('Step forward 10 minutes'));
    expect(readout()).toContain('+20m');
    await user.click(button('Step back 10 minutes'));
    expect(readout()).toContain('+10m');
    await user.click(button('Back to start'));
    expect(readout()).toContain('start of the window');
    expect(button('Back to start')).toHaveProperty('disabled', true);
  });

  it('scrubs with the slider, which says the time it is at', () => {
    renderBar();
    fireEvent.change(scrubber(), { target: { value: String(5 * MS_PER_HOUR) } });
    expect(readout()).toBe('Thu 24 Dec 23:00 UTC · LST 05:00 · +5h 00m');
    expect(scrubber().getAttribute('aria-valuetext')).toBe('Thu 24 Dec 23:00 UTC, sidereal time 05:00');
  });

  it('is worked with the keyboard from the slider: space plays, arrows and page keys scrub', async () => {
    const { user, frames } = renderBar();
    scrubber().focus();
    await user.keyboard('{ArrowRight}{ArrowUp}');
    expect(readout()).toContain('+20m');
    await user.keyboard('{PageUp}');
    expect(readout()).toContain('+1h 20m');
    await user.keyboard('{ArrowLeft}{ArrowDown}{PageDown}');
    expect(readout()).toContain('start of the window');

    await user.keyboard(' ');
    expect(status()).toBe('Playing at 10 minutes per second');
    expect(frames.waiting()).toBe(1);
    await user.keyboard(' ');
    expect(status()).toBe('Paused');
    // Other keys are left to the browser.
    await user.keyboard('a');
    expect(status()).toBe('Paused');
  });

  it('with reduced motion, moves once a second instead of every frame', async () => {
    const { watch, play } = renderBar({ reducedMotion: true });
    await play();
    watch(750);
    expect(readout()).toContain('start of the window');
    watch(250);
    expect(readout()).toContain('+10m');
    watch(750);
    expect(readout()).toContain('+10m');
    watch(250);
    expect(readout()).toContain('+20m');
  });

  it('announces playing and pausing, not every frame', async () => {
    const { watch, play } = renderBar();
    const announced: string[] = [];
    const observer = new MutationObserver(() => {
      announced.push(status());
    });
    observer.observe(screen.getByRole('status'), { characterData: true, childList: true, subtree: true });
    await play();
    watch(2000);
    await Promise.resolve();
    observer.disconnect();
    expect(announced).toEqual(['Playing at 10 minutes per second']);
  });

  it('has no accessibility violations, paused and playing', async () => {
    const { container, play } = renderBar();
    await expectNoAxeViolations(container);
    await play();
    await expectNoAxeViolations(container);
  });
});

import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { InstantPosition } from '../astro/service';
import { createPlaybackController } from '../lib/playbackController';
import type { SkyObject } from '../model/types';
import { SkyDataError } from '../skyData/skyData';
import type { InstantParams, SkyData } from '../skyData/skyData';
import { renderWithSkyData } from '../test/appHarness';
import { fakeSkyData } from '../test/fakeSkyData';
import { makePosition, TEST_NOW_ISO } from '../test/fixtures';
import { manualFrames } from '../test/frames';
import { LiveDome } from './LiveDome';

const MS_PER_HOUR = 3_600_000;
const PLAN_MS = Date.parse(TEST_NOW_ISO);
const OBSERVER = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };
const POSITIONS = [
  makePosition({ id: 'a', name: 'Alpha', aliases: [] }, { alt_deg: 50, az_deg: 90 }),
  makePosition({ id: 'b', name: 'Beta', aliases: [] }, { alt_deg: 30, az_deg: 200 }),
];
/** A sky in which everything sinks ten degrees an hour and drifts fifteen degrees west. */
const sinking = (objects: readonly SkyObject[], { time }: InstantParams): Promise<InstantPosition[]> => {
  const hours = (time.getTime() - PLAN_MS) / MS_PER_HOUR;
  const found = objects.map((object, index) => ({
    id: object.id,
    ra_deg: 10,
    dec_deg: 20,
    alt_deg: (POSITIONS[index]?.alt_deg ?? 0) - 10 * hours,
    az_deg: (POSITIONS[index]?.az_deg ?? 0) + 15 * hours,
    hour_angle_deg: 15 * hours,
  }));
  return Promise.resolve(found);
};

function renderDome(positions = vi.fn<SkyData['positions']>(sinking)) {
  const frames = manualFrames();
  const controller = createPlaybackController({
    scheduler: frames.scheduler,
    windowMs: 24 * MS_PER_HOUR,
    prefersReducedMotion: () => false,
  });
  const view = renderWithSkyData(
    <LiveDome
      controller={controller}
      positions={POSITIONS}
      observer={OBSERVER}
      planMs={PLAN_MS}
      minAlt={20}
      beam={null}
      selectedId={null}
      onSelect={vi.fn()}
    />,
    fakeSkyData({ positions }),
  );
  return { controller, frames, positions, ...view };
}
const marker = (name: string): string | null =>
  within(screen.getByRole('group', { name: /^Sky dome/ }))
    .getByRole('button', { name: new RegExp(`^${name},`) })
    .getAttribute('aria-label');

/** Waits until the marker of `name` says `expected`. */
const markerSays = (name: string, expected: string): Promise<void> =>
  waitFor(() => {
    expect(marker(name)).toBe(expected);
  });

describe('LiveDome', () => {
  it('shows the objects where it was given them until it knows better, and asks for the start of the window', async () => {
    const { positions } = renderDome();
    expect(marker('Alpha')).toBe('Alpha, Supernova remnant, altitude 50.0°, azimuth 90.0°');
    expect(positions).toHaveBeenLastCalledWith(
      POSITIONS.map((position) => position.object),
      { ...OBSERVER, time: new Date(PLAN_MS) },
      expect.any(AbortSignal),
    );
    await markerSays('Alpha', 'Alpha, Supernova remnant, altitude 50.0°, azimuth 90.0°');
  });

  it('moves the markers to the animated time, and marks what sinks below the limit', async () => {
    const { controller } = renderDome();
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: 2 * MS_PER_HOUR });
    });
    await markerSays('Alpha', 'Alpha, Supernova remnant, altitude 30.0°, azimuth 120.0°');
    expect(marker('Beta')).toBe('Beta, Supernova remnant, altitude 10.0°, azimuth 230.0°, below minimum altitude');
  });

  it('follows the frames while playing', async () => {
    const { controller, frames } = renderDome();
    act(() => {
      controller.dispatch({ type: 'setSpeed', speedId: '1h' });
      controller.dispatch({ type: 'play' });
    });
    act(() => {
      frames.tick(0);
    });
    for (const expected of ['49.0°', '48.0°', '47.0°']) {
      act(() => {
        frames.tick(100);
      });
      await waitFor(() => {
        expect(marker('Alpha')).toContain(`altitude ${expected}`);
      });
    }
  });

  it('asks for one instant at a time and skips the frames that passed meanwhile', async () => {
    const answers: (() => void)[] = [];
    const slow = vi.fn<SkyData['positions']>(
      (objects, params) =>
        new Promise((resolve) => {
          answers.push(() => {
            void sinking(objects, params).then(resolve);
          });
        }),
    );
    const { controller } = renderDome(slow);
    for (const hours of [1, 2, 3]) {
      act(() => {
        controller.dispatch({ type: 'seek', offsetMs: hours * MS_PER_HOUR });
      });
    }
    expect(slow).toHaveBeenCalledOnce();
    answers[0]?.();
    await waitFor(() => {
      expect(slow).toHaveBeenCalledTimes(2);
    });
    expect(slow.mock.lastCall?.[1].time.getTime()).toBe(PLAN_MS + 3 * MS_PER_HOUR);
    answers[1]?.();
    await markerSays('Alpha', 'Alpha, Supernova remnant, altitude 20.0°, azimuth 135.0°');
  });

  it('keeps the positions it was given when the animated time is outside what can be computed', async () => {
    const { controller, positions } = renderDome();
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: MS_PER_HOUR });
    });
    await markerSays('Alpha', 'Alpha, Supernova remnant, altitude 40.0°, azimuth 105.0°');

    positions.mockRejectedValue(
      new SkyDataError('invalid_input', {
        code: 'calculation_input',
        reason: { code: 'year_range', field: 'time', min: 1800, max: 2049 },
      }),
    );
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: 2 * MS_PER_HOUR });
    });
    await markerSays('Alpha', 'Alpha, Supernova remnant, altitude 50.0°, azimuth 90.0°');
  });

  it('stops asking when it goes away', () => {
    const signals: AbortSignal[] = [];
    const never = vi.fn<SkyData['positions']>((_objects, _params, signal) => {
      signals.push(signal);
      return new Promise<InstantPosition[]>(() => undefined);
    });
    renderDome(never).unmount();
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
  });
});

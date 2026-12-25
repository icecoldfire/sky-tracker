import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Standing } from '../lib/answer';
import type { WindowBeam } from '../lib/beamSchedule';
import type { Pass, WindowCulmination } from '../model/types';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import {
  CIRCUMPOLAR_CULMINATIONS,
  CIRCUMPOLAR_PASS,
  CROSSING_IN_PROGRESS,
  makeCrossing,
  makePass,
  makeTransit,
  makeWindowCulmination,
  PASS_IN_PROGRESS,
  TEST_NOW_ISO,
} from '../test/fixtures';
import { BeamHeadlines } from './BeamHeadlines';

/** A beam at 60° south with the culminations given. */
const beamWith = (...culminations: WindowCulmination[]): WindowBeam => ({
  pointing: { elevationDeg: 60, direction: 'south', beamWidthDeg: 5 },
  latDeg: 51.190437,
  culminations,
});

/** One pass with one transit; `altDeg` on the southern meridian. */
const pass = (id: string, name: string, time: string, altDeg: number) =>
  makePass(
    { id, name, aliases: [], kind: 'quasar' },
    { transits: [makeTransit(time, { alt_deg: altDeg, az_deg: 180 })] },
  );

const PASSES = [
  pass('past', 'Already Over', '2026-12-24T17:00:00Z', 61),
  pass('miss', 'Near Miss', '2026-12-24T19:30:00Z', 50.8),
  pass('in', 'In Beam', '2026-12-24T21:00:00Z', 61),
  pass('late', 'Late In Beam', '2026-12-25T03:00:00Z', 59),
];

/** The culmination of such a pass, in the beam from ten minutes before to ten minutes after it. */
function culmination(id: string, name: string, time: string, altDeg: number, offset: Partial<WindowCulmination> = {}) {
  const at = (minutes: number): string => new Date(Date.parse(time) + minutes * 60_000).toISOString();
  return makeWindowCulmination(
    { id, name, aliases: [], kind: 'quasar' },
    {
      transit: makeTransit(time, { alt_deg: altDeg, az_deg: 180 }),
      offset_deg: Math.abs(altDeg - 60),
      offset_direction: altDeg < 60 ? 'lower' : 'higher',
      crossing: makeCrossing(at(-10), at(10)),
      ...offset,
    },
  );
}

const BEAM = beamWith(
  culmination('miss', 'Near Miss', '2026-12-24T19:30:00Z', 50.8, { crossing: { kind: 'miss' } }),
  culmination('in', 'In Beam', '2026-12-24T21:00:00Z', 61),
  culmination('late', 'Late In Beam', '2026-12-25T03:00:00Z', 59),
);

function renderHeadlines(
  passes: readonly Pass[] | undefined,
  beam: WindowBeam | null,
  timeIso = TEST_NOW_ISO,
  { standing = 'current', beamFailed = false }: { standing?: Standing; beamFailed?: boolean } = {},
) {
  const onSelect = vi.fn();
  const view = renderUi(
    <BeamHeadlines
      state={{ standing, slow: false }}
      beamFailed={beamFailed}
      passes={passes}
      beam={beam}
      timeIso={timeIso}
      end="Fri 25 Dec 18:00 UTC"
      tz="utc"
      zoneName="UTC"
      onSelect={onSelect}
    />,
  );
  return { onSelect, user: setupUser(), ...view };
}
const items = (): string[] => screen.getAllByRole('listitem').map((item) => item.textContent);
const names = (): string[] => screen.getAllByRole('button').map((button) => button.textContent);

describe('BeamHeadlines', () => {
  it('without dish pointing, lists the next transits with time, countdown and altitude', () => {
    renderHeadlines(PASSES, null);
    expect(screen.getByRole('heading', { name: 'Next transits · until Fri 25 Dec 18:00 UTC' })).toBeTruthy();
    expect(names()).toEqual(['Near Miss', 'In Beam', 'Late In Beam']);
    expect(items()[0]).toBe('Near Miss' + '19:30 UTC' + 'Quasar · in 1h 30m' + 'at 50.8° S');
    // A transit on another day than the one shown says which.
    expect(items()[2]).toContain('Fri 03:00 UTC');
  });

  it('with dish pointing, lists only what crosses the beam, with the time in the beam first', () => {
    renderHeadlines(PASSES, BEAM);
    expect(screen.getByRole('heading', { name: 'Through the beam · until Fri 25 Dec 18:00 UTC' })).toBeTruthy();
    expect(names()).toEqual(['In Beam', 'Late In Beam']);
    const [first] = screen.getAllByRole('listitem');
    const window = first?.querySelector('.in-beam');
    expect(window?.textContent).toBe('20:50 \u2013 21:10');
    expect(first?.textContent).toMatch(/Quasar · transit 21:00 UTC at 61\.0°off centre: 1\.0° higher · 20m$/);
  });

  it('counts from the instant the page shows: what is over by then is left out', () => {
    renderHeadlines(PASSES, null, '2026-12-24T20:00:00Z');
    expect(names()).toEqual(['In Beam', 'Late In Beam']);
    expect(items()[0]).toContain('in 1h 00m');
  });

  it('shows five in full and says how many more the schedule has', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      pass(`s${i}`, `Source ${i}`, `2026-12-24T2${i % 4}:${10 + i}:00Z`, 61),
    );
    renderHeadlines(
      many,
      beamWith(...many.map(({ object: { id, name }, transits }) => culmination(id, name, transits[0]?.time ?? '', 61))),
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText(/^and 3 more in the/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'transit schedule' }).getAttribute('href')).toBe('#transit-schedule');
  });

  it('names a lower culmination as such when the dishes point below the pole', () => {
    renderHeadlines([CIRCUMPOLAR_PASS], beamWith(...CIRCUMPOLAR_CULMINATIONS));
    const [first, ...others] = items();
    expect(others).toEqual([]);
    expect(first).toBe(
      'Polar Source20:21 \u2013 21:38Quasar · lower culmination 21:00 UTC at 36.2°off centre: 0.2° higher · 1h 17m',
    );
  });

  it('lists what is still in the beam from a transit before the window', () => {
    renderHeadlines([PASS_IN_PROGRESS], beamWith(CROSSING_IN_PROGRESS));
    expect(items()[0]).toMatch(/^Cassiopeia A17:30 \u2013 18:09Supernova remnant · transit 17:50 UTC at 82\.3°/);
    expect(items()[0]).toMatch(/began before the window$/);
  });

  it('lists a crossing below the minimum altitude, without a pass, and says that it is', () => {
    renderHeadlines(
      [],
      beamWith(culmination('low', 'Low Source', '2026-12-24T21:00:00Z', 61, { below_min_alt: true })),
    );
    expect(names()).toEqual(['Low Source']);
    expect(items()[0]).toMatch(/below your minimum altitude$/);
  });

  it('lists a crossing that the end of the window cuts off, and says so', () => {
    renderHeadlines([], beamWith(culmination('late', 'Late', '2026-12-25T18:05:00Z', 61, { ends_after_window: true })));
    expect(items()[0]).toMatch(/continues beyond the window$/);
  });

  it('names a source that never leaves the beam once, also long after its culmination', () => {
    const stays = culmination('polar', 'Polar', '2026-12-24T19:00:00Z', 61, { crossing: { kind: 'stays' } });
    renderHeadlines([], beamWith(stays), '2026-12-25T12:00:00Z');
    expect(names()).toEqual(['Polar']);
    expect(items()[0]).toContain('stays in the beam');
  });

  it('keeps the list it has, marked as busy, while another one is worked out', () => {
    renderHeadlines(PASSES, BEAM, TEST_NOW_ISO, { standing: 'updating' });
    expect(names()).toEqual(['In Beam', 'Late In Beam']);
    expect(screen.getByRole('list').closest('[aria-busy="true"]')).not.toBeNull();
  });

  it('says so, instead of listing anything, when what crosses the beam could not be worked out', () => {
    renderHeadlines(PASSES, null, TEST_NOW_ISO, { standing: 'failed', beamFailed: true });
    expect(screen.getByRole('heading', { name: 'Through the beam · until Fri 25 Dec 18:00 UTC' })).toBeTruthy();
    expect(screen.getByText('Could not work out what is in the beam')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(/^Nothing crosses the beam/)).toBeNull();
  });

  it('names the end of the window, up to which the list goes, however late the time shown', () => {
    for (const timeIso of [TEST_NOW_ISO, '2026-12-25T14:00:00Z']) {
      const { unmount } = renderHeadlines(PASSES, BEAM, timeIso);
      expect(screen.getByRole('heading').textContent).toBe('Through the beam · until Fri 25 Dec 18:00 UTC');
      unmount();
    }
    renderHeadlines(PASSES, BEAM, '2026-12-25T14:00:00Z');
    expect(screen.getByText(/^Nothing crosses the beam from the time shown until Fri 25 Dec 18:00 UTC/)).toBeTruthy();
  });

  it('has its heading, and claims nothing, before there are any passes', () => {
    renderHeadlines(undefined, null, TEST_NOW_ISO, { standing: 'first' });
    expect(screen.getByRole('heading', { name: 'Next transits · until Fri 25 Dec 18:00 UTC' })).toBeTruthy();
    expect(screen.queryByText(/^No transit/)).toBeNull();
  });

  it('says what to try when nothing crosses the beam, and when nothing transits at all', () => {
    const { unmount } = renderHeadlines([pass('miss', 'Near Miss', '2026-12-24T19:30:00Z', 50.8)], beamWith());
    expect(
      screen.getByText(/^Nothing crosses the beam from the time shown until Fri 25 Dec 18:00 UTC\. Try a wider beam/),
    ).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    unmount();
    renderHeadlines([], null);
    expect(
      screen.getByText('No transit above the minimum altitude from the time shown until Fri 25 Dec 18:00 UTC.'),
    ).toBeTruthy();
  });

  it('selects an object by name and has no accessibility violations', async () => {
    const { user, onSelect, container } = renderHeadlines(PASSES, BEAM);
    await user.click(within(screen.getByRole('list')).getByRole('button', { name: 'In Beam' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('in');
    await expectNoAxeViolations(container);
  });
});

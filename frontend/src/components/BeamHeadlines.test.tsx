import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Beam } from '../lib/beamSchedule';
import type { Pass } from '../model/types';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { CIRCUMPOLAR_PASS, makePass, makeTransit, TEST_NOW_ISO } from '../test/fixtures';
import { BeamHeadlines } from './BeamHeadlines';

const LAT = 51.190437;
const BEAM: Beam = { pointing: { elevationDeg: 60, direction: 'south', beamWidthDeg: 5 }, latDeg: LAT };

/** One pass with one transit; `altDeg` on the southern meridian. */
const pass = (id: string, name: string, time: string, altDeg: number) =>
  makePass({ id, name, aliases: [], kind: 'quasar' }, { transits: [makeTransit(time, { alt_deg: altDeg, az_deg: 180 })] });

const PASSES = [
  pass('past', 'Already Over', '2026-12-24T17:00:00Z', 61),
  pass('miss', 'Near Miss', '2026-12-24T19:30:00Z', 50.8),
  pass('in', 'In Beam', '2026-12-24T21:00:00Z', 61),
  pass('late', 'Late In Beam', '2026-12-25T03:00:00Z', 59),
];

function renderHeadlines(passes: readonly Pass[], beam: Beam | null, timeIso = TEST_NOW_ISO) {
  const onSelect = vi.fn();
  const view = renderUi(
    <BeamHeadlines passes={passes} beam={beam} timeIso={timeIso} windowLabel="24 h" tz="utc" zoneName="UTC" onSelect={onSelect} />,
  );
  return { onSelect, user: setupUser(), ...view };
}
const items = (): string[] => screen.getAllByRole('listitem').map((item) => item.textContent);
const names = (): string[] => screen.getAllByRole('button').map((button) => button.textContent);

describe('BeamHeadlines', () => {
  it('without dish pointing, lists the next transits with time, countdown and altitude', () => {
    renderHeadlines(PASSES, null);
    expect(screen.getByRole('heading', { name: 'Next transits · next 24 h' })).toBeTruthy();
    expect(names()).toEqual(['Near Miss', 'In Beam', 'Late In Beam']);
    expect(items()[0]).toBe('Near Miss' + '19:30 UTC' + 'Quasar · in 1h 30m' + 'at 50.8° S');
    // A transit on another day than the one shown says which.
    expect(items()[2]).toContain('Fri 03:00 UTC');
  });

  it('with dish pointing, lists only what crosses the beam, with the time in the beam first', () => {
    renderHeadlines(PASSES, BEAM);
    expect(screen.getByRole('heading', { name: 'Through the beam · next 24 h' })).toBeTruthy();
    expect(names()).toEqual(['In Beam', 'Late In Beam']);
    const [first] = screen.getAllByRole('listitem');
    const window = first?.querySelector('.in-beam');
    expect(window?.textContent).toMatch(/^20:5\d \u2013 21:0\d$/);
    expect(first?.textContent).toMatch(/Quasar · transit 21:00 UTC at 61\.0°\+1\.0° off centre · \d+m$/);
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
    renderHeadlines(many, BEAM);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText(/^and 3 more in the/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'transit schedule' }).getAttribute('href')).toBe('#transit-schedule');
  });

  it('names a lower culmination as such when the dishes point below the pole', () => {
    const belowPole: Beam = { ...BEAM, pointing: { elevationDeg: 36, direction: 'north', beamWidthDeg: 5 } };
    renderHeadlines([CIRCUMPOLAR_PASS], belowPole);
    const [first, ...others] = items();
    expect(others).toEqual([]);
    expect(first).toMatch(
      /^Polar Source20:\d\d \u2013 21:\d\dQuasar · lower culmination 21:00 UTC at 36\.2°[+\u2212]0\.2° off centre · 1h \d\dm$/,
    );
  });

  it('says what to try when nothing crosses the beam, and when nothing transits at all', () => {
    const { unmount } = renderHeadlines([pass('miss', 'Near Miss', '2026-12-24T19:30:00Z', 50.8)], BEAM);
    expect(screen.getByText(/^Nothing crosses the beam in this window\. Try a wider beam/)).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    unmount();
    renderHeadlines([], null);
    expect(screen.getByText('No transit above the minimum altitude in this window.')).toBeTruthy();
  });

  it('selects an object by name and has no accessibility violations', async () => {
    const { user, onSelect, container } = renderHeadlines(PASSES, BEAM);
    await user.click(within(screen.getByRole('list')).getByRole('button', { name: 'In Beam' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('in');
    await expectNoAxeViolations(container);
  });
});

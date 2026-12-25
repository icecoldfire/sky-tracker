import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BeamCrossing, Position, PositionBeam } from '../model/types';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { makeCrossing, makePosition, makeWindowCulmination, TEST_NOW_ISO } from '../test/fixtures';
import { NextTransits } from './NextTransits';

/** What the sky says of the beam for an object whose next transit does this. */
const beam = (crossing: BeamCrossing): PositionBeam => ({
  next_transit: crossing,
  culmination: makeWindowCulmination({}, { crossing }),
});
const MISSES = beam({ kind: 'miss' });

const inBeam = makePosition(
  { id: 'in', name: 'In Beam', aliases: [] },
  {
    transit_alt_deg: 61,
    next_transit: '2026-12-24T21:00:00Z',
    beam: beam(makeCrossing('2026-12-24T20:50:00Z', '2026-12-24T21:10:00Z')),
  },
);
const nearMiss = makePosition(
  { id: 'near', name: 'Near Miss', aliases: [] },
  { transit_alt_deg: 50.8, next_transit: '2026-12-24T19:30:00Z', beam: MISSES },
);
const north = makePosition(
  { id: 'north', name: 'North Side', aliases: [] },
  { transit_alt_deg: 60, next_transit: '2026-12-24T20:00:00Z', beam: MISSES },
);
const tooLow = makePosition(
  { id: 'low', name: 'Too Low', aliases: [] },
  { transit_alt_deg: 8.8, next_transit: '2026-12-24T18:30:00Z' },
);

function renderNext(positions: Position[], showBeam = false) {
  const onSelect = vi.fn();
  const view = renderUi(
    <NextTransits
      state={{ standing: 'current', slow: false }}
      positions={positions}
      timeIso={TEST_NOW_ISO}
      minAlt={20}
      tz="utc"
      zoneName="UTC"
      showBeam={showBeam}
      onSelect={onSelect}
    />,
  );
  return { onSelect, user: setupUser(), ...view };
}

/** Body rows as cell texts. */
function rows(): string[][] {
  const [, ...body] = screen.getAllByRole('row');
  return body.map((row) =>
    within(row)
      .getAllByRole('cell')
      .map((cell) => cell.textContent),
  );
}
const names = (): string[] => screen.getAllByRole('rowheader').map((header) => header.textContent);

describe('NextTransits', () => {
  it('lists the next transits that clear the limit, soonest first, with time, countdown and altitude', () => {
    renderNext([inBeam, tooLow, nearMiss, north]);
    expect(screen.getByRole('heading', { name: 'Next transit of each object · above 20°' })).toBeTruthy();
    expect(names()).toEqual(['Near Miss', 'North Side', 'In Beam']);
    expect(rows()[0]).toEqual(['19:30', '1h 30m', '50.8°']);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Object',
      'Transit (UTC)',
      'In',
      'Alt',
    ]);
  });

  it('shows at most ten and points to the full schedule', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      makePosition(
        { id: `s${i}`, name: `Source ${i}`, aliases: [] },
        { next_transit: `2026-12-24T2${i % 4}:${10 + i}:00Z` },
      ),
    );
    renderNext(many);
    expect(names()).toHaveLength(10);
    expect(screen.getByRole('link', { name: 'Full schedule' }).getAttribute('href')).toBe('#transit-schedule');
  });

  it('says so when no transit clears the limit', () => {
    renderNext([tooLow]);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('No object shown here reaches 20° at its next transit.')).toBeTruthy();
  });

  it('with dish pointing on, marks the transits through the beam, in colour and in words', () => {
    renderNext([inBeam, tooLow, nearMiss, north], true);
    expect(names()).toEqual(['Near Miss', 'North Side', 'In Beam']);
    const times = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]);
    expect(times.map((cell) => cell?.textContent)).toEqual(['19:30', '20:00', '21:00 (crosses the beam)']);
    expect(times.map((cell) => cell?.classList.contains('in-beam'))).toEqual([false, false, true]);
    expect(screen.getByText(/is a transit that crosses the beam/)).toBeTruthy();
  });

  it('leaves the key out when nothing listed crosses the beam, and without pointing', () => {
    const { unmount } = renderNext([nearMiss, north], true);
    expect(screen.queryByText(/crosses the beam/)).toBeNull();
    unmount();
    renderNext([inBeam]);
    expect(screen.queryByText(/crosses the beam/)).toBeNull();
  });

  it('selects an object by name and has no accessibility violations', async () => {
    const { user, onSelect, container } = renderNext([inBeam, nearMiss], true);
    await user.click(screen.getByRole('button', { name: 'In Beam' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('in');
    await expectNoAxeViolations(container);
  });
});

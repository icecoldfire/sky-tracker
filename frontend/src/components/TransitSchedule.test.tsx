import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Pass } from '../model/types';
import type { Beam } from '../lib/beamSchedule';
import type { TimeZoneMode } from '../lib/format';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { CIRCUMPOLAR_PASS, makePass, makeTransit } from '../test/fixtures';
import { TransitSchedule } from './TransitSchedule';

const passes: Pass[] = [
  makePass(
    { id: 'cas-a', name: 'Cassiopeia A' },
    {
      start: '2026-12-24T18:00:00Z',
      end: '2026-12-26T18:00:00Z',
      starts_before_window: true,
      ends_after_window: true,
      transits: [makeTransit('2026-12-24T23:30:00Z'), makeTransit('2026-12-25T23:26:00Z')],
    },
  ),
  makePass({ id: 'vir-a', name: 'Virgo A' }, { start: '2026-12-25T02:00:00Z', end: '2026-12-25T10:00:00Z', transits: [makeTransit('2026-12-25T06:00:00Z', { alt_deg: 51.2, az_deg: 180 })] }),
  makePass({ id: 'tau-a', name: 'Taurus A' }, { transits: [] }),
];

function renderSchedule(tz: TimeZoneMode, nowIso = '2026-12-24T18:00:00Z', beam: Beam | null = null, showAll = false, listed: readonly Pass[] = passes) {
  const onShowAllChange = vi.fn<(showAll: boolean) => void>();
  const { container } = renderUi(
    <TransitSchedule
      passes={listed}
      from="2026-12-24T18:00:00Z"
      to="2026-12-26T18:00:00Z"
      nowMs={Date.parse(nowIso)}
      minAlt={20}
      tz={tz}
      zoneName={tz === 'utc' ? 'UTC' : 'CET'}
      siteLabel="Urania"
      beam={beam}
      showAll={showAll}
      onShowAllChange={onShowAllChange}
      selectedId={null}
      onSelect={vi.fn()}
    />,
  );
  return { onShowAllChange, container };
}

/** Data rows only (no header, no day separators), as text. */
function rows(): string[] {
  return screen
    .getAllByRole('row')
    .filter((row) => within(row).queryByRole('button') !== null)
    .map((row) => row.textContent);
}

describe('TransitSchedule', () => {
  it('words a pass that is open at one end as "until" or "from"', () => {
    const openStart = makePass({ id: 'a', name: 'Open Start' }, { start: '2026-12-24T18:00:00Z', end: '2026-12-24T20:30:00Z', starts_before_window: true, transits: [makeTransit('2026-12-24T19:00:00Z')] });
    const openEnd = makePass({ id: 'b', name: 'Open End' }, { start: '2026-12-25T16:15:00Z', end: '2026-12-25T18:00:00Z', ends_after_window: true, transits: [makeTransit('2026-12-25T17:00:00Z')] });
    renderUi(
      <TransitSchedule passes={[openStart, openEnd]} from="2026-12-24T18:00:00Z" to="2026-12-25T18:00:00Z" nowMs={0} minAlt={20} tz="utc" zoneName="UTC" siteLabel="Urania" beam={null} showAll={false} onShowAllChange={vi.fn()} selectedId={null} onSelect={vi.fn()} />,
    );
    const [first, second] = rows();
    expect(first).toMatch(/until 20:30$/);
    expect(second).toMatch(/from 16:15$/);
  });

  it('lists one row per transit in time order, skipping passes without one', () => {
    renderSchedule('utc');
    const list = rows();
    expect(list).toHaveLength(3);
    expect(list[0]).toContain('23:30');
    expect(list[0]).toContain('Cassiopeia A');
    expect(list[1]).toContain('06:00');
    expect(list[1]).toContain('Virgo A');
    expect(list[2]).toContain('23:26');
    expect(list[2]).toContain('Cassiopeia A');
    expect(screen.queryByText('Taurus A')).toBeNull();
  });

  it('shows altitude, direction in words, and the pass window with open ends', () => {
    renderSchedule('utc');
    const [first, second] = rows();
    expect(first).toContain('82.3°');
    expect(first).toContain('N north');
    expect(first).toContain('always up');
    expect(document.body.textContent).not.toContain('\u2026');
    expect(document.body.textContent).not.toContain('beyond the window');
    expect(second).toContain('51.2°');
    expect(second).toContain('S south');
    expect(second).toContain('02:00 \u2013 10:00');
  });

  it('groups by calendar day in the chosen zone and converts the times', () => {
    renderSchedule('utc');
    expect(screen.getAllByRole('rowgroup').length).toBeGreaterThan(0);
    expect(screen.getByText('Thu 24 Dec')).toBeTruthy();
    expect(screen.getByText('Fri 25 Dec')).toBeTruthy();
  });

  it('moves a late-evening UTC transit to the next local day', () => {
    renderSchedule('local');
    // 23:30 UTC on the 24th is 00:30 CET on the 25th; 23:26 UTC on the 25th is 00:26 on the 26th.
    expect(screen.queryByText('Thu 24 Dec')).toBeNull();
    expect(screen.getByText('Sat 26 Dec')).toBeTruthy();
    expect(rows()[0]).toContain('00:30');
    expect(screen.getByRole('columnheader', { name: 'Transit (CET)' })).toBeTruthy();
  });

  it('heads the sheet with site, window, zone and altitude limit', () => {
    renderSchedule('utc');
    expect(screen.getByText('Urania · Thu 24 Dec 2026 18:00 to Sat 26 Dec 2026 18:00 UTC · transits above 20°')).toBeTruthy();
  });

  it('flags transits that are already over', () => {
    renderSchedule('utc', '2026-12-25T00:00:00Z');
    const list = rows();
    expect(list[0]).toContain('passed');
    expect(list[1]).not.toContain('passed');
  });

  describe('with dish pointing on', () => {
    // 82° above the northern horizon: Cassiopeia A (82.3° north) is 0.3° south of the beam centre.
    const beam: Beam = { pointing: { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 }, latDeg: 51.190437 };

    it('lists only the transits through the beam, counts them, and adds offset and in-beam times', () => {
      renderSchedule('utc', undefined, beam);
      expect(screen.getByRole('status').textContent).toBe('2 of 3 transits cross the beam');
      expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Transit (UTC)',
        'Object',
        'Transit alt',
        'Direction',
        'Above limit',
        'Offset',
        'In beam',
      ]);
      const list = rows();
      expect(list).toHaveLength(2);
      expect(list.every((row) => row.includes('Cassiopeia A'))).toBe(true);
      // Declination 59.5°: the 5° beam takes about 39 minutes to drift across.
      expect(list[0]).toMatch(/\u22120\.3°23:10 \u2013 23:49$/);
      expect(screen.queryByText('Virgo A')).toBeNull();
    });

    it('shows every transit, with the misses marked, when asked', () => {
      renderSchedule('utc', undefined, beam, true);
      const list = rows();
      expect(list).toHaveLength(3);
      expect(list[1]).toContain('Virgo A');
      expect(list[1]).toMatch(/\u221246\.8°\u2014misses the beam$/);
      expect(screen.getByRole('status').textContent).toBe('2 of 3 transits cross the beam');
      const beamRows = screen.getAllByRole('row').filter((row) => row.className.includes('schedule__row--beam'));
      expect(beamRows).toHaveLength(2);
    });

    it('lists the lower culmination, marked as such, when the dishes point below the pole', () => {
      const belowPole: Beam = { ...beam, pointing: { elevationDeg: 36, direction: 'north', beamWidthDeg: 5 } };
      renderSchedule('utc', undefined, belowPole, true, [CIRCUMPOLAR_PASS]);
      const [lower, upper, ...others] = rows();
      expect(others).toEqual([]);
      expect(lower).toMatch(/^21:00Polar Source36\.2°N northlower culmination/);
      expect(lower).not.toContain('misses the beam');
      expect(upper).toMatch(/^08:58Polar Source66\.2°N north/);
      expect(upper).toContain('misses the beam');
      expect(upper).not.toContain('lower culmination');
      expect(screen.getByRole('status').textContent).toBe('1 of 2 transits cross the beam');
    });

    it('reports the "Show all transits" toggle', async () => {
      const { onShowAllChange } = renderSchedule('utc', undefined, beam);
      const toggle = screen.getByRole('checkbox', { name: 'Show all transits' });
      expect(toggle).toHaveProperty('checked', false);
      await setupUser().click(toggle);
      expect(onShowAllChange).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('puts the pointing and the beam in the heading of the printed sheet', () => {
      renderSchedule('utc', undefined, beam);
      expect(
        screen.getByText(
          'Urania · Thu 24 Dec 2026 18:00 to Sat 26 Dec 2026 18:00 UTC · transits above 20° · dishes at 82.0° north (declination +59.2°), beam 5.0°',
        ),
      ).toBeTruthy();
    });

    it('suggests a way out when nothing crosses the beam, and keeps the toggle', () => {
      const away: Beam = { ...beam, pointing: { ...beam.pointing, elevationDeg: 30, direction: 'south' } };
      renderSchedule('utc', undefined, away);
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe('0 of 3 transits cross the beam');
      expect(screen.getByText(/^Nothing crosses the beam in this window\. Try a longer window or a wider beam/)).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Show all transits' })).toBeTruthy();
    });

    it('has no accessibility violations', async () => {
      const { container } = renderSchedule('utc', undefined, beam, true);
      await expectNoAxeViolations(container);
    });
  });
});

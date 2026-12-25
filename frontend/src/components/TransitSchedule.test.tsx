import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Pass } from '../model/types';
import type { WindowBeam } from '../lib/beamSchedule';
import type { TimeZoneMode } from '../lib/format';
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
} from '../test/fixtures';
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
  makePass(
    { id: 'vir-a', name: 'Virgo A' },
    {
      start: '2026-12-25T02:00:00Z',
      end: '2026-12-25T10:00:00Z',
      transits: [makeTransit('2026-12-25T06:00:00Z', { alt_deg: 51.2, az_deg: 180 })],
    },
  ),
  makePass({ id: 'tau-a', name: 'Taurus A' }, { transits: [] }),
];

function renderSchedule(
  tz: TimeZoneMode,
  nowIso = '2026-12-24T18:00:00Z',
  beam: WindowBeam | null = null,
  showAll = false,
  listed: readonly Pass[] = passes,
) {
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

/** Dishes 82° up in the north, with nothing in the window yet. */
const NORTH: WindowBeam = {
  pointing: { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 },
  latDeg: 51.190437,
  culminations: [],
};

/** Data rows only (no header, no day separators), as text. */
function rows(): string[] {
  return screen
    .getAllByRole('row')
    .filter((row) => within(row).queryByRole('button') !== null)
    .map((row) => row.textContent);
}

describe('TransitSchedule', () => {
  it('lists a crossing that is in progress when the window opens, as passed only once it has left the beam', () => {
    renderSchedule('utc', '2026-12-24T18:00:00Z', { ...NORTH, culminations: [CROSSING_IN_PROGRESS] }, false, [
      PASS_IN_PROGRESS,
    ]);
    const row = screen.getByRole('button', { name: 'Cassiopeia A' }).closest('tr');
    // It culminated at 17:50, before the window, and is still being recorded.
    expect(row?.textContent).toMatch(/^17:50Cassiopeia A.*17:30 \u2013 18:09began before the window$/);
    expect(row?.classList.contains('schedule__row--past')).toBe(false);
  });

  it('counts a row with a crossing as passed from the moment the object leaves the beam', () => {
    const beam = { ...NORTH, culminations: [CROSSING_IN_PROGRESS] };
    renderSchedule('utc', '2026-12-24T18:09:41Z', beam, false, [PASS_IN_PROGRESS]);
    expect(rows()).toEqual([expect.stringMatching(/^17:50 passed/)]);
  });

  it('words a pass that is open at one end as "until" or "from"', () => {
    const openStart = makePass(
      { id: 'a', name: 'Open Start' },
      {
        start: '2026-12-24T18:00:00Z',
        end: '2026-12-24T20:30:00Z',
        starts_before_window: true,
        transits: [makeTransit('2026-12-24T19:00:00Z')],
      },
    );
    const openEnd = makePass(
      { id: 'b', name: 'Open End' },
      {
        start: '2026-12-25T16:15:00Z',
        end: '2026-12-25T18:00:00Z',
        ends_after_window: true,
        transits: [makeTransit('2026-12-25T17:00:00Z')],
      },
    );
    renderUi(
      <TransitSchedule
        passes={[openStart, openEnd]}
        from="2026-12-24T18:00:00Z"
        to="2026-12-25T18:00:00Z"
        nowMs={0}
        minAlt={20}
        tz="utc"
        zoneName="UTC"
        siteLabel="Urania"
        beam={null}
        showAll={false}
        onShowAllChange={vi.fn()}
        selectedId={null}
        onSelect={vi.fn()}
      />,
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
    expect(
      screen.getByText('Urania · Thu 24 Dec 2026 18:00 to Sat 26 Dec 2026 18:00 UTC · transits above 20°'),
    ).toBeTruthy();
  });

  it('flags transits that are already over', () => {
    renderSchedule('utc', '2026-12-25T00:00:00Z');
    const list = rows();
    expect(list[0]).toContain('passed');
    expect(list[1]).not.toContain('passed');
  });

  describe('with dish pointing on', () => {
    const beam: WindowBeam = {
      ...NORTH,
      culminations: [
        makeWindowCulmination(
          { id: 'cas-a', name: 'Cassiopeia A' },
          {
            transit: makeTransit('2026-12-24T23:30:00Z'),
            crossing: makeCrossing('2026-12-24T23:10:20Z', '2026-12-24T23:49:40Z'),
          },
        ),
        makeWindowCulmination(
          { id: 'vir-a', name: 'Virgo A' },
          {
            transit: makeTransit('2026-12-25T06:00:00Z', { alt_deg: 51.2, az_deg: 180 }),
            offset_deg: 46.8,
            offset_direction: 'across_zenith',
            crossing: { kind: 'miss' },
          },
        ),
        makeWindowCulmination(
          { id: 'cas-a', name: 'Cassiopeia A' },
          {
            transit: makeTransit('2026-12-25T23:26:00Z'),
            crossing: makeCrossing('2026-12-25T23:06:20Z', '2026-12-25T23:45:40Z'),
          },
        ),
      ],
    };

    it('lists only the transits through the beam, counts them, and adds offset and in-beam times', () => {
      renderSchedule('utc', undefined, beam);
      expect(screen.getByRole('status').textContent).toBe('2 of 3 meridian passages are in the beam');
      expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Transit (UTC)',
        'Object',
        'Transit alt',
        'Direction',
        'Above minimum altitude',
        'Offset',
        'In beam',
      ]);
      const list = rows();
      expect(list).toHaveLength(2);
      expect(list.every((row) => row.includes('Cassiopeia A'))).toBe(true);
      expect(list[0]).toMatch(/0\.3° higher23:10 \u2013 23:49$/);
      expect(screen.queryByText('Virgo A')).toBeNull();
    });

    it('shows every transit, with the misses marked, when asked', () => {
      renderSchedule('utc', undefined, beam, true);
      const list = rows();
      expect(list).toHaveLength(3);
      expect(list[1]).toContain('Virgo A');
      expect(list[1]).toMatch(/46\.8° across the zenith\u2014misses the beam$/);
      expect(screen.getByRole('status').textContent).toBe('2 of 3 meridian passages are in the beam');
      const beamRows = screen.getAllByRole('row').filter((row) => row.className.includes('schedule__row--beam'));
      expect(beamRows).toHaveLength(2);
    });

    it('counts a row that misses the beam as passed from its transit on', () => {
      renderSchedule('utc', '2026-12-25T06:00:01Z', beam, true);
      expect(rows().map((row) => row.includes('passed'))).toEqual([true, true, false]);
    });

    it('lists the lower culmination, marked as such, when the dishes point below the pole', () => {
      const belowPole: WindowBeam = { ...beam, culminations: CIRCUMPOLAR_CULMINATIONS };
      renderSchedule('utc', undefined, belowPole, true, [CIRCUMPOLAR_PASS]);
      const [lower, upper, ...others] = rows();
      expect(others).toEqual([]);
      expect(lower).toMatch(/^21:00Polar Source36\.2°N northlower culmination/);
      expect(lower).not.toContain('misses the beam');
      expect(upper).toMatch(/^08:58Polar Source66\.2°N north/);
      expect(upper).toContain('misses the beam');
      expect(upper).not.toContain('lower culmination');
      expect(screen.getByRole('status').textContent).toBe('1 of 2 meridian passages are in the beam');
    });

    it('lists what is in the beam below the minimum altitude, and says so where the pass would be', () => {
      const low = makeWindowCulmination({ id: 'low', name: 'Low' }, { below_min_alt: true });
      renderSchedule('utc', undefined, { ...NORTH, culminations: [low] }, false, []);
      expect(rows()).toEqual([
        expect.stringMatching(/N northbelow your minimum altitude0\.3° higher20:40 \u2013 21:19$/),
      ]);
      expect(screen.getByRole('status').textContent).toBe('1 of 1 meridian passage is in the beam');
    });

    it('lists a crossing that begins in the window and culminates after it', () => {
      const late = makeWindowCulmination(
        { id: 'late', name: 'Late' },
        {
          transit: makeTransit('2026-12-26T18:10:00Z'),
          crossing: makeCrossing('2026-12-26T17:50:00Z', '2026-12-26T18:30:00Z'),
          ends_after_window: true,
        },
      );
      renderSchedule('utc', undefined, { ...NORTH, culminations: [late] }, false, []);
      expect(rows()).toEqual([
        expect.stringMatching(/outside the window0\.3° higher.*17:50 \u2013 .*18:30continues beyond the window$/),
      ]);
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
          'Urania · Thu 24 Dec 2026 18:00 to Sat 26 Dec 2026 18:00 UTC · transits above 20° and everything in the beam · dishes at 82.0° north (declination +59.2°), beam 5.0°',
        ),
      ).toBeTruthy();
    });

    it('suggests a way out when nothing crosses the beam, and keeps the toggle', () => {
      const away: WindowBeam = {
        ...beam,
        culminations: beam.culminations.map((entry) => ({ ...entry, crossing: { kind: 'miss' } })),
      };
      renderSchedule('utc', undefined, away);
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe('0 of 3 meridian passages are in the beam');
      expect(
        screen.getByText(/^Nothing crosses the beam in this window\. Try a longer window or a wider beam/),
      ).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Show all transits' })).toBeTruthy();
    });

    it('has no accessibility violations', async () => {
      const { container } = renderSchedule('utc', undefined, beam, true);
      await expectNoAxeViolations(container);
    });
  });
});

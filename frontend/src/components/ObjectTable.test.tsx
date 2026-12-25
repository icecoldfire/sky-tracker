import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Position } from '../model/types';
import { makePosition, TEST_NOW_ISO } from '../test/fixtures';
import { renderUi } from '../test/appHarness';
import { ObjectTable } from './ObjectTable';

const casA = makePosition(
  {},
  { alt_deg: 60, az_deg: 10, hour_angle_deg: -20, transit_alt_deg: 82, next_transit: '2026-12-24T19:20:00Z' },
);
const virA = makePosition(
  { id: 'vir-a', name: 'Virgo A', aliases: ['M 87'], kind: 'radio_galaxy', flux_jy_1400: 210 },
  {
    alt_deg: 12,
    az_deg: 200,
    hour_angle_deg: 40,
    transit_alt_deg: 51,
    next_transit: '2026-12-25T06:00:00Z',
    is_up: false,
  },
);
const sun = makePosition(
  {
    id: 'sun',
    name: 'Sun',
    aliases: [],
    kind: 'sun',
    flux_jy_1400: null,
    source: 'solar_system',
    ra_deg: null,
    dec_deg: null,
  },
  {
    alt_deg: -30,
    az_deg: 300,
    hour_angle_deg: 120,
    transit_alt_deg: 15,
    visibility: 'never',
    next_rise: null,
    next_set: null,
    is_up: false,
    next_transit: '2026-12-25T11:00:00Z',
  },
);

function renderTable(positions: Position[], tz: 'utc' | 'local' = 'utc') {
  const onSelect = vi.fn();
  renderUi(
    <ObjectTable
      positions={positions}
      timeIso={TEST_NOW_ISO}
      minAlt={20}
      tz={tz}
      zoneName={tz === 'utc' ? 'UTC' : 'CET'}
      selectedId={null}
      onSelect={onSelect}
    />,
  );
  return { onSelect };
}

/** Object names in displayed row order. */
function rowNames(): string[] {
  const [, ...bodyRows] = screen.getAllByRole('row');
  return bodyRows.map((row) => within(row).getByRole('button').textContent);
}

const header = (name: RegExp) => screen.getByRole('columnheader', { name });

describe('ObjectTable sorting', () => {
  it('starts sorted by altitude, highest first', () => {
    renderTable([virA, sun, casA]);
    expect(rowNames()).toEqual(['Cassiopeia A', 'Virgo A', 'Sun']);
    expect(header(/^Alt/)).toHaveProperty('ariaSort', 'descending');
  });

  it('toggles direction when the active column is clicked again', async () => {
    const user = userEvent.setup();
    renderTable([virA, sun, casA]);
    await user.click(within(header(/^Alt/)).getByRole('button'));
    expect(rowNames()).toEqual(['Sun', 'Virgo A', 'Cassiopeia A']);
    expect(header(/^Alt/)).toHaveProperty('ariaSort', 'ascending');
  });

  it.each([
    [/^Object/, ['Cassiopeia A', 'Sun', 'Virgo A'], 'ascending'],
    [/^Kind/, ['Virgo A', 'Sun', 'Cassiopeia A'], 'ascending'],
    [/^Az/, ['Cassiopeia A', 'Virgo A', 'Sun'], 'ascending'],
    [/^Meridian/, ['Cassiopeia A', 'Virgo A', 'Sun'], 'ascending'],
    [/^Transit alt/, ['Cassiopeia A', 'Virgo A', 'Sun'], 'descending'],
    [/^Next transit/, ['Cassiopeia A', 'Virgo A', 'Sun'], 'ascending'],
    [/^Flux/, ['Cassiopeia A', 'Virgo A', 'Sun'], 'descending'],
  ] as const)('sorts by the %s column', async (name, expected, direction) => {
    const user = userEvent.setup();
    renderTable([sun, virA, casA]);
    await user.click(within(header(name)).getByRole('button'));
    expect(rowNames()).toEqual(expected);
    expect(header(name)).toHaveProperty('ariaSort', direction);
    expect(header(/^Alt/)).toHaveProperty('ariaSort', 'none');
  });

  it('keeps objects without a rise/set time last', async () => {
    const user = userEvent.setup();
    renderTable([sun, virA, casA]);
    await user.click(within(header(/^Rise/)).getByRole('button'));
    expect(rowNames()).toEqual(['Cassiopeia A', 'Virgo A', 'Sun']);
  });
});

describe('ObjectTable cells', () => {
  it('marks rows by status in text, not only colour', () => {
    renderTable([casA, virA, sun]);
    const [, up, low, down] = screen.getAllByRole('row');
    expect(up?.textContent).toMatch(/^Up/);
    expect(low?.textContent).toMatch(/^Low/);
    expect(down?.textContent).toMatch(/^Below/);
    expect(up?.className).toContain('row--up');
  });

  it('shows hour angle as time to or since transit, and the headline numbers', () => {
    renderTable([casA, virA]);
    const [, first, second] = screen.getAllByRole('row');
    expect(first?.textContent).toContain('transit in 1h 20m');
    expect(first?.textContent).toContain('82.0°');
    expect(first?.textContent).toContain('19:20');
    expect(second?.textContent).toContain('transited 2h 40m ago');
    expect(second?.textContent).toContain('Fri 06:00');
  });

  it('renders times in the chosen zone', () => {
    renderTable([casA], 'local');
    expect(screen.getAllByRole('row')[1]?.textContent).toContain('20:20');
  });

  it('describes rise/set from visibility, with a labelled dash for a missing time', () => {
    const always = makePosition({ id: 'a', name: 'Always' }, { visibility: 'always', next_rise: null, next_set: null });
    const farSet = makePosition(
      { id: 'm', name: 'Far Set' },
      { visibility: 'rises_and_sets', is_up: true, next_set: null },
    );
    const farRise = makePosition(
      { id: 'n', name: 'Far Rise' },
      { visibility: 'rises_and_sets', is_up: false, alt_deg: 5, next_rise: null },
    );
    renderTable([casA, virA, sun, always, farSet, farRise]);
    const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

    expect(row('Cassiopeia A').textContent).toContain('sets Fri 02:00');
    expect(row('Virgo A').textContent).toContain('rises Fri 10:00');
    expect(row('Sun').textContent).toContain('not above 20° in the next 48 h');
    expect(row('Always').textContent).toContain('always up');
    expect(within(row('Far Set')).getByText('no set within the next 30 days')).toBeTruthy();
    expect(within(row('Far Rise')).getByText('no rise within the next 30 days')).toBeTruthy();
    expect(row('Far Set').textContent).not.toMatch(/always up|never above/);
  });

  it('selects an object from its name button', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderTable([casA, virA]);
    await user.click(screen.getByRole('button', { name: 'Virgo A' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('vir-a');
  });

  it('says so when nothing matches', () => {
    renderTable([]);
    expect(screen.getByText('No objects match the filters.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

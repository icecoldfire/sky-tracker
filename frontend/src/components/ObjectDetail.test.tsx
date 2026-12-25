import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Position, SkyObject } from '../model/types';
import { renderWithSkyData } from '../test/appHarness';
import { CUSTOM_SOURCE, installTestData, storeCustomObject } from '../test/localData';
import { CUSTOM_OBJECTS_KEY } from '../catalog/customObjectStore';
import { DEFAULT_POINTING } from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import { makeObject, makePosition, TEST_NOW_ISO } from '../test/fixtures';
import { ObjectDetail } from './ObjectDetail';

const OBSERVER = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };

function renderDetail(
  object: SkyObject,
  position: Position | undefined,
  minAlt = 20,
  pointing: PointingSettings = DEFAULT_POINTING,
  /** Makes the calculations fail from the start, the way a crashed worker does. */
  brokenBy: string | null = null,
) {
  const data = installTestData();
  data.breakEngine(brokenBy);
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  const onPointingChange = vi.fn<(next: PointingSettings) => void>();
  renderWithSkyData(
    <ObjectDetail
      object={object}
      position={position}
      observer={OBSERVER}
      timeIso={TEST_NOW_ISO}
      nowMs={Date.parse(TEST_NOW_ISO)}
      minAlt={minAlt}
      tz="utc"
      zoneName="UTC"
      latDeg={OBSERVER.lat}
      pointing={pointing}
      onPointingChange={onPointingChange}
      onClose={onClose}
      onDeleted={onDeleted}
    />,
    data.skyData,
  );
  return { jobs: data.jobs, breakEngine: data.breakEngine, onClose, onDeleted, onPointingChange };
}

const term = (name: string): string | undefined => screen.getByText(name).nextElementSibling?.textContent;

describe('ObjectDetail', () => {
  it('leads with transit time and altitude and works out a 24 h track', async () => {
    const position = makePosition();
    const { jobs } = renderDetail(position.object, position);
    expect(term('Next transit (UTC)')).toBe('20:00');
    expect(term('Transit altitude')).toBe('82.3°');
    expect(term('Above 20°')).toBe('sets Fri 02:00, rises Fri 10:00');
    expect(screen.getByRole('status').textContent).toBe('Working out the altitude track…');

    const chart = await screen.findByRole('img', { name: /^Altitude of Cassiopeia A/ });
    expect(within(chart).getByTestId('chart-now')).toBeTruthy();
    expect(within(chart).getByTestId('chart-transit')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(jobs().map((job) => [job.kind, job.params])).toEqual([
      ['track', { ...OBSERVER, id: 'cas-a', from: '2026-12-24T18:00:00Z', hours: 24, step_min: 10 }],
    ]);
  });

  it('shows a labelled dash, not "always"/"never", when a planet has no rise or set within 30 days', () => {
    const object = makeObject({ id: 'saturn', name: 'Saturn', kind: 'planet', source: 'solar_system', ra_deg: null, dec_deg: null, flux_jy_1400: null });
    renderDetail(object, makePosition(object, { visibility: 'rises_and_sets', is_up: true, next_set: null, next_rise: null }));
    expect(term('Above 20°')).toBe('sets \u2014not within the next 30 days, rises \u2014not within the next 30 days');
    expect(screen.getAllByText('not within the next 30 days')).toHaveLength(2);
    expect(screen.getAllByText('\u2014').every((dash) => dash.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it.each([
    ['always', 'always above 20°'],
    ['never', 'never above 20°'],
  ] as const)('describes visibility "%s" without rise/set times', (visibility, text) => {
    const position = makePosition({}, { visibility, next_rise: null, next_set: null });
    renderDetail(position.object, position);
    expect(term('Above 20°')).toBe(text);
  });

  it('still shows catalogue facts and the chart without a current position', async () => {
    renderDetail(makeObject(), undefined);
    expect(screen.queryByText('Transit altitude')).toBeNull();
    expect(term('RA (J2000)')).toBe('23h 23m 24.0s');
    const chart = await screen.findByRole('img', { name: /^Altitude of Cassiopeia A/ });
    expect(within(chart).queryByTestId('chart-transit')).not.toBeNull();
  });

  it('says why when the object of the track is not known', async () => {
    renderDetail(makeObject({ id: 'not-in-catalogue', name: 'Ghost' }), undefined);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Could not work out the altitude track' + 'There is no object with the id “not-in-catalogue”.' + 'Retry');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('reports a failed calculation of the track, with a working retry', async () => {
    const user = userEvent.setup();
    const position = makePosition();
    const { breakEngine } = renderDetail(position.object, position, 20, DEFAULT_POINTING, 'the worker stopped');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The calculation could not be carried out (the worker stopped).');

    breakEngine(null);
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('img', { name: /^Altitude of Cassiopeia A/ })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers delete only for custom objects, behind a confirmation', async () => {
    const user = userEvent.setup();
    const custom = storeCustomObject(CUSTOM_SOURCE);
    const { onDeleted } = renderDetail(custom, makePosition(custom));
    await user.click(screen.getByRole('button', { name: 'Delete this custom object' }));
    expect(screen.getByText('Delete Garden Source for good?')).toBeTruthy();
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toContain('custom-garden-source');
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await vi.waitFor(() => {
      expect(onDeleted).toHaveBeenCalledExactlyOnceWith('custom-garden-source');
    });
    expect(localStorage.getItem(CUSTOM_OBJECTS_KEY)).toBe('[]');
  });

  it('has no delete control for built-in objects', () => {
    renderDetail(makeObject(), makePosition());
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  });

  it('reports a failed delete and keeps the panel', async () => {
    const user = userEvent.setup();
    const custom = makeObject({ id: 'custom-gone', name: 'Gone', source: 'custom' });
    const { onDeleted } = renderDetail(custom, makePosition(custom));
    await user.click(screen.getByRole('button', { name: 'Delete this custom object' }));
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('Could not delete the object')).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('closes', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDetail(makeObject(), makePosition());
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('dish pointing', () => {
    // Cassiopeia A in the fixture: declination 58.8° (north of the zenith at Broechem), transit at 82.3°.
    const pointedAt: PointingSettings = { enabled: true, elevationDeg: 82, direction: 'north', beamWidthDeg: 5 };

    it('says the next transit crosses the beam, with offset and in-beam times', () => {
      const position = makePosition();
      renderDetail(position.object, position, 20, pointedAt);
      expect(screen.getByRole('region', { name: 'Dish pointing' })).toBeTruthy();
      expect(term('Next transit')).toBe('crosses the beam');
      expect(term('Offset from beam centre')).toBe('\u22120.3° south');
      expect(term('In beam')).toBe('19:40 \u2013 20:19');
    });

    it('says the next transit misses the beam when the dishes point elsewhere', () => {
      const position = makePosition();
      renderDetail(position.object, position, 20, { ...pointedAt, elevationDeg: 40, direction: 'south' });
      expect(term('Next transit')).toBe('misses the beam');
      // 82.3° north is 97.7° along the meridian from the southern horizon; the dishes are at 40°.
      expect(term('Offset from beam centre')).toBe('+57.7° north');
      expect(term('In beam')).toBe('\u2014misses the beam');
    });

    it('points the dishes at the source: centres its transit, keeps the beam width, switches pointing on', async () => {
      const user = userEvent.setup();
      const position = makePosition();
      const { onPointingChange } = renderDetail(position.object, position, 20, { ...DEFAULT_POINTING, beamWidthDeg: 4.9 });
      expect(screen.getByText('Dish pointing is off.')).toBeTruthy();
      expect(screen.getByText('Sets the dishes to 82.3° north; the beam width stays 4.9°.')).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({
        enabled: true,
        elevationDeg: 82.3,
        direction: 'north',
        beamWidthDeg: 4.9,
      });
    });

    it('disables the button once the dishes are centred on the transit', () => {
      const position = makePosition();
      renderDetail(position.object, position, 20, { ...pointedAt, elevationDeg: 82.3 });
      expect(screen.getByRole('button', { name: 'Point dishes at this source' })).toHaveProperty('disabled', true);
      expect(screen.getByText('The dishes are centred on this transit.')).toBeTruthy();
      expect(term('Offset from beam centre')).toBe('0.0°');
    });

    it('aims in steps of 0.1° and then counts the transit as centred', async () => {
      const user = userEvent.setup();
      const position = makePosition({}, { dec_deg: 21.98, transit_alt_deg: 60.8342 });
      const first = renderDetail(position.object, position, 20, DEFAULT_POINTING);
      await user.click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(first.onPointingChange).toHaveBeenCalledExactlyOnceWith({
        enabled: true,
        elevationDeg: 60.8,
        direction: 'south',
        beamWidthDeg: 5,
      });
      cleanup();

      renderDetail(position.object, position, 20, { enabled: true, elevationDeg: 60.8, direction: 'south', beamWidthDeg: 5 });
      expect(screen.getByRole('button', { name: 'Point dishes at this source' })).toHaveProperty('disabled', true);
      // 0.03° off-centre is below the step, so no direction is given.
      expect(term('Offset from beam centre')).toBe('0.0°');
    });

    describe('below the pole', () => {
      const belowPole: PointingSettings = { enabled: true, elevationDeg: 35, direction: 'north', beamWidthDeg: 5 };
      const circumpolar = makePosition(
        { dec_deg: 75 },
        {
          dec_deg: 75,
          visibility: 'always',
          transit_alt_deg: 66.19,
          lower_transit_alt_deg: 36.19,
          next_lower_transit: '2026-12-24T21:00:00Z',
        },
      );

      it('goes by the next lower culmination and points the dishes at that', async () => {
        const { onPointingChange } = renderDetail(circumpolar.object, circumpolar, 20, belowPole);
        expect(term('Next lower culmination')).toBe('crosses the beam');
        expect(term('In beam')).toMatch(/^20:\d\d \u2013 21:\d\d$/);
        expect(screen.getByText('Sets the dishes to 36.2° north, for the lower culmination; the beam width stays 5.0°.')).toBeTruthy();
        await userEvent.setup().click(screen.getByRole('button', { name: 'Point dishes at this source' }));
        expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({ ...belowPole, elevationDeg: 36.2 });
        cleanup();
        renderDetail(circumpolar.object, circumpolar, 20, { ...belowPole, elevationDeg: 36.2 });
        expect(screen.getByText('The dishes are centred on this lower culmination.')).toBeTruthy();
      });

      it('goes by the upper transit for a source that is below the horizon at the lower one', () => {
        const position = makePosition();
        renderDetail(position.object, position, 20, belowPole);
        expect(term('Next transit')).toBe('misses the beam');
        expect(screen.queryByText('Next lower culmination')).toBeNull();
      });
    });

    it('offers no pointing at a source that never comes above the horizon', () => {
      const position = makePosition({ dec_deg: -60 }, { dec_deg: -60, visibility: 'never', transit_alt_deg: -21.2, lower_transit_alt_deg: -81.2 });
      renderDetail(position.object, position, 20, pointedAt);
      expect(screen.getByRole('button', { name: 'Point dishes at this source' })).toHaveProperty('disabled', true);
      expect(screen.getByText('This source never rises above the horizon at this location.')).toBeTruthy();
    });

    it('has no pointing section without a current position', () => {
      renderDetail(makeObject(), undefined, 20, pointedAt);
      expect(screen.queryByRole('region', { name: 'Dish pointing' })).toBeNull();
    });
  });
});

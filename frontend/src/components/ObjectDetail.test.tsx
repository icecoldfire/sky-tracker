import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BeamCulmination, Position, SkyObject } from '../model/types';
import { chooseLanguage, renderWithSkyData } from '../test/appHarness';
import { installTestData } from '../test/localData';
import type { Deletion } from '../hooks/useDeletions';
import type { Standing } from '../lib/answer';
import { SkyDataError } from '../skyData/skyData';
import { appliedPointing, DEFAULT_POINTING } from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import { computePasses, computeSky } from '../astro/service';
import { formatClock } from '../lib/format';
import { SLOW_CALCULATION_MS } from '../lib/settings';
import {
  CIRCUMPOLAR_CULMINATIONS,
  CROSSING_IN_PROGRESS,
  makeCrossing,
  makeObject,
  makePosition,
  makeTransit,
  makeWindowCulmination,
  TEST_NOW_ISO,
} from '../test/fixtures';
import { BeamHeadlines } from './BeamHeadlines';
import { ObjectDetail } from './ObjectDetail';

const OBSERVER = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };

function renderDetail(
  object: SkyObject,
  position: Position | undefined,
  minAlt = 20,
  pointing: PointingSettings = DEFAULT_POINTING,
  /** Makes the calculations fail from the start, the way a crashed worker does. */
  brokenBy: string | null = null,
  {
    beamStanding = 'current',
    deletion,
    held = false,
  }: { beamStanding?: Standing; deletion?: Deletion; held?: boolean } = {},
) {
  const data = installTestData();
  data.breakEngine(brokenBy);
  const release = held ? data.holdEngine() : () => undefined;
  const onClose = vi.fn();
  const onDelete = vi.fn();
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
      standing="current"
      beamStanding={beamStanding}
      pointing={pointing}
      onPointingChange={onPointingChange}
      deletion={deletion}
      onDelete={onDelete}
      onClose={onClose}
    />,
    data.skyData,
  );
  return { jobs: data.jobs, breakEngine: data.breakEngine, release, onClose, onDelete, onPointingChange };
}

const term = (name: string): string | undefined => screen.getByText(name).nextElementSibling?.textContent;

afterEach(() => {
  vi.useRealTimers();
});

describe('ObjectDetail', () => {
  it('leads with transit time and altitude and works out a 24 h track', async () => {
    const position = makePosition();
    const { jobs } = renderDetail(position.object, position);
    expect(term('Next transit (UTC)')).toBe('20:00');
    expect(term('Transit altitude')).toBe('82.3°');
    expect(term('Above 20°')).toBe('sets Fri 02:00, rises Fri 10:00');
    const chart = await screen.findByRole('img', { name: /^Altitude of Cassiopeia A/ });
    expect(within(chart).getByTestId('chart-now')).toBeTruthy();
    expect(within(chart).getByTestId('chart-transit')).toBeTruthy();
    expect(jobs().map((job) => [job.kind, job.params])).toEqual([
      ['track', { ...OBSERVER, id: 'cas-a', from: '2026-12-24T18:00:00Z', hours: 24, step_min: 10 }],
    ]);
  });

  it('keeps the place of the chart, and says that the track is worked out only when that takes long', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const position = makePosition();
    const { release } = renderDetail(position.object, position, 20, DEFAULT_POINTING, null, { held: true });
    const status = screen.getByRole('status');
    const mark = screen.getByTestId('working-mark');
    act(() => {
      vi.advanceTimersByTime(SLOW_CALCULATION_MS - 1);
    });
    expect(status.textContent).toBe('');
    expect(mark.classList.contains('working-mark--on')).toBe(false);
    // The caption is there already: the chart will stand above it.
    expect(document.querySelectorAll('.alt-chart__blank, .alt-chart__caption')).toHaveLength(2);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(status.textContent).toBe('Working out the altitude track…');
    expect(mark.classList.contains('working-mark--on')).toBe(true);

    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('img', { name: /^Altitude of Cassiopeia A/ })).toBeTruthy();
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('');
  });

  it('shows a labelled dash, not "always"/"never", when a planet has no rise or set within 30 days', () => {
    const object = makeObject({
      id: 'saturn',
      name: 'Saturn',
      kind: 'planet',
      source: 'solar_system',
      ra_deg: null,
      dec_deg: null,
      flux_jy_1400: null,
    });
    renderDetail(
      object,
      makePosition(object, { visibility: 'rises_and_sets', is_up: true, next_set: null, next_rise: null }),
    );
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

  it.each([
    ['en', 'Above 20°', 'always', 'above 20° for the next 48 h'],
    ['en', 'Above 20°', 'never', 'not above 20° in the next 48 h'],
    ['nl', 'Boven 20°', 'never', 'de komende 48 u niet boven 20°'],
  ] as const)('says of a moving body only what is known (%s, %s: %s)', (language, label, visibility, text) => {
    chooseLanguage(language);
    const moon = makeObject({
      id: 'moon',
      name: 'Moon',
      kind: 'moon',
      source: 'solar_system',
      ra_deg: null,
      dec_deg: null,
    });
    renderDetail(moon, makePosition(moon, { visibility, next_rise: null, next_set: null }));
    expect(term(label)).toBe(text);
  });

  it('does not say of a moving body that it never rises', () => {
    const moon = makeObject({
      id: 'moon',
      name: 'Moon',
      kind: 'moon',
      source: 'solar_system',
      ra_deg: null,
      dec_deg: null,
    });
    renderDetail(moon, makePosition(moon, { visibility: 'never', transit_alt_deg: -3 }));
    expect(screen.getByText('At its next transit this object is below the horizon at this location.')).toBeTruthy();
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
    expect(alert.textContent).toBe(
      'Could not work out the altitude track' + 'There is no object with the id “not-in-catalogue”.' + 'Retry',
    );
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
    const custom = makeObject({ id: 'custom-garden-source', name: 'Garden Source', source: 'custom' });
    const { onDelete } = renderDetail(custom, makePosition(custom));
    await user.click(screen.getByRole('button', { name: 'Delete this custom object' }));
    expect(screen.getByText('Delete Garden Source for good?')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('shows a deletion that is under way, also when the panel is opened anew', () => {
    const custom = makeObject({ source: 'custom' });
    renderDetail(custom, makePosition(custom), 20, DEFAULT_POINTING, null, { deletion: { status: 'pending' } });
    expect(screen.getByRole('button', { name: 'Deleting…' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('has no delete control for built-in objects', () => {
    renderDetail(makeObject(), makePosition());
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  });

  it('reports a failed delete, with a retry', async () => {
    const custom = makeObject({ source: 'custom' });
    const error = new SkyDataError('storage', { code: 'storage_refused', detail: null });
    const { onDelete } = renderDetail(custom, makePosition(custom), 20, DEFAULT_POINTING, null, {
      deletion: { status: 'error', error },
    });
    const alert = screen.getByText('Could not delete the object').closest('[role="alert"]');
    if (!(alert instanceof HTMLElement)) throw new Error('no alert');
    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('closes', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDetail(makeObject(), makePosition());
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe('dish pointing', () => {
    // Cassiopeia A in the fixture transits 82.3° up in the north at 20:00.
    const pointedAt: PointingSettings = { enabled: true, elevationDeg: 82, direction: 'north', beamWidthDeg: 5 };
    /** The fixture position with what the sky says of its culmination and the beam. */
    const positionWith = (culmination: BeamCulmination, overrides: Partial<Position> = {}): Position =>
      makePosition({}, { beam: { next_transit: culmination.crossing, culmination }, ...overrides });
    const coming = makeWindowCulmination(
      {},
      {
        transit: makeTransit('2026-12-24T20:00:00Z'),
        crossing: makeCrossing('2026-12-24T19:40:20Z', '2026-12-24T20:19:40Z'),
      },
    );

    it('says the next transit crosses the beam, with offset and in-beam times', () => {
      const position = positionWith(coming);
      renderDetail(position.object, position, 20, pointedAt);
      expect(screen.getByRole('region', { name: 'Dish pointing' })).toBeTruthy();
      expect(term('Next transit')).toBe('crosses the beam');
      expect(term('Offset from beam centre')).toBe('0.3° higher');
      expect(term('In beam')).toBe('19:40 \u2013 20:19');
      expect(screen.queryByText('Dish pointing is off.')).toBeNull();
    });

    it('says the next transit misses the beam when the dishes point elsewhere', () => {
      const position = positionWith({
        ...coming,
        offset_deg: 57.7,
        offset_direction: 'across_zenith',
        crossing: { kind: 'miss' },
      });
      renderDetail(position.object, position, 20, { ...pointedAt, elevationDeg: 40, direction: 'south' });
      expect(term('Next transit')).toBe('misses the beam');
      expect(term('Offset from beam centre')).toBe('57.7° across the zenith');
      expect(term('In beam')).toBe('\u2014misses the beam');
    });

    it('keeps the facts of the earlier pointing, marked as busy, while new ones are worked out', () => {
      const position = positionWith(coming);
      renderDetail(position.object, position, 20, pointedAt, null, { beamStanding: 'updating' });
      expect(screen.getByText('Offset from beam centre').closest('[aria-busy="true"]')).not.toBeNull();
    });

    it('hides the facts of the earlier pointing when new ones could not be worked out', () => {
      const position = positionWith(coming);
      renderDetail(position.object, position, 20, pointedAt, null, { beamStanding: 'failed' });
      expect(screen.getByText('Could not work out what is in the beam')).toBeTruthy();
      const facts = screen.getByText('Offset from beam centre').closest('.answer__content');
      expect(facts instanceof HTMLElement && facts.style.visibility).toBe('hidden');
      expect(screen.getByRole('button', { name: 'Point dishes at this source' })).toBeTruthy();
    });

    it('marks a crossing below the minimum altitude', () => {
      const position = positionWith({ ...coming, below_min_alt: true });
      renderDetail(position.object, position, 85, pointedAt);
      expect(term('Next transit')).toBe('crosses the beam');
      expect(term('In beam')).toBe('19:40 \u2013 20:19below your minimum altitude');
    });

    it('says of a source that never leaves the beam that it stays', () => {
      const position = positionWith({ ...coming, crossing: { kind: 'stays' } });
      renderDetail(position.object, position, 20, pointedAt);
      expect(term('Next transit')).toBe('stays in the beam');
    });

    it('points the dishes at the source: centres its transit, keeps the beam width, switches pointing on', async () => {
      const user = userEvent.setup();
      const position = makePosition();
      const { onPointingChange } = renderDetail(position.object, position, 20, {
        ...DEFAULT_POINTING,
        beamWidthDeg: 4.9,
      });
      expect(screen.getByText('Dish pointing is off.')).toBeTruthy();
      expect(
        screen.getByText('Sets the dishes to 82.3° north, for the next transit; the beam width stays 4.9°.'),
      ).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({
        enabled: true,
        elevationDeg: 82.3,
        direction: 'north',
        beamWidthDeg: 4.9,
      });
    });

    it('takes the side of the zenith from the azimuth at the transit, not from the declination now', async () => {
      const position = makePosition({}, { dec_deg: 51.3, transit_alt_deg: 89.9, transit_az_deg: 180 });
      const { onPointingChange } = renderDetail(position.object, position);
      await userEvent.setup().click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(onPointingChange).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ elevationDeg: 89.9, direction: 'south' }),
      );
    });

    it('aims at the next transit, not at the one that is just over and still in the beam', async () => {
      // The Moon: each transit is degrees away from the one before.
      const over = {
        ...CROSSING_IN_PROGRESS,
        transit: makeTransit('2026-12-24T17:50:00Z', { alt_deg: 61.4, az_deg: 180 }),
      };
      const position = positionWith(over, { transit_alt_deg: 65.7, transit_az_deg: 180 });
      const south: PointingSettings = { ...pointedAt, elevationDeg: 61.4, direction: 'south' };
      const { onPointingChange } = renderDetail(position.object, position, 20, south);
      await userEvent.setup().click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({ ...south, elevationDeg: 65.7 });
    });

    it.each([
      { now: 'south', aimed: { elevationDeg: 82.3, direction: 'north' }, answered: 'lower' },
      { now: 'north', aimed: { elevationDeg: 36.2, direction: 'north' }, answered: 'upper' },
    ] as const)('goes by the pointing set now ($now), not by the one last worked out', ({ now, aimed, answered }) => {
      const position = positionWith(
        { ...coming, culmination: answered },
        { lower_transit_alt_deg: 36.2, lower_transit_az_deg: 0 },
      );
      const flipped: PointingSettings = { enabled: true, elevationDeg: 35, direction: now, beamWidthDeg: 5 };
      const { onPointingChange } = renderDetail(position.object, position, 20, flipped, null, {
        beamStanding: 'updating',
      });
      fireEvent.click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({ ...flipped, ...aimed });
    });

    it('disables the button once the dishes are centred on the transit', () => {
      const position = positionWith({ ...coming, offset_deg: 0 });
      renderDetail(position.object, position, 20, { ...pointedAt, elevationDeg: 82.3 });
      expect(screen.getByRole('button', { name: 'Point dishes at this source' }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      expect(screen.getByText('The dishes are centred on the next transit.')).toBeTruthy();
      expect(term('Offset from beam centre')).toBe('0.0°');
    });

    it('aims in steps of 0.1° and then counts the transit as centred', async () => {
      const user = userEvent.setup();
      const transit = makeTransit('2026-12-24T20:00:00Z', { alt_deg: 60.8342, az_deg: 180 });
      const position = positionWith(
        { ...coming, transit, offset_deg: 0.0342 },
        { transit_alt_deg: 60.8342, transit_az_deg: 180 },
      );
      const first = renderDetail(position.object, position, 20, DEFAULT_POINTING);
      await user.click(screen.getByRole('button', { name: 'Point dishes at this source' }));
      const aimed: PointingSettings = { enabled: true, elevationDeg: 60.8, direction: 'south', beamWidthDeg: 5 };
      expect(first.onPointingChange).toHaveBeenCalledExactlyOnceWith(aimed);
      cleanup();

      renderDetail(position.object, position, 20, aimed);
      expect(screen.getByRole('button', { name: 'Point dishes at this source' }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      // 0.03° off-centre is below the step, so no direction is given.
      expect(term('Offset from beam centre')).toBe('0.0°');
    });

    describe('below the pole', () => {
      const belowPole: PointingSettings = { enabled: true, elevationDeg: 35, direction: 'north', beamWidthDeg: 5 };
      const [lower] = CIRCUMPOLAR_CULMINATIONS;
      if (lower === undefined) throw new Error('no lower culmination');
      const LOWER_TRANSIT = { lower_transit_alt_deg: 36.2, lower_transit_az_deg: 0 };

      it('goes by the lower culmination and points the dishes at that', async () => {
        const position = positionWith(lower, LOWER_TRANSIT);
        const { onPointingChange } = renderDetail(position.object, position, 20, belowPole);
        expect(term('Next lower culmination')).toBe('crosses the beam');
        expect(term('In beam')).toBe('20:21 \u2013 21:38');
        expect(
          screen.getByText(
            'Sets the dishes to 36.2° north, for the next lower culmination, because they point below the pole now; the beam width stays 5.0°.',
          ),
        ).toBeTruthy();
        await userEvent.setup().click(screen.getByRole('button', { name: 'Point dishes at this source' }));
        expect(onPointingChange).toHaveBeenCalledExactlyOnceWith({ ...belowPole, elevationDeg: 36.2 });
        cleanup();
        renderDetail(position.object, position, 20, { ...belowPole, elevationDeg: 36.2 });
        expect(screen.getByText('The dishes are centred on the next lower culmination.')).toBeTruthy();
      });

      it('aims at the upper transit when the lower culmination is just under the horizon', () => {
        const position = positionWith(
          { ...lower, transit: makeTransit('2026-12-24T21:00:00Z', { alt_deg: -0.4 }) },
          { lower_transit_alt_deg: -0.4 },
        );
        renderDetail(position.object, position, 20, { ...belowPole, elevationDeg: 1 });
        expect(term('Next lower culmination')).toBe('crosses the beam');
        expect(
          screen.getByText('Sets the dishes to 82.3° north, for the next transit; the beam width stays 5.0°.'),
        ).toBeTruthy();
      });
    });

    it.each([
      ['en', 'Current transit', 'in the beam now, until 18:09', 'In beam'],
      ['nl', 'Huidige doorgang', 'nu in de bundel, tot 18:09', 'In de bundel'],
    ] as const)(
      'shows the crossing in progress, not the one of the next day (%s)',
      (language, label, status, inBeam) => {
        chooseLanguage(language);
        const position = positionWith(CROSSING_IN_PROGRESS, { next_transit: '2026-12-25T17:46:04Z' });
        renderDetail(position.object, position, 20, pointedAt);
        expect(term(label)).toBe(status);
        expect(term(inBeam)).toBe('17:30 \u2013 18:09');
      },
    );

    it.each([
      ['en', 'Current lower culmination', 'in the beam now, until 18:09'],
      ['nl', 'Huidige onderste culminatie', 'nu in de bundel, tot 18:09'],
    ] as const)('does the same for a lower culmination (%s)', (language, label, status) => {
      chooseLanguage(language);
      const position = positionWith({ ...CROSSING_IN_PROGRESS, culmination: 'lower' });
      renderDetail(position.object, position, 20, pointedAt);
      expect(term(label)).toBe(status);
    });

    it.each([
      ['en', 'In beam'],
      ['nl', 'In de bundel'],
    ] as const)('agrees with the headlines for the same instant (%s)', (language, label) => {
      chooseLanguage(language);
      const pointing = appliedPointing(pointedAt);
      if (pointing === null) throw new Error('the pointing is off');
      const site = { lat: OBSERVER.lat, lon: OBSERVER.lon, elevationM: OBSERVER.elevation_m, minAlt: 20, pointing };
      const [today] = computeSky([makeObject()], { ...site, time: new Date(TEST_NOW_ISO) }).positions;
      const fiveMinutesLater = new Date(Date.parse(today?.next_transit ?? '') + 5 * 60_000);
      const timeIso = fiveMinutesLater.toISOString();
      const [position] = computeSky([makeObject()], { ...site, time: fiveMinutesLater }).positions;
      const { passes, beam_culminations } = computePasses([makeObject()], {
        ...site,
        from: fiveMinutesLater,
        hours: 24,
      });
      const shared = { timeIso, tz: 'utc', zoneName: 'UTC' } as const;
      renderWithSkyData(
        <>
          <BeamHeadlines
            {...shared}
            state={{ standing: 'current', slow: false }}
            beamFailed={false}
            passes={passes}
            beam={{ pointing, latDeg: OBSERVER.lat, culminations: beam_culminations }}
            end="Fri 25 Dec 18:00 UTC"
            onSelect={vi.fn()}
          />
          <ObjectDetail
            {...shared}
            object={makeObject()}
            position={position}
            observer={OBSERVER}
            nowMs={Date.parse(TEST_NOW_ISO)}
            minAlt={20}
            standing="current"
            beamStanding="current"
            pointing={pointedAt}
            onPointingChange={vi.fn()}
            deletion={undefined}
            onDelete={vi.fn()}
            onClose={vi.fn()}
          />
        </>,
        installTestData().skyData,
      );
      const [headline] = screen.getAllByRole('listitem');
      const interval = term(label);
      expect(headline?.querySelector('.in-beam')?.textContent).toBe(interval);
      const [entry = '', exit = ''] = interval?.split(' \u2013 ') ?? [];
      const now = formatClock(timeIso, 'utc');
      expect(entry < now && now < exit).toBe(true);
    });

    it('offers no pointing at a source that never comes above the horizon', () => {
      const position = makePosition(
        {},
        { visibility: 'never', transit_alt_deg: -21.2, transit_az_deg: 180, lower_transit_alt_deg: -81.2 },
      );
      renderDetail(position.object, position, 20, pointedAt);
      expect(screen.getByRole('button', { name: 'Point dishes at this source' }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      expect(screen.getByText('This source never rises above the horizon at this location.')).toBeTruthy();
    });

    it('has no pointing section without a current position', () => {
      renderDetail(makeObject(), undefined, 20, pointedAt);
      expect(screen.queryByRole('region', { name: 'Dish pointing' })).toBeNull();
    });
  });
});

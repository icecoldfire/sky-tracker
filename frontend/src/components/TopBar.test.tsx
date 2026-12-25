import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TimeZoneMode } from '../lib/format';
import type { SiteOverride } from '../lib/siteStorage';
import { chooseLanguage, expectNoAxeViolations, renderWithSkyData, setupUser } from '../test/appHarness';
import { fakeSkyData } from '../test/fakeSkyData';
import { testClock } from '../test/fixtures';
import { TopBar } from './TopBar';

const STATION: SiteOverride = { name: 'Urania interferometer', lat: 51.190437, lon: 4.581456, elevationM: 9 };
const GARDEN: SiteOverride = { name: 'Back garden', lat: 50.85, lon: 4.35, elevationM: 60 };
/** 4 h 20 min 30 s of sidereal time, as hours. */
const LST_HOURS = 4 + 20 / 60 + 30 / 3600;

function renderTopBar(site: SiteOverride = STATION, overridden = false, tz: TimeZoneMode = 'local') {
  const onSiteSave = vi.fn<(site: SiteOverride) => void>();
  const onSiteReset = vi.fn();
  const onTzChange = vi.fn<(tz: TimeZoneMode) => void>();
  const siderealHoursAt = vi.fn<(lonDeg: number, time: Date) => number>(() => LST_HOURS);
  const view = renderWithSkyData(
    <TopBar
      clock={testClock}
      site={site}
      siteOverridden={overridden}
      onSiteSave={onSiteSave}
      onSiteReset={onSiteReset}
      tz={tz}
      localZoneName="CET"
      onTzChange={onTzChange}
    />,
    fakeSkyData({ siderealHoursAt }),
  );
  return { onSiteSave, onSiteReset, onTzChange, siderealHoursAt, user: setupUser(), ...view };
}
const station = () => within(screen.getByRole('group', { name: 'Station' }));

describe('TopBar', () => {
  it('names the app and summarises the station on one line', () => {
    renderTopBar();
    expect(screen.getByRole('heading', { level: 1, name: 'Sky Tracker' })).toBeTruthy();
    expect(station().getByText('Urania interferometer').parentElement?.textContent).toBe(
      'Urania interferometer · 51.190° N, 4.581° E · 1420.4 MHz · baseline 149 wavelengths east–west',
    );
  });

  it('leaves the instrument out for a location of the user', () => {
    renderTopBar(GARDEN, true);
    expect(station().getByText('Back garden').parentElement?.textContent).toBe('Back garden · 50.850° N, 4.350° E');
  });

  it('shows sidereal time for the longitude of the site and the time of day, to the second', () => {
    const { siderealHoursAt } = renderTopBar();
    expect(screen.getByTestId('clock-lst').textContent).toBe('04:20:30');
    expect(screen.getByTestId('clock-time').textContent).toBe('19:00:00');
    expect(screen.getByText('CET', { selector: 'dt' })).toBeTruthy();
    expect(siderealHoursAt).toHaveBeenLastCalledWith(STATION.lon, testClock());
  });

  it('shows the time of day in UTC when that is the display zone', () => {
    renderTopBar(STATION, false, 'utc');
    expect(screen.getByTestId('clock-time').textContent).toBe('18:00:00');
    expect(screen.getByText('UTC', { selector: 'dt' })).toBeTruthy();
  });

  it('switches the display zone', async () => {
    const { user, onTzChange } = renderTopBar();
    const zones = within(screen.getByRole('group', { name: 'Show times in' }));
    expect(zones.getByRole('radio', { name: 'Local time (CET)' })).toHaveProperty('checked', true);
    await user.click(zones.getByRole('radio', { name: 'UTC' }));
    expect(onTzChange).toHaveBeenCalledExactlyOnceWith('utc');
  });

  it('opens the location editor from "Change", saves and closes it', async () => {
    const { user, onSiteSave } = renderTopBar();
    const change = station().getByRole('button', { name: 'Change location' });
    expect(change.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('form', { name: 'Observing location' })).toBeNull();

    await user.click(change);
    expect(change.getAttribute('aria-expanded')).toBe('true');
    const form = within(screen.getByRole('form', { name: 'Observing location' }));
    const name = form.getByRole('textbox', { name: 'Location name' });
    await user.clear(name);
    await user.type(name, 'Roof');
    await user.click(form.getByRole('button', { name: 'Save location' }));
    expect(onSiteSave).toHaveBeenCalledOnce();
    const saved = onSiteSave.mock.calls[0]?.[0];
    expect(saved?.name).toBe('Roof');
    expect(saved?.lat).toBeCloseTo(STATION.lat, 4);
    expect(saved?.lon).toBeCloseTo(STATION.lon, 4);
    expect(screen.queryByRole('form', { name: 'Observing location' })).toBeNull();
    expect(change.getAttribute('aria-expanded')).toBe('false');
  });

  it('explains a height that is out of range, and takes numbers with a decimal comma', async () => {
    const { user, onSiteSave } = renderTopBar(GARDEN, true);
    await user.click(station().getByRole('button', { name: 'Change location' }));
    const form = within(screen.getByRole('form', { name: 'Observing location' }));
    const type = async (name: RegExp, text: string) => {
      const field = form.getByRole('textbox', { name });
      await user.clear(field);
      await user.type(field, text);
    };
    const save = () => user.click(form.getByRole('button', { name: 'Save location' }));
    for (const height of ['9001', '-501', 'high', '1.000,5']) {
      await type(/^Height/, height);
      await save();
      expect(form.getByRole('alert').textContent).toBe('Height above sea level must be between \u2212500 and 9,000 metres.');
    }
    expect(onSiteSave).not.toHaveBeenCalled();
    await type(/^Height/, '62,5');
    await type(/^Latitude/, '50,9');
    await save();
    expect(onSiteSave).toHaveBeenCalledExactlyOnceWith({ name: 'Back garden', lat: 50.9, lon: 4.35, elevationM: 62.5 });
  });

  it('starts the fields with the decimal mark of the language', async () => {
    chooseLanguage('nl');
    const { user, onSiteSave } = renderTopBar(GARDEN, true);
    await user.click(screen.getByRole('button', { name: 'Wijzig de locatie' }));
    expect(screen.getByRole('textbox', { name: /^Breedte/ })).toHaveProperty('value', '50,8500');
    await user.click(screen.getByRole('button', { name: 'Locatie bewaren' }));
    expect(onSiteSave).toHaveBeenCalledExactlyOnceWith(GARDEN);
  });

  it('resets a location of the user to the station', async () => {
    const { user, onSiteReset } = renderTopBar(GARDEN, true);
    await user.click(station().getByRole('button', { name: 'Change location' }));
    await user.click(screen.getByRole('button', { name: 'Reset to the station' }));
    expect(onSiteReset).toHaveBeenCalledOnce();
    expect(screen.queryByRole('form', { name: 'Observing location' })).toBeNull();
  });

  it('offers the theme switch', () => {
    renderTopBar();
    expect(within(screen.getByRole('group', { name: 'Theme' })).getAllByRole('radio')).toHaveLength(3);
  });

  it('has no accessibility violations, with the editor closed and open', async () => {
    const { user, container } = renderTopBar();
    await expectNoAxeViolations(container);
    await user.click(station().getByRole('button', { name: 'Change location' }));
    await expectNoAxeViolations(container);
  });
});

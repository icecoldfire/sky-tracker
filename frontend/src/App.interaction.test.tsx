import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  controlGroup,
  expectNoAxeViolations,
  jobParams,
  objectsTable,
  WHOLE_PAGE_TIMEOUT_MS,
  renderApp,
  tableNames,
  tabTo,
} from './test/appHarness';
import { CATALOGUE_SIZE, CUSTOM_SOURCE, storeCustomObject } from './test/localData';
import { stubObjectUrls } from './test/objectUrls';

const STORAGE_KEY = 'sky-tracker.site.v1';
const SAVED_SITE = { name: 'Back garden', lat: 50.85, lon: 4.35, elevationM: 62 };
const STATION = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };
const WITH_CUSTOM = CATALOGUE_SIZE + 1;

describe('App: site', () => {
  it('validates and saves an edited location to localStorage and uses it for the calculations', async () => {
    const { jobs, user } = await renderApp();
    const station = controlGroup('Station');
    await user.click(station.getByRole('button', { name: 'Change location' }));
    const form = screen.getByRole('form', { name: 'Observing location' });
    expect(within(form).getByRole('button', { name: 'Reset to the station' })).toHaveProperty('disabled', true);

    const name = within(form).getByRole('textbox', { name: 'Location name' });
    const lat = within(form).getByRole('textbox', { name: /^Latitude/ });
    const lon = within(form).getByRole('textbox', { name: /^Longitude/ });
    await user.clear(lat);
    await user.type(lat, '95');
    await user.click(within(form).getByRole('button', { name: 'Save location' }));
    expect(within(form).getByRole('alert').textContent).toBe('Latitude must be between \u221290 and 90.');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    await user.clear(name);
    await user.type(name, 'Back garden');
    await user.clear(lat);
    await user.type(lat, '50.85');
    await user.clear(lon);
    await user.type(lon, '4.35');
    // A new place starts at sea level, not at the height of the station.
    const height = within(form).getByRole('textbox', { name: /^Height/ });
    expect(height).toHaveProperty('value', '0');
    await user.clear(height);
    await user.type(height, '62');
    await user.click(within(form).getByRole('button', { name: 'Save location' }));

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(SAVED_SITE);
    expect(station.getByText('Back garden')).toBeTruthy();
    expect(station.getByText('50.850° N, 4.350° E')).toBeTruthy();
    // The instrument stands at the station, not in the back garden.
    expect(station.queryByText(/1420\.4 MHz/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Sky over Back garden' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Observing location' })).toBeNull();
    await objectsTable();
    expect(jobParams(jobs(), 'sky').at(-1)).toEqual({ lat: 50.85, lon: 4.35, elevation_m: 62, min_alt: 20, time: '2026-12-24T18:00:00Z' });
  });

  it('starts from the saved location on the next page load and can reset to the station', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SAVED_SITE));
    const { jobs, user } = await renderApp();
    const station = controlGroup('Station');
    expect(station.getByText('Back garden')).toBeTruthy();
    // The saved location is used for the very first calculation.
    expect(jobParams(jobs(), 'sky')).toEqual([{ lat: 50.85, lon: 4.35, elevation_m: 62, min_alt: 20, time: '2026-12-24T18:00:00Z' }]);

    await user.click(station.getByRole('button', { name: 'Change location' }));
    await user.click(screen.getByRole('button', { name: 'Reset to the station' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(await station.findByText('Urania interferometer')).toBeTruthy();
    await objectsTable();
    expect(jobParams(jobs(), 'sky').at(-1)).toEqual({ ...STATION, min_alt: 20, time: '2026-12-24T18:00:00Z' });
  });
});

describe('App: selecting objects', () => {
  it('opens the detail panel from the table with the keyboard and returns focus on close', async () => {
    const { user } = await renderApp();
    const table = await objectsTable();
    const rowButton = await tabTo(user, (el) => table.contains(el) && el.textContent === 'Cygnus A');
    await user.keyboard('{Enter}');

    const heading = await screen.findByRole('heading', { name: 'Cygnus A', level: 2 });
    expect(document.activeElement).toBe(heading);
    const panel = screen.getByRole('complementary', { name: 'Cygnus A' });
    expect(within(panel).getByText('RA (J2000)')).toBeTruthy();
    expect(within(panel).getByText('19h 59m 28.4s')).toBeTruthy();
    expect(within(panel).getByText('+40° 44′ 02″')).toBeTruthy();
    expect(within(panel).getByText('1,590 Jy')).toBeTruthy();
    expect(within(panel).getByText('Cyg A, 3C 405')).toBeTruthy();
    expect(await within(panel).findByRole('img', { name: /^Altitude of Cygnus A/ })).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: /Delete/ })).toBeNull();

    await user.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(document.activeElement).toBe(rowButton);
  }, WHOLE_PAGE_TIMEOUT_MS);

  it('has no accessibility violations with the detail panel open', async () => {
    const { user, container } = await renderApp();
    await user.click(within(await objectsTable()).getByRole('button', { name: /^Cygnus A/ }));
    const panel = await screen.findByRole('complementary', { name: 'Cygnus A' });
    await within(panel).findByRole('img', { name: /^Altitude of Cygnus A/ });
    await expectNoAxeViolations(container);
  }, WHOLE_PAGE_TIMEOUT_MS);

  it('opens the detail panel from the dome with the keyboard', async () => {
    const { user } = await renderApp();
    const dome = screen.getByRole('group', { name: /^Sky dome/ });
    const marker = await tabTo(user, (el) => dome.contains(el) && el.getAttribute('role') === 'button');
    const name = marker.getAttribute('aria-label')?.split(',')[0] ?? '';
    expect(name).not.toBe('');
    await user.keyboard(' ');
    expect(await screen.findByRole('heading', { name, level: 2 })).toBeTruthy();
    expect(marker.getAttribute('aria-pressed')).toBe('true');
  }, WHOLE_PAGE_TIMEOUT_MS);

  it('opens the detail panel from the headline list', async () => {
    const { user } = await renderApp();
    const headlines = within(screen.getByRole('region', { name: /^Next transits/ }));
    const [first] = headlines.getAllByRole('button');
    const name = first?.textContent ?? '';
    await user.click(first ?? document.body);
    expect(await screen.findByRole('complementary', { name })).toBeTruthy();
  });

  it('labels solar-system coordinates "of date" and takes them from the sky', async () => {
    const { user } = await renderApp();
    await user.click(within(await objectsTable()).getByRole('button', { name: 'Neptune' }));
    const panel = await screen.findByRole('complementary', { name: 'Neptune' });
    expect(within(panel).getByText('RA (of date)')).toBeTruthy();
    expect(within(panel).getByText('Dec (of date)')).toBeTruthy();
    expect(within(panel).queryByText(/J2000/)).toBeNull();
    expect(within(panel).getByText('unknown or variable')).toBeTruthy();
  });
});

describe('App: adding and deleting objects', () => {
  it('adds an object via lookup and selects it', async () => {
    const { user, fetched } = await renderApp();
    await user.click(screen.getByText('Add object'));
    const form = screen.getByRole('form', { name: 'Add an object' });
    await expectNoAxeViolations(form);

    await user.type(within(form).getByRole('textbox', { name: /^Name/ }), '3c345');
    await user.click(within(form).getByRole('button', { name: 'Look up' }));
    await within(form).findByText(/SIMBAD type QSO/);
    await user.click(within(form).getByRole('button', { name: 'Save object' }));

    const panel = await screen.findByRole('complementary', { name: '3C 345' });
    expect(screen.queryByRole('form', { name: 'Add an object' })).toBeNull();
    await waitFor(async () => {
      expect(await tableNames()).toContain('3C 345');
    });
    expect(screen.getByText(`${WITH_CUSTOM} of ${WITH_CUSTOM} objects`)).toBeTruthy();
    expect(within(panel).getByText('Custom object')).toBeTruthy();
    // The lookup is the only thing the page asked of another party.
    expect(fetched()).toEqual(['https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?3c345']);
  });

  it('deletes a custom object only after confirmation', async () => {
    storeCustomObject(CUSTOM_SOURCE);
    const { user } = await renderApp();
    expect(await tableNames()).toHaveLength(WITH_CUSTOM);
    await user.click(within(await objectsTable()).getByRole('button', { name: /^Garden Source/ }));
    const panel = await screen.findByRole('complementary', { name: 'Garden Source' });

    await user.click(within(panel).getByRole('button', { name: 'Delete this custom object' }));
    const confirm = within(panel).getByRole('group', { name: 'Confirm deleting Garden Source' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(await tableNames()).toContain('Garden Source');
    await user.click(within(panel).getByRole('button', { name: 'Delete this custom object' }));
    await user.click(within(panel).getByRole('button', { name: 'Yes, delete' }));

    await waitFor(() => {
      expect(screen.queryByRole('complementary')).toBeNull();
    });
    await waitFor(async () => {
      expect(await tableNames()).not.toContain('Garden Source');
    });
    expect(localStorage.getItem('sky-tracker.custom-objects.v1')).toBe('[]');
  });
});

describe('App: custom objects across browsers', () => {
  const openTransferPanel = async (user: UserEvent) => {
    await user.click(screen.getByText('Import or export'));
    return screen.getByRole('region', { name: 'Import or export custom objects' });
  };

  it('opens one of the two object panels at a time', async () => {
    const { user } = await renderApp();
    const show = controlGroup('Show');
    await user.click(show.getByRole('button', { name: 'Add object' }));
    expect(screen.getByRole('form', { name: 'Add an object' })).toBeTruthy();
    expect(show.getByRole('button', { name: 'Add object' }).getAttribute('aria-expanded')).toBe('true');

    const panel = await openTransferPanel(user);
    expect(screen.queryByRole('form', { name: 'Add an object' })).toBeNull();
    expect(within(panel).getByText(/kept in this browser only/)).toBeTruthy();
    await expectNoAxeViolations(panel);

    await user.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Import or export custom objects' })).toBeNull();
  });

  it('exports the custom objects to a file', async () => {
    storeCustomObject(CUSTOM_SOURCE);
    const urls = stubObjectUrls();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { user } = await renderApp();
    const panel = await openTransferPanel(user);
    await within(panel).findByText('There is 1 custom object.');

    await user.click(within(panel).getByRole('button', { name: 'Export to file' }));
    await within(panel).findByText('Exported 1 object to sky-tracker-custom-objects.json.');
    expect(click).toHaveBeenCalledTimes(1);
    const file: unknown = JSON.parse((await urls.created[0]?.text()) ?? '');
    expect(file).toMatchObject({
      format: 'sky-tracker/custom-objects',
      version: 1,
      objects: [{ id: 'custom-garden-source', name: 'Garden Source', source: 'custom' }],
    });
  });

  it('imports a file: adds what is new, reports the rest and works the sky out anew', async () => {
    storeCustomObject(CUSTOM_SOURCE);
    const { user } = await renderApp();
    const panel = await openTransferPanel(user);
    const file = new File(
      [
        JSON.stringify({
          format: 'sky-tracker/custom-objects',
          version: 1,
          objects: [
            { name: 'Imported One', ra_deg: 40, dec_deg: 60, kind: 'quasar' },
            { name: 'Garden Source', ra_deg: 1, dec_deg: 2 },
            { name: 'Too far north', ra_deg: 1, dec_deg: 95 },
          ],
        }),
      ],
      'objects.json',
      { type: 'application/json' },
    );
    await user.upload(within(panel).getByLabelText('Import from file'), file);

    await within(panel).findByText(/^Added 1 object: Imported One\./);
    expect(within(panel).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Entry 2 (Garden Source): An object with this name exists already.',
      'Entry 3 (Too far north): The declination must be between \u221290° and +90°.',
    ]);
    await within(panel).findByText('There are 2 custom objects.');
    await waitFor(async () => {
      expect(await tableNames()).toContain('Imported One');
    });
    expect(screen.getByText(`${WITH_CUSTOM + 1} of ${WITH_CUSTOM + 1} objects`)).toBeTruthy();
  });
});

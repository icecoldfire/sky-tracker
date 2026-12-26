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
import { SkyDataError } from './skyData/skyData';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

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
    expect(within(form).getByText('Latitude must be between \u221290 and 90.').id).toBe(
      lat.getAttribute('aria-describedby'),
    );
    expect(document.activeElement).toBe(lat);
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
    expect(station.queryByText(/1415\.6 MHz/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Sky over Back garden' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Observing location' })).toBeNull();
    await objectsTable();
    expect(jobParams(jobs(), 'sky').at(-1)).toEqual({
      lat: 50.85,
      lon: 4.35,
      elevation_m: 62,
      min_alt: 20,
      pointing: null,
      time: '2026-12-24T18:00:00Z',
    });
  });

  it('starts from the saved location on the next page load and can reset to the station', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SAVED_SITE));
    const { jobs, user } = await renderApp();
    const station = controlGroup('Station');
    expect(station.getByText('Back garden')).toBeTruthy();
    // The saved location is used for the very first calculation.
    expect(jobParams(jobs(), 'sky')).toEqual([
      { lat: 50.85, lon: 4.35, elevation_m: 62, min_alt: 20, pointing: null, time: '2026-12-24T18:00:00Z' },
    ]);

    await user.click(station.getByRole('button', { name: 'Change location' }));
    await user.click(screen.getByRole('button', { name: 'Reset to the station' }));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(await station.findByText('Urania interferometer')).toBeTruthy();
    await objectsTable();
    expect(jobParams(jobs(), 'sky').at(-1)).toEqual({
      ...STATION,
      min_alt: 20,
      pointing: null,
      time: '2026-12-24T18:00:00Z',
    });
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
  });

  it('has no accessibility violations with the detail panel open', async () => {
    const { user, container } = await renderApp();
    await user.click(within(await objectsTable()).getByRole('button', { name: /^Cygnus A/ }));
    const panel = await screen.findByRole('complementary', { name: 'Cygnus A' });
    await within(panel).findByRole('img', { name: /^Altitude of Cygnus A/ });
    await expectNoAxeViolations(container);
  });

  it('opens the detail panel from the dome with the keyboard', async () => {
    const { user } = await renderApp();
    const dome = screen.getByRole('group', { name: /^Sky dome/ });
    const marker = await tabTo(user, (el) => dome.contains(el) && el.getAttribute('role') === 'button');
    const name = marker.getAttribute('aria-label')?.split(',')[0] ?? '';
    expect(name).not.toBe('');
    await user.keyboard(' ');
    expect(await screen.findByRole('heading', { name, level: 2 })).toBeTruthy();
    expect(marker.getAttribute('aria-pressed')).toBe('true');
  });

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

describe('App: a deletion belongs to the object it was begun for', () => {
  const OTHER = 'Shed Source';

  /** The page with two custom objects and the question whether to delete the first on screen. */
  async function askToDeleteFirst() {
    storeCustomObject(CUSTOM_SOURCE);
    storeCustomObject({ ...CUSTOM_SOURCE, name: OTHER, dec_deg: 50 });
    const app = await renderApp();
    const deleteObject = vi.spyOn(app.skyData, 'deleteObject');
    const select = async (name: string) => {
      await app.user.click(within(await objectsTable()).getByRole('button', { name }));
      return screen.findByRole('complementary', { name });
    };
    const first = await select(CUSTOM_SOURCE.name);
    await app.user.click(within(first).getByRole('button', { name: 'Delete this custom object' }));
    return { ...app, deleteObject, select, first };
  }

  /** A promise that is settled by hand. */
  function manualPromise() {
    const settlers: { resolve: () => void; reject: (reason: unknown) => void }[] = [];
    const promise = new Promise<void>((resolve, reject) => {
      settlers.push({ resolve, reject });
    });
    return {
      promise,
      resolve: () => {
        settlers.forEach(({ resolve }) => {
          resolve();
        });
      },
      reject: (reason: unknown) => {
        settlers.forEach(({ reject }) => {
          reject(reason);
        });
      },
    };
  }

  /** The panel offers to delete its object, and nothing has been begun. */
  function expectNothingBegun(element: HTMLElement) {
    const panel = within(element);
    expect(panel.getByRole('button', { name: 'Delete this custom object' })).toBeTruthy();
    expect(panel.queryByRole('group', { name: /^Confirm deleting/ })).toBeNull();
    expect(panel.queryByRole('alert')).toBeNull();
    expect(panel.queryByText('Deleting…')).toBeNull();
  }

  it('does not carry the question over to the next object', async () => {
    const { select, deleteObject } = await askToDeleteFirst();
    expectNothingBegun(await select(OTHER));
    expectNothingBegun(await select(CUSTOM_SOURCE.name));
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('does not offer to retry a failed deletion on the next object', async () => {
    const { user, select, first, deleteObject } = await askToDeleteFirst();
    deleteObject.mockRejectedValue(new SkyDataError('storage', { code: 'storage_refused', detail: null }));
    await user.click(within(first).getByRole('button', { name: 'Yes, delete' }));
    expect((await within(first).findByRole('alert')).textContent).toContain('Could not delete the object');

    const other = await select(OTHER);
    expectNothingBegun(other);
    expect(within(other).queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(deleteObject).toHaveBeenCalledOnce();
  });

  it('does not show the next object as being deleted while the deletion is under way', async () => {
    const { user, select, first, deleteObject } = await askToDeleteFirst();
    deleteObject.mockReturnValue(new Promise<void>(() => undefined));
    await user.click(within(first).getByRole('button', { name: 'Yes, delete' }));
    expect(within(first).getByRole('button', { name: 'Deleting…' })).toBeTruthy();
    expectNothingBegun(await select(OTHER));
  });

  it('completes a confirmed deletion whatever is selected by then, and keeps that selection', async () => {
    const { user, select, first, deleteObject, skyData } = await askToDeleteFirst();
    const allowed = manualPromise();
    deleteObject.mockRestore();
    const { deleteObject: perform } = skyData;
    vi.spyOn(skyData, 'deleteObject').mockImplementation(async (id) => {
      await allowed.promise;
      return perform(id);
    });
    await user.click(within(first).getByRole('button', { name: 'Yes, delete' }));
    await select(OTHER);
    expect(await tableNames()).toContain(CUSTOM_SOURCE.name);

    allowed.resolve();
    await waitFor(async () => {
      expect(await tableNames()).not.toContain(CUSTOM_SOURCE.name);
    });
    expect(await tableNames()).toContain(OTHER);
    expect(screen.getByRole('complementary', { name: OTHER })).toBeTruthy();
  });

  it('shows a deletion that failed out of sight when its object is selected again', async () => {
    const { user, select, first, deleteObject } = await askToDeleteFirst();
    const refused = manualPromise();
    deleteObject.mockReturnValue(refused.promise);
    await user.click(within(first).getByRole('button', { name: 'Yes, delete' }));
    expectNothingBegun(await select(OTHER));
    refused.reject(new SkyDataError('storage', { code: 'storage_refused', detail: null }));
    const again = await select(CUSTOM_SOURCE.name);
    expect((await within(again).findByRole('alert')).textContent).toContain('Could not delete the object');
  });
});

describe('App: settings the browser does not keep', () => {
  const fill = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no room', 'QuotaExceededError');
    });
  const notice = () => screen.queryByText(/^Not saved in this browser/)?.textContent;

  it('names each of the four, until it can be saved again', async () => {
    const { user } = await renderApp();
    expect(notice()).toBeUndefined();
    const setItem = fill();

    await user.click(screen.getByRole('radio', { name: 'English (EN)' }));
    expect(notice()).toBe('Not saved in this browser: Language');
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(notice()).toBe('Not saved in this browser: Theme, Language');
    await user.click(screen.getByRole('checkbox', { name: 'Apply dish pointing' }));
    expect(notice()).toBe('Not saved in this browser: Dish pointing, Theme, Language');
    await user.click(controlGroup('Station').getByRole('button', { name: 'Change location' }));
    await user.click(screen.getByRole('button', { name: 'Save location' }));
    expect(notice()).toBe('Not saved in this browser: Observing location, Dish pointing, Theme, Language');
    expect(screen.getByText('The browser says: no room')).toBeTruthy();

    setItem.mockRestore();
    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(notice()).toBe('Not saved in this browser: Observing location, Dish pointing, Language');
  });

  it('does not call a location saved that was not', async () => {
    const { user } = await renderApp();
    const change = controlGroup('Station').getByRole('button', { name: 'Change location' });
    await user.click(change);
    expect(screen.getByText('Saved in this browser only.')).toBeTruthy();
    fill();
    await user.click(screen.getByRole('button', { name: 'Save location' }));
    await user.click(change);
    expect(screen.queryByText('Saved in this browser only.')).toBeNull();
    expect(
      screen.getByText('The browser did not save this location: it is used until the page is closed.'),
    ).toBeTruthy();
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
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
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

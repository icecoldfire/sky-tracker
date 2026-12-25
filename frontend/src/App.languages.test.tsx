import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadCatalog } from './catalog/catalog';
import { CUSTOM_OBJECTS_KEY } from './catalog/customObjectStore';
import { localizeObject } from './i18n/catalogText';
import type { Language } from './i18n/locales';
import {
  chooseLanguage,
  controlGroup,
  expectNoAxeViolations,
  objectsTable,
  pageI18n,
  renderApp,
  renderAppNow,
  setupUser,
  tableNames,
  timelineNames,
  WHOLE_PAGE_TIMEOUT_MS,
} from './test/appHarness';
import { CUSTOM_SOURCE, storeCustomObject } from './test/localData';

vi.setConfig({ testTimeout: WHOLE_PAGE_TIMEOUT_MS });

const POINTING_KEY = 'sky-tracker.pointing.v1';
const CATALOGUE = loadCatalog().objects;

/** Attributes whose value is read out or shown to the user. */
const TEXT_ATTRIBUTES = ['aria-label', 'aria-valuetext', 'title', 'placeholder', 'alt'] as const;

/** Every text on the page, shown or read out: each text node and each attribute of the list above. */
function textsOnPage(): Set<string> {
  const texts = new Set<string>();
  const add = (text: string | null) => {
    const tidy = text?.trim() ?? '';
    if (tidy !== '') texts.add(tidy);
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() !== null) add(walker.currentNode.nodeValue);
  for (const name of TEXT_ATTRIBUTES) {
    for (const element of document.body.querySelectorAll(`[${name}]`)) add(element.getAttribute(name));
  }
  return texts;
}

/** Brings the page into every state that has texts of its own and returns all the texts met. */
async function textsOfWholePage(language: Language): Promise<Set<string>> {
  localStorage.clear();
  chooseLanguage(language);
  storeCustomObject(CUSTOM_SOURCE);
  // At the lower culmination of Cassiopeia A, 20° up under the pole.
  localStorage.setItem(
    POINTING_KEY,
    JSON.stringify({ enabled: true, elevationDeg: 22, direction: 'north', beamWidthDeg: 10 }),
  );
  const texts = new Set<string>();
  const collect = () => {
    for (const text of textsOnPage()) texts.add(text);
  };
  const { user, frames, unmount, breakEngine } = await renderApp();
  const { t } = pageI18n();
  const press = async (name: string) => {
    await user.click(screen.getByRole('button', { name }));
    collect();
  };
  collect();

  // The place, with a mistake in it.
  await user.click(controlGroup(t('topBar.station')).getByRole('button'));
  await user.clear(screen.getByRole('textbox', { name: t('site.name') }));
  await press(t('site.save'));
  await user.click(
    within(screen.getByRole('form', { name: t('site.title') })).getByRole('button', { name: t('common.cancel') }),
  );

  // Every transit instead of those in the beam only, and a filter that leaves nothing.
  await user.click(screen.getByRole('checkbox', { name: t('schedule.showAll') }));
  collect();
  const search = screen.getByRole('searchbox');
  await user.type(search, 'nowhere');
  collect();
  await user.clear(search);

  // The panels for the user's own objects.
  await press(t('show.add'));
  await press(t('objects.save'));
  await press(t('lookup.start'));
  await press(t('show.transfer'));
  await waitFor(() => {
    expect(screen.getByText(t('objects.count', { count: 1 }))).toBeTruthy();
  });
  collect();
  await press(t('show.transfer'));

  // An object of the user and a built-in one that sets.
  for (const name of [CUSTOM_SOURCE.name, 'Virgo A']) {
    await user.click(within(await objectsTable()).getByRole('button', { name }));
    const panel = within(screen.getByRole('complementary'));
    await panel.findByRole('img');
    collect();
    if (name === CUSTOM_SOURCE.name) await press(t('detail.delete'));
    await user.click(panel.getByRole('button', { name: t('common.close') }));
  }

  // The animation, on its way and paused.
  await press(t('playback.play'));
  act(() => {
    frames.tick(1000);
  });
  collect();
  await press(t('playback.pause'));
  await press(t('playback.toStart'));

  // Without dish pointing.
  await user.click(screen.getByRole('checkbox', { name: t('pointing.apply') }));
  collect();

  // Calculations that fail while there is something to show.
  breakEngine('crash');
  await press(t('plan.steps.dayForward.name'));
  await screen.findByText(t('status.passes.updateFailed'));
  collect();
  unmount();

  // Stored objects that cannot be read, and nothing to show.
  localStorage.setItem(CUSTOM_OBJECTS_KEY, 'damaged');
  const broken = renderAppNow({ engineBrokenBy: 'crash' });
  await screen.findByText(t('storage.unreadable'));
  await screen.findByText(t('status.passes.failed'));
  collect();
  await setupUser().click(screen.getByRole('button', { name: t('storage.discard') }));
  collect();
  broken.unmount();
  return texts;
}

/** What is rightly the same in both languages, apart from names of objects. */
const SAME_IN_BOTH: readonly RegExp[] = [
  /\bSky Tracker\b/g, // the name of the app
  /\b(?:CET|UTC|LST)\b/g, // time zones and sidereal time
  /\bEnglish \(EN\)|\bNederlands \(NL\)|\b(?:EN|NL)\b/g, // each language is named in itself
  /\bAuto\b/g,
  /^(?:Quasar|Pulsar)$/g, // spelled the same
  /^(?:N|W|NW)$/g, // points of the compass
  /\d ?(?:Jy|min\/s|wk|d|m)$/g, // units after a number
];

describe('App in Dutch', () => {
  it('shows the station, the numbers, the days and the names the Dutch way', async () => {
    chooseLanguage('nl');
    await renderApp();
    expect(document.documentElement.lang).toBe('nl');
    const station = controlGroup('Waarnemingsstation');
    expect(station.getByText('Urania-interferometer')).toBeTruthy();
    expect(station.getByText('51,190° NB, 4,581° OL')).toBeTruthy();
    expect(station.getByText(/1420,4 MHz · basislijn van 149 golflengten/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Hemel boven de Urania-interferometer' })).toBeTruthy();
    expect(screen.getByText('do 24 dec 2026 19:00 CET')).toBeTruthy();
    expect(
      screen.getByText(
        /^Urania-interferometer \(51,190° NB, 4,581° OL\) · do 24 dec 2026 19:00 tot vr 25 dec 2026 19:00 CET/,
      ),
    ).toBeTruthy();
    expect(await tableNames()).toEqual(
      expect.arrayContaining(['Zon', 'Maan', 'Saturnus', 'Rosettenevel', 'Cassiopeia A']),
    );
    expect(timelineNames().length).toBeGreaterThan(5);
  });

  it('finds an object by its name in either language and tells about it in Dutch', async () => {
    chooseLanguage('nl');
    const { user } = await renderApp();
    const search = screen.getByRole('searchbox', { name: 'Zoeken op naam of alias' });
    for (const query of ['krabnevel', 'crab nebula']) {
      await user.clear(search);
      await user.type(search, query);
      expect(await tableNames()).toEqual(['Taurus A']);
    }
    await user.click(within(await objectsTable()).getByRole('button', { name: 'Taurus A' }));
    const panel = within(screen.getByRole('complementary', { name: 'Taurus A' }));
    expect(panel.getByText(/^Krabnevel, de rest van de supernova van 1054/)).toBeTruthy();
    expect(panel.getByText('Supernovarest')).toBeTruthy();
    expect(panel.getByText('05u 34m 31,9s')).toBeTruthy();
    expect(await panel.findByRole('img', { name: /^Hoogte van Taurus A van 19:00 tot/ })).toBeTruthy();
  });

  it('takes a dish elevation with a comma or a point, and explains a wrong one', async () => {
    chooseLanguage('nl');
    const { user } = await renderApp();
    const pointing = controlGroup('Richting van de schotels');
    await user.click(pointing.getByRole('checkbox', { name: 'Richting van de schotels toepassen' }));
    const elevation = pointing.getByRole('textbox', { name: 'Elevatie' });
    for (const typed of ['60,5', '60.5']) {
      await user.clear(elevation);
      await user.type(elevation, typed);
      expect(screen.getByTestId('pointing-declination').textContent).toBe('+21,7°');
    }
    await user.clear(elevation);
    await user.type(elevation, '95');
    expect(pointing.getByText('De elevatie moet tussen 0° en 90° liggen.')).toBeTruthy();
    expect(await screen.findByText(/^\d+ van \d+ meridiaandoorgangen liggen in de bundel$/)).toBeTruthy();
  });

  it('adds an object typed with decimal commas', async () => {
    chooseLanguage('nl');
    const { user } = await renderApp();
    await user.click(controlGroup('Tonen').getByRole('button', { name: 'Object toevoegen' }));
    const form = within(screen.getByRole('form', { name: 'Een object toevoegen' }));
    await user.click(form.getByRole('button', { name: 'Object bewaren' }));
    expect(form.getByText('Vul een naam in.')).toBeTruthy();
    await user.type(form.getByRole('textbox', { name: 'Naam' }), 'Tuinbron');
    await user.type(form.getByRole('textbox', { name: 'Rechte klimming' }), '202,7845');
    await user.type(form.getByRole('textbox', { name: 'Declinatie' }), '30,5092');
    await user.type(form.getByRole('textbox', { name: /^Flux/ }), '14,7');
    await user.click(form.getByRole('button', { name: 'Object bewaren' }));
    const panel = within(await screen.findByRole('complementary', { name: 'Tuinbron' }));
    expect(panel.getByText('13u 31m 08,3s')).toBeTruthy();
    expect(panel.getByText('15 Jy')).toBeTruthy();
    expect(panel.getByText('Eigen object')).toBeTruthy();
  });

  it('changes language in place: the page keeps its state and works nothing out anew', async () => {
    const { user, jobs } = await renderApp();
    await user.click(within(await objectsTable()).getByRole('button', { name: 'Saturn' }));
    await screen.findByRole('img', { name: /^Altitude of Saturn/ });
    // The dome may ask for its markers again; the lists, the table and the chart may not.
    const calculations = () => jobs().filter(({ kind }) => kind !== 'positions').length;
    const before = calculations();
    await user.click(screen.getByRole('radio', { name: 'Nederlands (NL)' }));
    expect(screen.getByRole('complementary', { name: 'Saturnus' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /^Hoogte van Saturnus/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Doorgangsschema' })).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Auto: taal van de browser volgen' }));
    expect(screen.getByRole('complementary', { name: 'Saturn' })).toBeTruthy();
    expect(calculations()).toBe(before);
  });

  it('has no accessibility violations, with the forms and the detail panel open', async () => {
    chooseLanguage('nl');
    localStorage.setItem(
      POINTING_KEY,
      JSON.stringify({ enabled: true, elevationDeg: 60, direction: 'south', beamWidthDeg: 5 }),
    );
    const { user, container } = await renderApp();
    await user.click(screen.getByRole('button', { name: 'Locatie wijzigen' }));
    await user.click(screen.getByRole('button', { name: 'Object toevoegen' }));
    await user.click(within(await objectsTable()).getByRole('button', { name: 'Zon' }));
    await screen.findByRole('img', { name: /^Hoogte van Zon/ });
    await expectNoAxeViolations(container);
  });

  it(
    'has no text left in English, in any state of the page',
    async () => {
      const english = await textsOfWholePage('en');
      const dutch = await textsOfWholePage('nl');
      expect(dutch.size).toBeGreaterThan(300);
      const names = CATALOGUE.flatMap((object) => {
        const [inEnglish, inDutch] = [localizeObject(object, 'en'), localizeObject(object, 'nl')];
        return [inEnglish.name, ...inEnglish.aliases].filter((name) =>
          [inDutch.name, ...inDutch.aliases].includes(name),
        );
      });
      const withoutAllowed = (text: string): string => {
        const rest = [...names, CUSTOM_SOURCE.name]
          .sort((a, b) => b.length - a.length)
          .reduce((left, name) => left.replaceAll(name, ''), text);
        return SAME_IN_BOTH.reduce((left, pattern) => left.replace(pattern, ''), rest);
      };
      const untranslated = [...dutch].filter((text) => english.has(text) && /\p{L}/u.test(withoutAllowed(text)));
      expect(untranslated).toEqual([]);
    },
    3 * WHOLE_PAGE_TIMEOUT_MS,
  );
});

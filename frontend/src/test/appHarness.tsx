// Shared helpers for the tests that render the whole page.
import { configure, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { expect } from 'vitest';
import { axe } from 'vitest-axe';
import { App } from '../App';
import type { Motion } from '../App';
import type { Clock } from '../hooks/useNow';
import { i18nFor } from '../i18n/i18n';
import type { I18n } from '../i18n/i18n';
import { LanguageProvider } from '../i18n/LanguageProvider';
import { LANGUAGE_STORAGE_KEY } from '../i18n/languages';
import { LANGUAGES } from '../i18n/locales';
import type { Language } from '../i18n/locales';
import { fakeSkyData } from './fakeSkyData';
import { SkyDataContext } from '../skyData/context';
import type { PassesParams, SkyParams } from '../model/types';
import type { EngineJob } from '../skyData/engine';
import type { SkyData } from '../skyData/skyData';
import { testClock } from './fixtures';
import { manualFrames } from './frames';
import { installTestData } from './localData';

const MAX_TAB_STOPS = 300;
/**
 * How long a query waits for something to appear: enough for the debounce of a slider and a real
 * recalculation and render of the whole page, also while every other core is running tests.
 */
const RECALCULATION_TIMEOUT_MS = 10_000;
configure({ asyncUtilTimeout: RECALCULATION_TIMEOUT_MS });

/**
 * Budget for a test of the whole page. It runs the real calculations, some tests half a dozen
 * times, or walks the page with Tab or axe: a few seconds, more while other test files run.
 */
export const WHOLE_PAGE_TIMEOUT_MS = 20_000;
// jsdom has no layout or canvas, so axe cannot measure contrast; styles/tokens.test.ts covers it.
const AXE_OPTIONS = { rules: { 'color-contrast': { enabled: false } } };

/** The texts of the language the page is in, for what a test looks up in either language. */
export function pageI18n(): I18n {
  const language = LANGUAGES.find((each) => each === document.documentElement.lang);
  if (language === undefined) throw new Error('the page does not say which language it is in');
  return i18nFor(language);
}

const startsWith = (start: string) => (name: string) => name.startsWith(start);

/** The caption of each table starts with the title of its section. */
export const objectsTable = () => screen.findByRole('table', { name: startsWith(pageI18n().t('table.title')) });
const scheduleTable = () => screen.findByRole('table', { name: startsWith(pageI18n().t('schedule.title')) });

/**
 * Queries inside one of the named control groups ("Station", "Plan for", "Dish pointing",
 * "Show", "Time animation"). Looking a button up by name across the whole page makes testing-library compute the
 * accessible name of every button on it, a few hundred of them, which costs about half a second a
 * query; inside a group it is immediate.
 */
export const controlGroup = (name: string) => within(screen.getByRole('group', { name }));

/** Keyboard and pointer without the artificial pause between events, which only costs time here. */
export const setupUser = () => userEvent.setup({ delay: null });

/** Makes the page speak `language`, as if the user had chosen it on an earlier visit. */
export function chooseLanguage(language: Language): void {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
}

/**
 * Renders `ui` with a language (see `chooseLanguage`; English if none was chosen) and the SkyData
 * implementation it is to talk to; `rerender` keeps both.
 */
export function renderWithSkyData(ui: ReactElement, skyData: SkyData) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LanguageProvider>
      <SkyDataContext value={skyData}>{children}</SkyDataContext>
    </LanguageProvider>
  );
  return render(ui, { wrapper });
}

/** Renders a component that needs a language and asks for no data. */
export const renderUi = (ui: ReactElement) => renderWithSkyData(ui, fakeSkyData());

export interface AppOptions {
  clock?: Clock;
  /** Whether the user has asked the system for reduced motion. */
  reducedMotion?: boolean;
  /** Makes the calculations fail from the first one on, the way a crashed worker does. */
  engineBrokenBy?: string;
}

/**
 * Renders the app on its own calculations (see `installTestData`), with animation frames that
 * pass only when the test says so.
 */
export function renderAppNow({ clock = testClock, reducedMotion = false, engineBrokenBy }: AppOptions = {}) {
  const data = installTestData();
  if (engineBrokenBy !== undefined) data.breakEngine(engineBrokenBy);
  const frames = manualFrames();
  const motion: Motion = { frames: frames.scheduler, prefersReducedMotion: () => reducedMotion };
  const view = renderWithSkyData(<App clock={clock} motion={motion} />, data.skyData);
  return { ...data, frames, user: setupUser(), ...view };
}

/** Renders the app with a frozen clock and waits until sky and passes are on screen. */
export async function renderApp(options?: AppOptions) {
  const app = renderAppNow(options);
  await objectsTable();
  await scheduleTable();
  return app;
}

/** The parameters of every calculation of one kind asked for so far. */
export function jobParams(jobs: readonly EngineJob[], kind: 'sky'): SkyParams[];
export function jobParams(jobs: readonly EngineJob[], kind: 'passes'): PassesParams[];
export function jobParams(jobs: readonly EngineJob[], kind: 'sky' | 'passes'): (SkyParams | PassesParams)[] {
  return jobs.flatMap((job) => (job.kind === kind ? [job.params] : []));
}

/** Names in the object table, in row order. */
export async function tableNames(): Promise<string[]> {
  const [, ...rows] = within(await objectsTable()).getAllByRole('row');
  return rows.map((row) => within(row).getByRole('button').textContent);
}

export const timelineNames = (): string[] =>
  within(screen.getByRole('region', { name: startsWith(pageI18n().t('timeline.title', { limit: '' })) }))
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('button').textContent);

/** Presses Tab until the focused element satisfies `matches`; fails if it is never reached. */
export async function tabTo(
  user: ReturnType<typeof setupUser>,
  matches: (element: Element) => boolean,
): Promise<Element> {
  for (let i = 0; i < MAX_TAB_STOPS; i++) {
    await user.tab();
    const focused = document.activeElement;
    if (focused && matches(focused)) return focused;
  }
  throw new Error('element is not reachable with Tab');
}

export async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const results = await axe(container, AXE_OPTIONS);
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

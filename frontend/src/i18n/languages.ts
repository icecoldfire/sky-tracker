// The languages of the user interface, and which one is in use: the one the user chose, or else
// the first of the browser's preferred languages that the app speaks.

import { readSetting, writeSetting } from '../lib/settingStorage';
import type { SaveResult } from '../lib/settingStorage';
import { LANGUAGES } from './locales';
import type { Language } from './locales';

/** Used when the browser prefers none of the languages above. */
const FALLBACK_LANGUAGE: Language = 'en';

/** `auto` follows the browser; the others hold whatever the browser says. */
export type LanguageChoice = 'auto' | Language;
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ['auto', ...LANGUAGES];
const DEFAULT_LANGUAGE_CHOICE: LanguageChoice = 'auto';
export const LANGUAGE_STORAGE_KEY = 'sky-tracker.language.v1';

/** The language of a BCP 47 tag such as "nl-BE" or "EN", if the app speaks it. */
function languageOfTag(tag: string): Language | undefined {
  const [primary = ''] = tag.toLowerCase().split('-');
  return LANGUAGES.find((language) => language === primary);
}

/** The first of `preferred` (the browser's languages, best first) that the app speaks. */
export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const language = languageOfTag(tag);
    if (language !== undefined) return language;
  }
  return FALLBACK_LANGUAGE;
}

/** The stored choice, or the default for anything that is not one of the choices. */
export function parseLanguageChoice(raw: string | null): LanguageChoice {
  return LANGUAGE_CHOICES.find((choice) => choice === raw) ?? DEFAULT_LANGUAGE_CHOICE;
}

export function loadLanguageChoice(): LanguageChoice {
  return parseLanguageChoice(readSetting(LANGUAGE_STORAGE_KEY));
}

export function saveLanguageChoice(choice: LanguageChoice): SaveResult {
  return writeSetting(LANGUAGE_STORAGE_KEY, choice === DEFAULT_LANGUAGE_CHOICE ? null : choice);
}

/** Tells the browser (and assistive technology) which language the page is in. */
export function applyLanguage(language: Language, root: HTMLElement = document.documentElement): void {
  root.lang = language;
}

// The languages the app speaks. To add one, put its JSON file in this folder, with the same keys as
// en.json, and register it in the list below; its name, short code and locale come from the file.

import en from './en.json';
import nl from './nl.json';

export const LOCALE_FILES = [
  { language: 'en', content: en },
  { language: 'nl', content: nl },
] as const satisfies readonly { language: string; content: unknown }[];

export type Language = (typeof LOCALE_FILES)[number]['language'];

export const LANGUAGES: readonly Language[] = LOCALE_FILES.map(({ language }) => language);

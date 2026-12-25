// The texts that go with the built-in objects: names, descriptions and popular names per language.

import { slug } from '../catalog/slug';
import type { SkyObject } from '../model/types';
import { LANGUAGES } from './locales';
import type { Language } from './locales';
import type en from './locales/en.json';
import { messagesOf } from './messages';

/** The part of the language files with the texts of the catalogue, and its sections. */
const CATALOG = 'catalog' as const satisfies keyof typeof en;
type CatalogSection = keyof (typeof en)[typeof CATALOG];

/** The text for an object or alias, if the section has one: only names that need translating are there. */
function catalogText(section: CatalogSection, id: string, language: Language): string | undefined {
  const message = messagesOf(language).get(`${CATALOG}.${section}.${id}`);
  return typeof message === 'string' ? message : undefined;
}

const nameIn = (object: SkyObject, language: Language): string =>
  catalogText('names', object.id, language) ?? object.name;

const aliasesIn = (object: SkyObject, language: Language): string[] =>
  object.aliases.map((alias) => catalogText('aliases', slug(alias), language) ?? alias);

/**
 * `object` as it is called and described in `language`. Most names are the same in every language
 * and stay as they are, and so does an object of the user's own.
 */
export function localizeObject(object: SkyObject, language: Language): SkyObject {
  if (object.source === 'custom') return object;
  return {
    ...object,
    name: nameIn(object, language),
    aliases: aliasesIn(object, language),
    description: catalogText('descriptions', object.id, language) ?? object.description,
  };
}

/** Every name an object can be found by: its own and those it has in any of the app's languages. */
export function searchTerms(object: SkyObject): string[] {
  const own = [object.name, ...object.aliases];
  if (object.source === 'custom') return own;
  const translated = LANGUAGES.flatMap((language) => [nameIn(object, language), ...aliasesIn(object, language)]);
  return [...new Set([...own, ...translated])];
}

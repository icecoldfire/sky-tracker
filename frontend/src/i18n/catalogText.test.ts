import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../catalog/catalog';
import { slug } from '../catalog/slug';
import { makeObject } from '../test/fixtures';
import { localizeObject, searchTerms } from './catalogText';
import { LANGUAGES } from './locales';
import { messagesOf } from './messages';

const { objects } = loadCatalog();
const idsIn = (section: string): string[] =>
  [...messagesOf('en').keys()]
    .filter((key) => key.startsWith(`${section}.`))
    .map((key) => key.slice(section.length + 1));

function objectWithId(id: string) {
  const object = objects.find((each) => each.id === id);
  if (object === undefined) throw new Error(`no object "${id}"`);
  return object;
}

describe('the texts of the catalogue', () => {
  it('describe every object in every language, and no others', () => {
    expect(idsIn('catalog.descriptions').sort()).toEqual(objects.map(({ id }) => id).sort());
    for (const object of objects) {
      const texts = LANGUAGES.map((language) => localizeObject(object, language).description);
      expect(texts.every((text) => text !== '')).toBe(true);
      expect(new Set(texts).size, object.id).toBe(LANGUAGES.length);
    }
  });

  it('name only objects and aliases that exist, in English as the catalogue does', () => {
    for (const id of idsIn('catalog.names')) {
      expect(localizeObject(objectWithId(id), 'en').name).toBe(objectWithId(id).name);
    }
    const aliases = objects.flatMap((object) => object.aliases);
    for (const key of idsIn('catalog.aliases')) {
      const alias = aliases.find((each) => slug(each) === key);
      expect(messagesOf('en').get(`catalog.aliases.${key}`), key).toBe(alias);
    }
  });

  it('name the bodies of the solar system in Dutch', () => {
    const bodies = objects.filter(({ source }) => source === 'solar_system');
    expect(bodies.map((body) => localizeObject(body, 'nl').name)).toEqual([
      'Zon',
      'Maan',
      'Mercurius',
      'Venus',
      'Mars',
      'Jupiter',
      'Saturnus',
      'Uranus',
      'Neptunus',
    ]);
  });

  it('leave an object of the user alone, even with the id of a built-in one', () => {
    const own = makeObject({ id: 'sun', name: 'Sun', source: 'custom', description: 'Mine' });
    expect(localizeObject(own, 'nl')).toBe(own);
    expect(searchTerms(own)).toEqual(['Sun', ...own.aliases]);
  });

  it('can be searched by the names of every language, each once', () => {
    expect(searchTerms(objectWithId('saturn'))).toEqual(expect.arrayContaining(['Saturn', 'Saturnus']));
    const terms = searchTerms(objectWithId('tau-a'));
    expect(terms).toEqual(expect.arrayContaining(['Taurus A', 'Crab Nebula', 'Krabnevel']));
    expect(new Set(terms).size).toBe(terms.length);
  });
});

import { describe, expect, it } from 'vitest';
import { isRecord } from '../lib/shape';
import { LANGUAGES, LOCALE_FILES } from './locales';
import en from './locales/en.json';
import { flattenMessages, messagesOf, parseMessages, textsOf } from './messages';
import type { Message } from './messages';
import { marksIn, placeholdersIn } from './template';

/** A copy of a language file with the message at `path` replaced, or removed when it is undefined. */
function withMessage(content: unknown, path: string, message: unknown): unknown {
  if (!isRecord(content)) throw new Error(`nothing at "${path}"`);
  const [key = '', ...rest] = path.split('.');
  const next = rest.length === 0 ? message : withMessage(content[key], rest.join('.'), message);
  return Object.fromEntries(
    Object.entries({ ...content, [key]: next }).filter(([, value]) => value !== undefined),
  );
}

function localeOf(messages: ReadonlyMap<string, Message>): string {
  const locale = messages.get('language.locale');
  if (typeof locale !== 'string') throw new Error('no locale');
  return locale;
}

const names = (message: Message, find: (text: string) => string[]): string[][] => textsOf(message).map(find);

describe.each(LOCALE_FILES)('the language file $language', ({ language, content }) => {
  const reference = flattenMessages(en);
  const messages = flattenMessages(content);

  it('has the same messages as the English one', () => {
    expect([...messages.keys()].sort()).toEqual([...reference.keys()].sort());
  });

  it('has the same placeholders and marks in every message and every plural form', () => {
    for (const [key, message] of messages) {
      const [inEnglish = ''] = textsOf(reference.get(key) ?? '');
      for (const found of names(message, placeholdersIn)) expect(found, key).toEqual(placeholdersIn(inEnglish));
      for (const found of names(message, marksIn)) expect(found, key).toEqual(marksIn(inEnglish));
    }
  });

  it('has plural forms at least where English has them, one for each category of its language', () => {
    const categories = [...new Intl.PluralRules(localeOf(messages)).resolvedOptions().pluralCategories].sort();
    for (const [key, message] of messages) {
      if (typeof message === 'string') expect(typeof reference.get(key), key).toBe('string');
      else expect(Object.keys(message).sort(), key).toEqual(categories);
    }
  });

  it('has no empty texts, and none with space around it', () => {
    for (const [key, message] of messages) {
      for (const text of textsOf(message)) {
        expect(text, key).not.toBe('');
        expect(text.trim(), key).toBe(text);
      }
    }
  });

  it('names a locale of its own language', () => {
    expect(new Intl.Locale(localeOf(messages)).language).toBe(language);
  });

  it('is accepted', () => {
    expect(messagesOf(language)).toEqual(messages);
  });
});

describe('parseMessages', () => {
  it('knows every language of the app', () => {
    expect(LANGUAGES).toEqual(['en', 'nl']);
  });

  it.each([
    ['a missing message', 'common.close', undefined],
    ['a message English does not have', 'common.extra', 'Extra'],
    ['an empty text', 'common.close', '  '],
    ['a value that is not a text', 'common.close', 3],
    ['a missing placeholder', 'plan.dateTime', 'Date and time'],
    ['a misspelt placeholder', 'plan.dateTime', 'Date and time ({zoen})'],
    ['a placeholder where none belongs', 'common.close', 'Close {name}'],
    ['a missing mark', 'pointing.declination', 'Pointing at declination {declination}'],
    ['plural forms where one text belongs', 'common.close', { one: 'Close', other: 'Close' }],
    ['one text where plural forms belong', 'objects.count', 'There are {count} custom objects.'],
    ['a missing plural form', 'objects.count', { other: 'There are {count} custom objects.' }],
    ['a plural form the language does not have', 'objects.count', { one: '{count}', few: '{count}', other: '{count}' }],
  ])('refuses %s and names the message', (_, path, message) => {
    expect(() => parseMessages(withMessage(en, path, message))).toThrow(path);
  });

  describe('for a message with a count that is a single text in English', () => {
    const path = 'transits.more';
    const single = 'and {count} more in the <link>transit schedule</link>';
    const reference = flattenMessages(withMessage(en, path, single));
    const parsedWith = (message: unknown) => parseMessages(withMessage(en, path, message), reference).get(path);

    it('accepts a single text, and plural forms where a language needs them', () => {
      expect(parsedWith(single)).toBe(single);
      const forms = { one: single, other: single };
      expect(parsedWith(forms)).toEqual(forms);
    });

    it('wants the plural forms complete, and no others', () => {
      expect(() => parsedWith({ other: single })).toThrow(path);
      expect(() => parsedWith({ one: single, few: single, other: single })).toThrow(path);
    });
  });

  it('refuses a file that is not an object', () => {
    expect(() => parseMessages(['common'])).toThrow('language file');
  });
});

// Reading the language files. Every file is checked when it is loaded: it must have the same
// messages as the English one, each with the placeholders and marks listed in `placeholders.ts` and
// with the plural forms its language needs. A faulty file is an error that names the message.

import { isRecord, record, ShapeError, string } from '../lib/shape';
import en from './locales/en.json';
import { LOCALE_FILES } from './locales';
import type { Language } from './locales';
import type { PluralForms } from './messageKeys';
import { MESSAGE_MARKS, MESSAGE_PARAMETERS } from './placeholders';
import { marksIn, placeholdersIn } from './template';

export type Message = string | PluralForms;

/** The messages of a language by key, such as "topBar.station". */
export type Messages = ReadonlyMap<string, Message>;

const PLURAL_CATEGORIES: readonly Intl.LDMLPluralRule[] = ['zero', 'one', 'two', 'few', 'many', 'other'];
const LOCALE_KEY = 'language.locale';

function text(value: unknown, path: string): string {
  const parsed = string(value, path);
  if (parsed.trim() === '') throw new ShapeError(path, 'a text that is not empty', value);
  return parsed;
}

function isPlural(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => PLURAL_CATEGORIES.some((category) => category === key));
}

function pluralForms(value: Record<string, unknown>, path: string): PluralForms {
  const forms: Partial<Record<Intl.LDMLPluralRule, string>> = {};
  for (const category of PLURAL_CATEGORIES) {
    if (category in value) forms[category] = text(value[category], `${path}.${category}`);
  }
  return { ...forms, other: text(value.other, `${path}.other`) };
}

/** The messages of a parsed language file, by key. */
export function flattenMessages(content: unknown): Map<string, Message> {
  const messages = new Map<string, Message>();
  const visit = (value: unknown, path: string): void => {
    if (!isRecord(value)) messages.set(path, text(value, path));
    else if (isPlural(value)) messages.set(path, pluralForms(value, path));
    else for (const [key, child] of Object.entries(value)) visit(child, path === '' ? key : `${path}.${key}`);
  };
  visit(record(content, 'language file'), '');
  return messages;
}

/** The texts of a message: one, or one for each plural form. */
export const textsOf = (message: Message): string[] =>
  typeof message === 'string' ? [message] : Object.values(message);

const PARAMETER_LISTS = new Map<string, readonly string[]>(Object.entries(MESSAGE_PARAMETERS));
const MARK_LISTS = new Map<string, readonly string[]>(Object.entries(MESSAGE_MARKS));

function checkNames(found: readonly string[], listed: readonly string[] | undefined, path: string, what: string): void {
  const expected = [...(listed ?? [])].sort();
  if (found.join() !== expected.join()) {
    throw new ShapeError(path, `a text with the ${what} [${expected.join()}]`, found.join());
  }
}

function checkPluralForms(message: Message, reference: Message, categories: readonly string[], path: string): void {
  if (typeof reference === 'string') {
    if (typeof message !== 'string') throw new ShapeError(path, 'a single text', message);
    return;
  }
  const found = typeof message === 'string' ? [] : Object.keys(message).sort();
  if (found.join() !== [...categories].sort().join()) {
    throw new ShapeError(path, `an object with the plural forms ${categories.join()}`, found.join());
  }
}

/**
 * The messages of a language file.
 *
 * @throws ShapeError naming the message that is missing, superfluous or not as it should be.
 */
export function parseMessages(content: unknown): Messages {
  const reference = flattenMessages(en);
  const messages = flattenMessages(content);
  for (const key of messages.keys()) {
    if (!reference.has(key)) throw new ShapeError(key, 'absent', messages.get(key));
  }
  const locale = string(messages.get(LOCALE_KEY), LOCALE_KEY);
  const { pluralCategories } = new Intl.PluralRules(locale).resolvedOptions();
  for (const [key, inEnglish] of reference) {
    const message = messages.get(key);
    if (message === undefined) throw new ShapeError(key, 'a message', message);
    checkPluralForms(message, inEnglish, pluralCategories, key);
    for (const each of textsOf(message)) {
      checkNames(placeholdersIn(each), PARAMETER_LISTS.get(key), key, 'placeholders');
      checkNames(marksIn(each), MARK_LISTS.get(key), key, 'marks');
    }
  }
  return messages;
}

const MESSAGES = new Map<Language, Messages>(
  LOCALE_FILES.map(({ language, content }) => [language, parseMessages(content)]),
);

/** The messages of one of the app's languages. */
export function messagesOf(language: Language): Messages {
  const messages = MESSAGES.get(language);
  if (messages === undefined) throw new Error(`no messages for the language "${language}"`);
  return messages;
}

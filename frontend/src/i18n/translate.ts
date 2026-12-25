// Turning a key and its parameters into a text in one language.

import { createElement, Fragment } from 'react';
import type { ReactNode } from 'react';
import { MINUS } from '../lib/format';
import type { Language } from './locales';
import type { ArgumentsOf, MarkedKey, MarkOf, MessageKey, ParametersOf, ParameterValue, PlainKey } from './messageKeys';
import { messagesOf } from './messages';
import { fill, fragmentsOf } from './template';

export interface Translator {
  /** The locale whose conventions the language follows, such as "nl-BE". */
  readonly locale: string;
  /** The message `key` with its parameters filled in. */
  t: <K extends PlainKey>(key: K, ...parameters: ArgumentsOf<K>) => string;
  /**
   * A message with marked fragments, for use as the children of an element. `marks` says how to
   * show each marked fragment, given its text.
   */
  rich: <K extends MarkedKey>(
    key: K,
    parameters: ParametersOf<K>,
    marks: Readonly<Record<MarkOf<K>, (text: string) => ReactNode>>,
  ) => ReactNode;
}

export function createTranslator(language: Language): Translator {
  const messages = messagesOf(language);
  const textOf = (key: MessageKey): string => {
    const message = messages.get(key);
    if (typeof message !== 'string') throw new Error(`the message "${key}" is not a single text`);
    return message;
  };
  const locale = textOf('language.locale');
  const plurals = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);

  /** The text of a message, in the form that goes with the parameter `count` where it has several. */
  const formOf = (key: MessageKey, values: ReadonlyMap<string, ParameterValue>): string => {
    const message = messages.get(key);
    if (message === undefined) throw new Error(`there is no message "${key}"`);
    if (typeof message === 'string') return message;
    const count = values.get('count');
    if (typeof count !== 'number') throw new Error(`the message "${key}" needs a number as its count`);
    return message[plurals.select(count)] ?? message.other;
  };
  const filled = (text: string, key: MessageKey, values: ReadonlyMap<string, ParameterValue>): string =>
    fill(text, (name) => {
      const value = values.get(name);
      if (value === undefined) throw new Error(`the message "${key}" needs a value for "${name}"`);
      return typeof value === 'number' ? numbers.format(value).replace('-', MINUS) : value;
    });
  const valuesOf = (parameters: Readonly<Record<string, ParameterValue>> | undefined) =>
    new Map(Object.entries(parameters ?? {}));

  return {
    locale,
    t: (key, ...[parameters]) => {
      const values = valuesOf(parameters);
      return filled(formOf(key, values), key, values);
    },
    rich: (key, parameters, marks) => {
      const values = valuesOf(parameters);
      const renderers = new Map<string, (text: string) => ReactNode>(Object.entries(marks));
      // Cut up before the values go in, so that a value that looks like a mark stays text.
      return fragmentsOf(formOf(key, values)).map(({ mark, text }, index) => {
        const content = filled(text, key, values);
        const render = mark === null ? undefined : renderers.get(mark);
        return createElement(Fragment, { key: index }, render === undefined ? content : render(content));
      });
    },
  };
}

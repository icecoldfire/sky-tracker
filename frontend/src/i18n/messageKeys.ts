// The type of the keys and parameters of the messages, derived from the English language file.

import type en from './locales/en.json';
import type { MESSAGE_MARKS, MESSAGE_PARAMETERS } from './placeholders';

/** The forms of a message that depends on a number, by plural category of `Intl.PluralRules`. */
export type PluralForms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & { readonly other: string };

/** Paths such as "plan.steps.dayBack.name": a text, or an object with nothing but plural forms, ends one. */
type PathsOf<T, Prefix extends string> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : keyof T[K] extends Intl.LDMLPluralRule
      ? `${Prefix}${K}`
      : PathsOf<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = PathsOf<typeof en, ''>;

type Parameters = typeof MESSAGE_PARAMETERS;
type Marks = typeof MESSAGE_MARKS;

/** A message with marked fragments, which only `rich` can show. */
export type MarkedKey = keyof Marks;
export type PlainKey = Exclude<MessageKey, MarkedKey>;

/**
 * What a placeholder is filled with. A number is written the way the language writes numbers; a
 * text goes in as it is.
 */
export type ParameterValue = string | number;

type NameOf<K extends MessageKey> = K extends keyof Parameters ? Parameters[K][number] : never;

/** The values for the placeholders of a message; `count` chooses the plural form, so it is a number. */
export type ParametersOf<K extends MessageKey> = {
  readonly [Name in NameOf<K>]: Name extends 'count' ? number : ParameterValue;
};

/** The arguments that go with a key: none for a message without placeholders. */
export type ArgumentsOf<K extends MessageKey> = K extends keyof Parameters ? [parameters: ParametersOf<K>] : [];

export type MarkOf<K extends MarkedKey> = Marks[K][number];

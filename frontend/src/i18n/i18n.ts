// Everything the user interface needs to speak one language.

import type { Problem } from '../model/problem';
import type { SkyObject } from '../model/types';
import { localizeObject } from './catalogText';
import { createFormatter } from './formatter';
import type { Formatter } from './formatter';
import { LANGUAGES } from './locales';
import type { Language } from './locales';
import { problemText } from './problemText';
import { createTranslator } from './translate';
import type { Translator } from './translate';

export interface I18n extends Translator {
  readonly language: Language;
  readonly format: Formatter;
  /** The sentence that says what went wrong. */
  problem: (problem: Problem) => string;
  /** An object as it is called and described in this language. */
  object: (object: SkyObject) => SkyObject;
}

function createI18n(language: Language): I18n {
  const translator = createTranslator(language);
  return {
    ...translator,
    language,
    format: createFormatter(translator),
    problem: (problem) => problemText(problem, translator.t),
    object: (object) => localizeObject(object, language),
  };
}

const BY_LANGUAGE = new Map(LANGUAGES.map((language) => [language, createI18n(language)]));

export function i18nFor(language: Language): I18n {
  const i18n = BY_LANGUAGE.get(language);
  if (i18n === undefined) throw new Error(`the app does not speak "${language}"`);
  return i18n;
}

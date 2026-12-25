import { createContext, useContext } from 'react';
import type { I18n } from './i18n';
import type { SaveResult } from '../lib/settingStorage';
import type { LanguageChoice } from './languages';

export interface LanguageSetting {
  readonly i18n: I18n;
  /** What the user chose, which may be to follow the browser. */
  readonly choice: LanguageChoice;
  readonly choose: (choice: LanguageChoice) => void;
  /** Whether the browser kept the last choice. */
  readonly choiceSaved: SaveResult;
}

/** Filled in by `LanguageProvider`; there is no default, so a tree without one fails at once. */
export const LanguageContext = createContext<LanguageSetting | null>(null);

export function useLanguage(): LanguageSetting {
  const setting = useContext(LanguageContext);
  if (setting === null) throw new Error('No language was provided (wrap the tree in LanguageProvider).');
  return setting;
}

/** Texts and formats in the language in use. */
export const useI18n = (): I18n => useLanguage().i18n;

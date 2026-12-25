import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { LanguageContext } from './context';
import type { LanguageSetting } from './context';
import { i18nFor } from './i18n';
import { applyLanguage, detectLanguage, loadLanguageChoice, saveLanguageChoice } from './languages';
import type { LanguageChoice } from './languages';
import { SAVED } from '../lib/settingStorage';
import type { SaveResult } from '../lib/settingStorage';

/** Browsers send this event when the user changes the preferred languages. */
function subscribeToBrowserLanguages(listener: () => void): () => void {
  window.addEventListener('languagechange', listener);
  return () => {
    window.removeEventListener('languagechange', listener);
  };
}

const browserLanguage = () => detectLanguage(navigator.languages);

interface LanguageProviderProps {
  children: ReactNode;
}

/** Gives the page its language: the user's choice, kept for the next visit, or the browser's. */
export function LanguageProvider({ children }: LanguageProviderProps) {
  const [choice, setChoice] = useState<LanguageChoice>(loadLanguageChoice);
  const [choiceSaved, setChoiceSaved] = useState<SaveResult>(SAVED);
  const fromBrowser = useSyncExternalStore(subscribeToBrowserLanguages, browserLanguage);
  const i18n = i18nFor(choice === 'auto' ? fromBrowser : choice);

  useLayoutEffect(() => {
    applyLanguage(i18n.language);
    document.title = i18n.t('app.name');
  }, [i18n]);

  const setting = useMemo<LanguageSetting>(
    () => ({
      i18n,
      choice,
      choose: (next) => {
        setChoiceSaved(saveLanguageChoice(next));
        setChoice(next);
      },
      choiceSaved,
    }),
    [i18n, choice, choiceSaved],
  );
  return <LanguageContext value={setting}>{children}</LanguageContext>;
}

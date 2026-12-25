import { useId } from 'react';
import { useLanguage } from '../i18n/context';
import { i18nFor } from '../i18n/i18n';
import { LANGUAGE_CHOICES } from '../i18n/languages';
import type { LanguageChoice } from '../i18n/languages';

/** Follow the browser, or one of the app's languages. Each language is named in itself. */
export function LanguageSwitch() {
  const { i18n, choice: current, choose } = useLanguage();
  const { t } = i18n;
  const id = useId();

  const describe = (choice: LanguageChoice) => {
    if (choice === 'auto') return { text: t('topBar.languageAuto'), name: t('topBar.languageAutoName') };
    const own = i18nFor(choice);
    const code = own.t('language.code');
    return { text: code, name: own.t('topBar.languageOption', { name: own.t('language.name'), code }), lang: choice };
  };

  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">{t('topBar.language')}</legend>
      <div className="segmented__options">
        {LANGUAGE_CHOICES.map((choice) => {
          const { text, name, lang } = describe(choice);
          return (
            <label key={choice} className="segmented__option" lang={lang}>
              <input
                type="radio"
                name={`${id}-language`}
                aria-label={name}
                checked={current === choice}
                onChange={() => {
                  choose(choice);
                }}
              />
              <span>{text}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

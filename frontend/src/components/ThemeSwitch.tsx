import { useId, useState } from 'react';
import { useI18n } from '../i18n/context';
import { THEME_CHOICES, applyTheme, loadThemeChoice, saveThemeChoice } from '../lib/theme';
import type { SaveResult } from '../lib/settingStorage';
import type { ThemeChoice } from '../lib/theme';

interface ThemeSwitchProps {
  /** Hears whether the browser kept a choice for the next visit. */
  onSave: (result: SaveResult) => void;
}

/** System / Light / Dark. The choice is applied at once and kept for the next visit. */
export function ThemeSwitch({ onSave }: ThemeSwitchProps) {
  const { t } = useI18n();
  const id = useId();
  const [choice, setChoice] = useState<ThemeChoice>(loadThemeChoice);

  const choose = (next: ThemeChoice) => {
    setChoice(next);
    applyTheme(next);
    onSave(saveThemeChoice(next));
  };

  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">{t('topBar.theme')}</legend>
      <div className="segmented__options">
        {THEME_CHOICES.map((value) => (
          <label key={value} className="segmented__option">
            <input
              type="radio"
              name={`${id}-theme`}
              checked={choice === value}
              onChange={() => {
                choose(value);
              }}
            />
            <span>{t(`topBar.themes.${value}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

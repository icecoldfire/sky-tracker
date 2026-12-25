// The colour theme: follow the system, or light or dark whatever the system says. The colours
// themselves are in styles/tokens.css, which reads the choice from `data-theme` on the root
// element; without that attribute the page follows the system, also when it changes.

import { readSetting, writeSetting } from './settingStorage';
import type { SaveResult } from './settingStorage';

export const THEME_CHOICES = ['system', 'light', 'dark'] as const;

export type ThemeChoice = (typeof THEME_CHOICES)[number];

const DEFAULT_THEME: ThemeChoice = 'system';
export const THEME_STORAGE_KEY = 'sky-tracker.theme.v1';

/** The stored choice, or the default for anything that is not one of the three. */
export function parseThemeChoice(raw: string | null): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === raw) ?? DEFAULT_THEME;
}

export function loadThemeChoice(): ThemeChoice {
  return parseThemeChoice(readSetting(THEME_STORAGE_KEY));
}

export function saveThemeChoice(choice: ThemeChoice): SaveResult {
  return writeSetting(THEME_STORAGE_KEY, choice === DEFAULT_THEME ? null : choice);
}

/** Puts the choice on the root element of the page, where the stylesheet reads it. */
export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement): void {
  if (choice === 'system') delete root.dataset.theme;
  else root.dataset.theme = choice;
}

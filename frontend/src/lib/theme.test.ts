import { afterEach, describe, expect, it } from 'vitest';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  loadThemeChoice,
  parseThemeChoice,
  saveThemeChoice,
} from './theme';

afterEach(() => {
  applyTheme('system');
});

describe('parseThemeChoice', () => {
  it('reads the three choices', () => {
    expect(parseThemeChoice('system')).toBe('system');
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice('dark')).toBe('dark');
  });

  it.each([null, '', 'Dark', 'sepia', '{"theme":"dark"}'])('falls back to the system for %j', (raw) => {
    expect(parseThemeChoice(raw)).toBe('system');
  });
});

describe('the stored choice', () => {
  it('is the system until the user chooses', () => {
    expect(loadThemeChoice()).toBe('system');
  });

  it('is saved and loaded', () => {
    saveThemeChoice('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(loadThemeChoice()).toBe('dark');
    saveThemeChoice('light');
    expect(loadThemeChoice()).toBe('light');
  });

  it('is removed when the user goes back to the system', () => {
    saveThemeChoice('dark');
    saveThemeChoice('system');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(loadThemeChoice()).toBe('system');
  });

  it('ignores a stored value that is not a theme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    expect(loadThemeChoice()).toBe('system');
  });
});

describe('applyTheme', () => {
  it('sets data-theme for light and dark and removes it for the system', () => {
    const root = document.createElement('div');
    applyTheme('dark', root);
    expect(root.dataset.theme).toBe('dark');
    applyTheme('light', root);
    expect(root.dataset.theme).toBe('light');
    applyTheme('system', root);
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('applies to the root of the page by default', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

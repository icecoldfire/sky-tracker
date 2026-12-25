import { describe, expect, it, vi } from 'vitest';
import {
  applyLanguage,
  detectLanguage,
  LANGUAGE_STORAGE_KEY,
  loadLanguageChoice,
  parseLanguageChoice,
  saveLanguageChoice,
} from './languages';

describe('detectLanguage', () => {
  it.each([
    [['nl-BE', 'en'], 'nl'],
    [['nl'], 'nl'],
    [['NL-nl'], 'nl'],
    [['en-US', 'nl'], 'en'],
    [['fr-BE', 'nl-BE', 'en'], 'nl'],
    [['fr', 'de'], 'en'],
    [['nld', 'english'], 'en'],
    [[], 'en'],
  ])('%j gives %s', (preferred, language) => {
    expect(detectLanguage(preferred)).toBe(language);
  });
});

describe('the stored choice', () => {
  it.each([
    ['nl', 'nl'],
    ['en', 'en'],
    ['auto', 'auto'],
    ['NL', 'auto'],
    ['fr', 'auto'],
    ['', 'auto'],
    [null, 'auto'],
  ])('reads %j as %s', (raw, choice) => {
    expect(parseLanguageChoice(raw)).toBe(choice);
  });

  it('comes back as it was saved, and following the browser leaves nothing behind', () => {
    expect(loadLanguageChoice()).toBe('auto');
    saveLanguageChoice('nl');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('nl');
    expect(loadLanguageChoice()).toBe('nl');
    saveLanguageChoice('auto');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
    expect(loadLanguageChoice()).toBe('auto');
  });

  it('does without storage when the browser gives none', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadLanguageChoice()).toBe('auto');
    expect(() => {
      saveLanguageChoice('nl');
    }).not.toThrow();
  });
});

it('applyLanguage tells the document its language', () => {
  const root = document.createElement('html');
  applyLanguage('nl', root);
  expect(root.lang).toBe('nl');
});

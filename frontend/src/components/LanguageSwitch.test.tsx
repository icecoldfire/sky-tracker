import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LANGUAGE_STORAGE_KEY } from '../i18n/languages';
import { chooseLanguage, expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { LanguageSwitch } from './LanguageSwitch';

const AUTO = /^Auto/;
const option = (name: string | RegExp) => screen.getByRole('radio', { name });

/** Makes the browser prefer `languages`, and tells the page when it is running already. */
function preferLanguages(...languages: string[]): void {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  act(() => {
    window.dispatchEvent(new Event('languagechange'));
  });
}

describe('LanguageSwitch', () => {
  it('follows the browser until a language is chosen', () => {
    preferLanguages('fr-BE', 'nl-BE');
    renderUi(<LanguageSwitch />);
    expect(screen.getByRole('group', { name: 'Taal' })).toBeTruthy();
    expect(option(AUTO)).toHaveProperty('checked', true);
    expect(document.documentElement.lang).toBe('nl');
    expect(document.title).toBe('Sky Tracker');
    preferLanguages('en-GB');
    expect(screen.getByRole('group', { name: 'Language' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
  });

  it('changes the page at once and remembers the choice, whatever the browser prefers', async () => {
    const user = setupUser();
    const { unmount } = renderUi(<LanguageSwitch />);
    await user.click(option('Nederlands (NL)'));
    expect(screen.getByRole('group', { name: 'Taal' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('nl');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('nl');
    preferLanguages('en-GB');
    expect(document.documentElement.lang).toBe('nl');
    unmount();
    renderUi(<LanguageSwitch />);
    expect(option('Nederlands (NL)')).toHaveProperty('checked', true);
  });

  it('has a way back to the language of the browser', async () => {
    chooseLanguage('nl');
    const user = setupUser();
    renderUi(<LanguageSwitch />);
    await user.click(option('Auto: taal van de browser volgen'));
    expect(option('Auto: follow the browser')).toHaveProperty('checked', true);
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('names each language in itself, marked as such, in either language', async () => {
    const user = setupUser();
    const { container } = renderUi(<LanguageSwitch />);
    for (const group of ['Language', 'Taal']) {
      const options = within(screen.getByRole('group', { name: group })).getAllByRole('radio');
      expect(options.map((each) => each.getAttribute('aria-label')).slice(1)).toEqual([
        'English (EN)',
        'Nederlands (NL)',
      ]);
      expect(options.map((each) => each.closest('label')?.lang)).toEqual(['', 'en', 'nl']);
      await expectNoAxeViolations(container);
      await user.click(option('Nederlands (NL)'));
    }
  });
});

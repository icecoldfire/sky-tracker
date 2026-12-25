import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY, applyTheme } from '../lib/theme';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { ThemeSwitch } from './ThemeSwitch';

afterEach(() => {
  applyTheme('system');
});

const options = () => within(screen.getByRole('group', { name: 'Theme' }));

describe('ThemeSwitch', () => {
  it('offers System, Light and Dark, with System chosen until the user decides', () => {
    renderUi(<ThemeSwitch />);
    expect(options().getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual([
      'System',
      'Light',
      'Dark',
    ]);
    expect(options().getByRole('radio', { name: 'System' })).toHaveProperty('checked', true);
  });

  it('applies the choice to the page and keeps it', async () => {
    const user = setupUser();
    renderUi(<ThemeSwitch />);
    await user.click(options().getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await user.click(options().getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('goes back to following the system', async () => {
    const user = setupUser();
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderUi(<ThemeSwitch />);
    expect(options().getByRole('radio', { name: 'Dark' })).toHaveProperty('checked', true);
    await user.click(options().getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('is operable with the arrow keys and has no accessibility violations', async () => {
    const user = setupUser();
    const { container } = renderUi(<ThemeSwitch />);
    await user.tab();
    expect(document.activeElement).toBe(options().getByRole('radio', { name: 'System' }));
    await user.keyboard('{ArrowRight}');
    expect(document.documentElement.dataset.theme).toBe('light');
    await expectNoAxeViolations(container);
  });
});

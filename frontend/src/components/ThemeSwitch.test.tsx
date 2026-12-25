import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SaveResult } from '../lib/settingStorage';
import { THEME_STORAGE_KEY, applyTheme } from '../lib/theme';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { ThemeSwitch } from './ThemeSwitch';

afterEach(() => {
  applyTheme('system');
});

const options = () => within(screen.getByRole('group', { name: 'Theme' }));

describe('ThemeSwitch', () => {
  it('offers System, Light and Dark, with System chosen until the user decides', () => {
    renderUi(<ThemeSwitch onSave={vi.fn()} />);
    expect(
      options()
        .getAllByRole('radio')
        .map((radio) => radio.parentElement?.textContent),
    ).toEqual(['System', 'Light', 'Dark']);
    expect(options().getByRole('radio', { name: 'System' })).toHaveProperty('checked', true);
  });

  it('applies the choice to the page and keeps it', async () => {
    const user = setupUser();
    renderUi(<ThemeSwitch onSave={vi.fn()} />);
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
    renderUi(<ThemeSwitch onSave={vi.fn()} />);
    expect(options().getByRole('radio', { name: 'Dark' })).toHaveProperty('checked', true);
    await user.click(options().getByRole('radio', { name: 'System' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('tells whether the browser kept the choice, which is applied all the same', async () => {
    const user = setupUser();
    const onSave = vi.fn<(result: SaveResult) => void>();
    renderUi(<ThemeSwitch onSave={onSave} />);
    await user.click(options().getByRole('radio', { name: 'Light' }));
    expect(onSave).toHaveBeenLastCalledWith({ saved: true });

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('no room', 'QuotaExceededError');
    });
    await user.click(options().getByRole('radio', { name: 'Dark' }));
    expect(onSave).toHaveBeenLastCalledWith({ saved: false, detail: 'no room' });
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('is operable with the arrow keys and has no accessibility violations', async () => {
    const user = setupUser();
    const { container } = renderUi(<ThemeSwitch onSave={vi.fn()} />);
    await user.tab();
    expect(document.activeElement).toBe(options().getByRole('radio', { name: 'System' }));
    await user.keyboard('{ArrowRight}');
    expect(document.documentElement.dataset.theme).toBe('light');
    await expectNoAxeViolations(container);
  });
});

import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SAVED } from '../lib/settingStorage';
import { chooseLanguage, expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { SettingsNotice } from './SettingsNotice';
import type { SettingSaves } from './SettingsNotice';

const ALL_SAVED: SettingSaves = { site: SAVED, pointing: SAVED, theme: SAVED, language: SAVED };

describe('SettingsNotice', () => {
  const FULL = { saved: false, detail: 'no room' } as const;
  const render = (saves: SettingSaves) => renderUi(<SettingsNotice saves={saves} />);

  it('names the ones that were not saved, and gives what the browser said once', async () => {
    const { container } = render({ ...ALL_SAVED, site: FULL, theme: FULL });
    expect(screen.getByRole('status').textContent).toBe(
      'Not saved in this browser: Observing location, Theme' +
        'What you chose is used until the page is closed.' +
        'The browser says: no room',
    );
    await expectNoAxeViolations(container);
  });

  it('does so in Dutch, also when the browser gave no reason', () => {
    chooseLanguage('nl');
    render({ ...ALL_SAVED, pointing: { saved: false, detail: null }, language: { saved: false, detail: null } });
    expect(screen.getByRole('status').textContent).toBe(
      'Niet bewaard in deze browser: Richting van de schotels, TaalWat je hebt gekozen, geldt tot je de pagina sluit.',
    );
  });

  it('shows nothing while everything is saved', () => {
    expect(render(ALL_SAVED).container.textContent).toBe('');
  });

  it('can be closed, and comes back when another setting is not saved', async () => {
    const view = render({ ...ALL_SAVED, theme: FULL });
    await setupUser().click(screen.getByRole('button', { name: 'Close' }));
    expect(view.container.textContent).toBe('');
    view.rerender(<SettingsNotice saves={{ ...ALL_SAVED, theme: FULL, site: FULL }} />);
    expect(screen.getByRole('status').textContent).toContain('Observing location, Theme');
  });
});

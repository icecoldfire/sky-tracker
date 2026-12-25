import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nl from './i18n/locales/nl.json';
import { expectNoAxeViolations } from './test/appHarness';

// The entry point is run as the browser runs it, each time with modules of its own.
beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => {
  vi.doUnmock('./i18n/locales/nl.json');
  document.body.innerHTML = '';
});

const start = () => act(() => import('./main'));

describe('the start of the page', () => {
  it('shows the app', async () => {
    await start();
    expect(await screen.findByRole('heading', { level: 1, name: 'Sky Tracker' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Plan for' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reload the page' })).toBeNull();
  });

  it('says what is wrong, instead of staying blank, when a language file is faulty', async () => {
    const { close, ...common } = nl.common;
    expect(close).toBe('Sluiten');
    vi.doMock('./i18n/locales/nl.json', () => ({ default: { ...nl, common } }));
    // React reports what was thrown to the console as well.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await start();
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'The page cannot be shown because of an error in the app.common.close should be a message, got undefined.',
      );
    });
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();
    expect(logged).toHaveBeenCalled();
    await expectNoAxeViolations(document.body);
  });
});

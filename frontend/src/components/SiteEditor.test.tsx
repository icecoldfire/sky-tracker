import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SiteOverride } from '../lib/siteStorage';
import { chooseLanguage, expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { SiteEditor } from './SiteEditor';

const GARDEN: SiteOverride = { name: 'Back garden', lat: 50.85, lon: 4.35, elevationM: 60 };

function renderEditor(stored = true) {
  const onSave = vi.fn<(site: SiteOverride) => void>();
  const view = renderUi(
    <SiteEditor initial={GARDEN} overridden stored={stored} onSave={onSave} onReset={vi.fn()} onClose={vi.fn()} />,
  );
  return { onSave, user: setupUser(), ...view };
}

const field = (name: RegExp) => screen.getByRole('textbox', { name });
/** What is said to be wrong with a field, or null. */
function errorOf(name: RegExp): string | null {
  const input = field(name);
  const id = input.getAttribute('aria-describedby');
  expect(input.getAttribute('aria-invalid')).toBe(String(id !== null));
  return id === null ? null : (document.getElementById(id)?.textContent ?? '');
}

describe('SiteEditor', () => {
  it('takes the focus in its first field and finds nothing wrong before the user saves', async () => {
    const { user, container } = renderEditor();
    expect(document.activeElement).toBe(field(/^Location name/));
    await user.clear(field(/^Location name/));
    expect(errorOf(/^Location name/)).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('says at each field what is wrong with it and goes to the first', async () => {
    const { user, onSave, container } = renderEditor();
    for (const [name, text] of [
      [/^Latitude/, 'north'],
      [/^Longitude/, '181'],
      [/^Height/, 'high'],
    ] as const) {
      await user.clear(field(name));
      await user.type(field(name), text);
    }
    await user.keyboard('{Enter}');

    expect(onSave).not.toHaveBeenCalled();
    expect(errorOf(/^Location name/)).toBeNull();
    expect(errorOf(/^Latitude/)).toBe('Latitude must be a number of degrees.');
    expect(errorOf(/^Longitude/)).toBe('Longitude must be between \u2212180 and 180.');
    expect(errorOf(/^Height/)).toBe('Height above sea level must be a number of metres.');
    expect(document.activeElement).toBe(field(/^Latitude/));
    await expectNoAxeViolations(container);
  });

  it('announces an error, also at the field that has the focus and also at every new attempt', async () => {
    const { user } = renderEditor();
    await user.clear(field(/^Latitude/));
    await user.type(field(/^Latitude/), '95');
    await user.keyboard('{Enter}');
    const first = screen.getByRole('alert');
    expect(first.textContent).toBe('Latitude must be between \u221290 and 90.');
    expect(document.activeElement).toBe(field(/^Latitude/));
    await user.keyboard('{Enter}');
    // Another element with the same words: an unchanged one is not read out again.
    expect(screen.getByRole('alert').textContent).toBe(first.textContent);
    expect(first.isConnected).toBe(false);
  });

  it('follows the correction of a field, and saves once all are right', async () => {
    const { user, onSave } = renderEditor();
    await user.clear(field(/^Latitude/));
    await user.keyboard('{Enter}');
    expect(errorOf(/^Latitude/)).toBe('Latitude must be a number of degrees.');
    await user.type(field(/^Latitude/), '95');
    expect(errorOf(/^Latitude/)).toBe('Latitude must be between \u221290 and 90.');
    await user.clear(field(/^Latitude/));
    await user.type(field(/^Latitude/), '51');
    expect(errorOf(/^Latitude/)).toBeNull();
    await user.keyboard('{Enter}');
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...GARDEN, lat: 51, elevationM: 0 });
  });

  it('says whether the browser keeps the location, in Dutch too', () => {
    const { unmount } = renderEditor(false);
    expect(
      screen.getByText('The browser did not save this location: it is used until the page is closed.'),
    ).toBeTruthy();
    unmount();
    chooseLanguage('nl');
    renderEditor(false);
    expect(
      screen.getByText('De browser heeft deze locatie niet bewaard: ze geldt tot je de pagina sluit.'),
    ).toBeTruthy();
  });
});

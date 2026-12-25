import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FILTERS } from '../lib/filter';
import type { Filters } from '../lib/filter';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { ShowControls } from './ShowControls';
import type { ObjectsPanel } from './ShowControls';

const COUNTS = { shown: 12, total: 49 };

/** `counts` null: the sky is not known yet. */
function renderShow(
  filters: Filters = DEFAULT_FILTERS,
  openPanel: ObjectsPanel | null = null,
  counts: { shown: number; total: number } | null = COUNTS,
) {
  const onMinAltChange = vi.fn<(value: number) => void>();
  const onFiltersChange = vi.fn<(next: Filters) => void>();
  const onPanelToggle = vi.fn<(panel: ObjectsPanel) => void>();
  const view = renderUi(
    <ShowControls
      minAlt={25}
      onMinAltChange={onMinAltChange}
      filters={filters}
      onFiltersChange={onFiltersChange}
      kinds={['pulsar', 'quasar']}
      dataMinAlt={20}
      counts={counts ?? undefined}
      openPanel={openPanel}
      onPanelToggle={onPanelToggle}
    />,
  );
  return { onMinAltChange, onFiltersChange, onPanelToggle, user: setupUser(), ...view };
}
const group = () => within(screen.getByRole('group', { name: 'Show' }));

describe('ShowControls', () => {
  it('shows the altitude limit beside its slider and reports a new one', () => {
    const { onMinAltChange } = renderShow();
    const slider = group().getByRole('slider', { name: 'Minimum altitude' });
    expect(slider).toHaveProperty('value', '25');
    expect(group().getByRole('status').textContent).toBe('25°');
    fireEvent.change(slider, { target: { value: '40' } });
    expect(onMinAltChange).toHaveBeenCalledExactlyOnceWith(40);
  });

  it('names the reach filter after the limit of the data on screen, not of the slider', () => {
    renderShow();
    expect(group().getByRole('checkbox', { name: 'Only objects that reach 20°' })).toBeTruthy();
  });

  it('filters by search text, flux and kind', async () => {
    const { user, onFiltersChange } = renderShow();
    await user.type(group().getByRole('searchbox', { name: 'Search name or alias' }), 'c');
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...DEFAULT_FILTERS, query: 'c' });
    await user.type(group().getByRole('textbox', { name: 'Min flux at 1.4 GHz (Jy)' }), '5');
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...DEFAULT_FILTERS, minFluxJy: 5 });
    await user.click(group().getByRole('checkbox', { name: 'Quasar' }));
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...DEFAULT_FILTERS, kinds: ['quasar'] });
    expect(group().getByText('Kind (all)')).toBeTruthy();
  });

  it('says how many objects pass the filters and clears them at once', async () => {
    const { user, onFiltersChange } = renderShow({ ...DEFAULT_FILTERS, kinds: ['quasar'] });
    expect(group().getByText('12 of 49 objects')).toBeTruthy();
    expect(group().getByText('Kind (1 selected)')).toBeTruthy();
    await user.click(group().getByRole('button', { name: 'Clear filters' }));
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith(DEFAULT_FILTERS);
  });

  it('has nothing to clear and no count before the sky is known', () => {
    renderShow(DEFAULT_FILTERS, null, null);
    expect(group().queryByRole('button', { name: 'Clear filters' })).toBeNull();
    expect(group().queryByText(/objects$/)).toBeNull();
    expect(screen.getByRole('search').querySelector('[aria-live]')?.textContent).toBe('');
  });

  it('opens the two object panels and shows which one is open', async () => {
    const { user, onPanelToggle } = renderShow(DEFAULT_FILTERS, 'transfer');
    const add = group().getByRole('button', { name: 'Add object' });
    const transfer = group().getByRole('button', { name: 'Import or export' });
    expect(add.getAttribute('aria-expanded')).toBe('false');
    expect(transfer.getAttribute('aria-expanded')).toBe('true');
    await user.click(add);
    await user.click(transfer);
    expect(onPanelToggle.mock.calls).toEqual([['add'], ['transfer']]);
  });

  it('has no accessibility violations', async () => {
    const { container } = renderShow();
    await expectNoAxeViolations(container);
  });
});

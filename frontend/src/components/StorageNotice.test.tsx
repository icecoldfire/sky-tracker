import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StorageStatus } from '../catalog/customObjectStore';
import type { SaveTextFile } from '../lib/download';
import { SkyDataError } from '../skyData/skyData';
import { expectNoAxeViolations, renderWithSkyData, setupUser } from '../test/appHarness';
import { fakeSkyData } from '../test/fakeSkyData';
import { StorageNotice } from './StorageNotice';

const UNREADABLE: StorageStatus = { kind: 'unreadable', problem: { code: 'stored_not_json' }, raw: '[{"id": oops' };

function setup(status: StorageStatus, discard: () => Promise<void> = () => Promise.resolve()) {
  let current = status;
  const discardUnreadableObjects = vi.fn(async () => {
    await discard();
    current = { kind: 'ok' };
  });
  const skyData = fakeSkyData({ storageStatus: () => Promise.resolve(current), discardUnreadableObjects });
  const onChanged = vi.fn();
  const saveFile = vi.fn<SaveTextFile>();
  const view = renderWithSkyData(<StorageNotice revision={0} onChanged={onChanged} saveFile={saveFile} />, skyData);
  const rerender = (revision: number) => {
    view.rerender(<StorageNotice revision={revision} onChanged={onChanged} saveFile={saveFile} />);
  };
  return { ...view, rerender, onChanged, saveFile, discardUnreadableObjects, user: setupUser() };
}

describe('StorageNotice', () => {
  it('shows nothing while storage works', async () => {
    const { container } = setup({ kind: 'ok' });
    await waitFor(() => {
      expect(container.textContent).toBe('');
    });
  });

  it('says that objects only last for this visit when the browser offers no storage', async () => {
    const { container } = setup({ kind: 'unavailable', detail: 'The operation is insecure.' });
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toContain('Custom objects cannot be saved in this browser');
    expect(notice.textContent).toContain('The browser says: The operation is insecure.');
    expect(notice.textContent).toContain('kept until the page is closed');
    expect(screen.queryByRole('button')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('reports unreadable stored objects without touching them', async () => {
    const { container, discardUnreadableObjects } = setup(UNREADABLE);
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('The custom objects stored in this browser cannot be read');
    expect(notice.textContent).toContain('The stored text is not valid JSON.');
    expect(notice.textContent).toContain('It has been left as it is.');
    expect(discardUnreadableObjects).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('offers the unreadable data as a download', async () => {
    const { user, saveFile } = setup(UNREADABLE);
    await user.click(await screen.findByRole('button', { name: 'Download the stored data' }));
    expect(saveFile).toHaveBeenCalledWith('sky-tracker-unreadable-objects.txt', '[{"id": oops', 'text/plain');
  });

  it('discards only after a confirmation, then checks the storage again', async () => {
    const { user, onChanged, discardUnreadableObjects, rerender, container } = setup(UNREADABLE);
    await user.click(await screen.findByRole('button', { name: 'Discard the stored data' }));
    const confirm = within(screen.getByRole('group', { name: 'Confirm discarding the stored data' }));
    expect(discardUnreadableObjects).not.toHaveBeenCalled();

    await user.click(confirm.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group')).toBeNull();
    expect(discardUnreadableObjects).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Discard the stored data' }));
    await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
    await waitFor(() => {
      expect(onChanged).toHaveBeenCalledTimes(1);
    });
    expect(discardUnreadableObjects).toHaveBeenCalledTimes(1);

    rerender(1);
    await waitFor(() => {
      expect(container.textContent).toBe('');
    });
  });

  it('says so when discarding fails and leaves the notice up', async () => {
    const { user, onChanged } = setup(UNREADABLE, () =>
      Promise.reject(new SkyDataError('storage', { code: 'storage_refused', detail: null })),
    );
    await user.click(await screen.findByRole('button', { name: 'Discard the stored data' }));
    await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
    expect(
      await screen.findByText('The stored data was not discarded. The browser refused to change its storage.'),
    ).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Yes, discard' }).getAttribute('aria-disabled')).toBe('false');
  });

  it('reports a storage check that failed', async () => {
    renderWithSkyData(
      <StorageNotice revision={0} onChanged={vi.fn()} />,
      fakeSkyData({
        storageStatus: () =>
          Promise.reject(new SkyDataError('failed', { code: 'unexpected', detail: 'worker crashed' })),
      }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not check the browser\u2019s storage for custom objects. Something unexpected went wrong (worker crashed).',
    );
  });
});

import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SkyObject } from '../model/types';
import { newCustomObject } from '../catalog/customObject';
import type { ImportReport } from '../catalog/objectTransfer';
import type { SaveTextFile } from '../lib/download';
import { SkyDataError } from '../skyData/skyData';
import type { SkyData } from '../skyData/skyData';
import { expectNoAxeViolations, renderWithSkyData, setupUser } from '../test/appHarness';
import { fakeSkyData } from '../test/fakeSkyData';
import { makeObject } from '../test/fixtures';
import { CustomObjectsPanel } from './CustomObjectsPanel';

const alpha = newCustomObject({ name: 'Alpha', ra_deg: 10, dec_deg: 20 });
const beta = newCustomObject({ name: 'Beta', ra_deg: 30, dec_deg: -40 });

const jsonFile = (text: string, name = 'objects.json'): File => new File([text], name, { type: 'application/json' });

function setup(objects: SkyObject[], operations: Partial<SkyData> = {}) {
  const onChanged = vi.fn();
  const onClose = vi.fn();
  const saveFile = vi.fn<SaveTextFile>();
  const skyData = fakeSkyData({ objects: () => Promise.resolve(objects), ...operations });
  const view = renderWithSkyData(
    <CustomObjectsPanel revision={0} onChanged={onChanged} onClose={onClose} saveFile={saveFile} />,
    skyData,
  );
  return {
    ...view,
    onChanged,
    onClose,
    saveFile,
    user: setupUser(),
    count: () => screen.getByTestId('custom-count').textContent,
    exportButton: () => screen.getByRole('button', { name: 'Export to file' }),
    fileInput: () => screen.getByLabelText('Import from file'),
  };
}

describe('CustomObjectsPanel', () => {
  it('says that custom objects are kept in this browser only', async () => {
    const t = setup([makeObject(), alpha]);
    expect(screen.getByText(/The objects you add yourself are kept in this browser only\./)).toBeTruthy();
    expect(screen.getByText(/never replaces an existing object/)).toBeTruthy();
    await waitFor(() => {
      expect(t.count()).toBe('There is 1 custom object.');
    });
    await expectNoAxeViolations(t.container);
  });

  it('counts the custom objects and has nothing to export without any', async () => {
    const t = setup([makeObject()]);
    expect(t.count()).toBe('Counting…');
    expect(t.exportButton()).toHaveProperty('disabled', true);
    await waitFor(() => {
      expect(t.count()).toBe('There are no custom objects yet.');
    });
    expect(t.exportButton()).toHaveProperty('disabled', true);
  });

  it('exports to a file', async () => {
    const t = setup([makeObject(), alpha, beta], {
      exportObjects: () => Promise.resolve({ text: '{"the":"file"}', count: 2 }),
    });
    await waitFor(() => {
      expect(t.count()).toBe('There are 2 custom objects.');
    });
    await t.user.click(t.exportButton());
    expect(await screen.findByText('Exported 2 objects to sky-tracker-custom-objects.json.')).toBeTruthy();
    expect(t.saveFile).toHaveBeenCalledWith('sky-tracker-custom-objects.json', '{"the":"file"}', 'application/json');
  });

  it('reports a failed export', async () => {
    const t = setup([alpha], {
      exportObjects: () => Promise.reject(new SkyDataError('storage', { code: 'stored_unreadable' })),
    });
    await waitFor(() => {
      expect(t.exportButton()).toHaveProperty('disabled', false);
    });
    await t.user.click(t.exportButton());
    expect(
      await screen.findByText('The export failed. The custom objects stored in this browser cannot be read.'),
    ).toBeTruthy();
    expect(t.saveFile).not.toHaveBeenCalled();
  });

  it('imports a file and reports what was added and what was skipped, and why', async () => {
    const report: ImportReport = {
      added: [alpha, beta],
      skipped: [
        { position: 2, name: '3C 295', reason: { code: 'entry_exists' } },
        { position: 4, name: null, reason: { code: 'entry_no_name' } },
      ],
    };
    const importObjects = vi.fn<SkyData['importObjects']>(() => Promise.resolve(report));
    const t = setup([], { importObjects });
    await t.user.upload(t.fileInput(), jsonFile('the file text'));

    expect(await screen.findByText('Added 2 objects: Alpha, Beta.')).toBeTruthy();
    expect(screen.getByText('Skipped 2 entries; nothing existing was changed:')).toBeTruthy();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Entry 2 (3C 295): An object with this name exists already.',
      'Entry 4: The name is missing.',
    ]);
    expect(importObjects.mock.calls[0]?.[0]).toBe('the file text');
    expect(t.onChanged).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations(t.container);
  });

  it('says so when a file adds nothing, and does not report a change', async () => {
    const t = setup([], {
      importObjects: () =>
        Promise.resolve({ added: [], skipped: [{ position: 1, name: 'Alpha', reason: { code: 'entry_exists' } }] }),
    });
    await t.user.upload(t.fileInput(), jsonFile('[]'));
    expect(await screen.findByText('Nothing was added.')).toBeTruthy();
    expect(screen.getByText('Skipped 1 entry; nothing existing was changed:')).toBeTruthy();
    expect(t.onChanged).not.toHaveBeenCalled();
  });

  it('reports a file that is not an export', async () => {
    const t = setup([], {
      importObjects: () => Promise.reject(new SkyDataError('import_file', { code: 'file_not_json' })),
    });
    await t.user.upload(t.fileInput(), jsonFile('nope'));
    expect(await screen.findByText('Nothing was imported. The file is not valid JSON.')).toBeTruthy();
    expect(t.onChanged).not.toHaveBeenCalled();
  });

  it('refuses an oversized file without reading it', async () => {
    const importObjects = vi.fn<SkyData['importObjects']>();
    const t = setup([], { importObjects });
    await t.user.upload(t.fileInput(), jsonFile('x'.repeat(1_000_001)));
    expect(
      await screen.findByText(
        'Nothing was imported. The file is larger than 1 MB, so it is not an export of custom objects.',
      ),
    ).toBeTruthy();
    expect(importObjects).not.toHaveBeenCalled();
  });

  it('lets the same file be chosen again', async () => {
    const importObjects = vi.fn<SkyData['importObjects']>(() => Promise.resolve({ added: [], skipped: [] }));
    const t = setup([], { importObjects });
    const file = jsonFile('[]');
    await t.user.upload(t.fileInput(), file);
    await screen.findByText('Nothing was added.');
    expect(t.fileInput()).toHaveProperty('value', '');
    await t.user.upload(t.fileInput(), file);
    await waitFor(() => {
      expect(importObjects).toHaveBeenCalledTimes(2);
    });
  });

  it('closes', async () => {
    const t = setup([]);
    await t.user.click(screen.getByRole('button', { name: 'Close' }));
    expect(t.onClose).toHaveBeenCalledTimes(1);
  });
});

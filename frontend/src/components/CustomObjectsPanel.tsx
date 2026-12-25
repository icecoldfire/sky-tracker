import { useCallback, useId } from 'react';
import type { ChangeEvent } from 'react';
import { EXPORT_FILE_NAME, EXPORT_MIME_TYPE, IMPORT_MAX_BYTES } from '../catalog/objectTransfer';
import type { ImportReport } from '../catalog/objectTransfer';
import { useAction } from '../hooks/useAction';
import { useQuery } from '../hooks/useQuery';
import { useSlow } from '../hooks/useSlow';
import { useI18n } from '../i18n/context';
import { saveTextFile } from '../lib/download';
import type { SaveTextFile } from '../lib/download';
import { useSkyData } from '../skyData/context';
import { SkyDataError } from '../skyData/skyData';
import './CustomObjectsPanel.css';

const BYTES_PER_MEGABYTE = 1_000_000;

function ImportResult({ report }: { report: ImportReport }) {
  const { t, problem } = useI18n();
  const { added, skipped } = report;
  return (
    <div className={`notice ${added.length > 0 ? 'notice--ok' : 'notice--info'}`}>
      <p>
        {added.length === 0
          ? t('objects.nothingAdded')
          : t('objects.added', { count: added.length, names: added.map((object) => object.name).join(', ') })}
      </p>
      {skipped.length > 0 && (
        <>
          <p>{t('objects.skipped', { count: skipped.length })}</p>
          <ul className="objects-transfer__skipped">
            {skipped.map(({ position, name, reason }) => (
              <li key={position}>
                {name === null
                  ? t('objects.skippedEntry', { position, reason: problem(reason) })
                  : t('objects.skippedNamedEntry', { position, name, reason: problem(reason) })}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

interface CustomObjectsPanelProps {
  /** Changes whenever the custom objects may have changed; the count is read again then. */
  revision: number;
  /** Called after an import added objects. */
  onChanged: () => void;
  onClose: () => void;
  saveFile?: SaveTextFile;
}

/** Export of the custom objects to a file, and import from such a file. */
export function CustomObjectsPanel({ revision, onChanged, onClose, saveFile = saveTextFile }: CustomObjectsPanelProps) {
  const { t, problem } = useI18n();
  const id = useId();
  const skyData = useSkyData();
  const objects = useQuery(`objects|${revision}`, null, (signal) => skyData.objects(signal));
  const customCount = objects.answer?.data.filter((o) => o.source === 'custom').length;

  const exporting = useAction(useCallback((_: null, signal: AbortSignal) => skyData.exportObjects(signal), [skyData]));
  const importing = useAction(
    useCallback(
      async (file: File, signal: AbortSignal) => {
        if (file.size > IMPORT_MAX_BYTES) {
          throw new SkyDataError('import_file', {
            code: 'file_too_large',
            maxMegabytes: IMPORT_MAX_BYTES / BYTES_PER_MEGABYTE,
          });
        }
        return skyData.importObjects(await file.text(), signal);
      },
      [skyData],
    ),
  );

  const pendingExport = exporting.state.status === 'pending';
  const pendingImport = importing.state.status === 'pending';
  const slowImport = useSlow(pendingImport);

  const chooseFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.item(0);
    // Forget the choice, so that picking the same file again (after fixing it) is a change too.
    e.target.value = '';
    if (!file || pendingImport) return;
    exporting.reset();
    importing.run(file, (report) => {
      if (report.added.length > 0) onChanged();
    });
  };

  return (
    <section className="objects-transfer" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t('objects.transferTitle')}</h3>
      <p>{t('objects.transferNote')}</p>
      <p className="objects-transfer__count" data-testid="custom-count">
        {customCount === undefined
          ? objects.failure === undefined
            ? t('objects.counting')
            : problem(objects.failure.error.problem)
          : customCount === 0
            ? t('objects.none')
            : t('objects.count', { count: customCount })}
      </p>

      <div className="objects-transfer__actions">
        <button
          type="button"
          className="btn"
          disabled={customCount === undefined || customCount === 0}
          aria-disabled={pendingExport}
          onClick={() => {
            if (pendingExport) return;
            importing.reset();
            exporting.run(null, ({ text }) => {
              saveFile(EXPORT_FILE_NAME, text, EXPORT_MIME_TYPE);
            });
          }}
        >
          {t('objects.export')}
        </button>
        <div className="field">
          <label htmlFor={`${id}-file`}>{t('objects.import')}</label>
          <input
            id={`${id}-file`}
            type="file"
            accept=".json,application/json"
            aria-disabled={pendingImport}
            onChange={chooseFile}
          />
        </div>
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>

      <div className="objects-transfer__result" aria-live="polite">
        {exporting.state.status === 'success' && (
          <p className="notice notice--ok">
            {t('objects.exported', { count: exporting.state.data.count, file: EXPORT_FILE_NAME })}
          </p>
        )}
        {exporting.state.status === 'error' && (
          <p className="notice notice--error">
            {t('objects.exportFailed')} {problem(exporting.state.error.problem)}
          </p>
        )}
        {slowImport && <p className="notice notice--info">{t('objects.importing')}</p>}
        {importing.state.status === 'success' && <ImportResult report={importing.state.data} />}
        {importing.state.status === 'error' && (
          <p className="notice notice--error">
            {t('objects.importFailed')} {problem(importing.state.error.problem)}
          </p>
        )}
      </div>
    </section>
  );
}

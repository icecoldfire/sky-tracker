import { useCallback, useState } from 'react';
import { useAction } from '../hooks/useAction';
import { useQuery } from '../hooks/useQuery';
import { useI18n } from '../i18n/context';
import { saveTextFile } from '../lib/download';
import type { SaveTextFile } from '../lib/download';
import { useSkyData } from '../skyData/context';
import './StorageNotice.css';

const RESCUE_FILE_NAME = 'sky-tracker-unreadable-objects.txt';
const RESCUE_MIME_TYPE = 'text/plain';

interface StorageNoticeProps {
  /** Changes whenever the custom objects may have changed; the storage is checked again then. */
  revision: number;
  /** Called after unreadable stored objects were discarded. */
  onChanged: () => void;
  saveFile?: SaveTextFile;
}

/**
 * Says so when the browser cannot keep the custom objects, or holds some it cannot read. Renders
 * nothing while storage works. Unreadable data is never removed without the user asking for it.
 */
export function StorageNotice({ revision, onChanged, saveFile = saveTextFile }: StorageNoticeProps) {
  const { t, problem } = useI18n();
  const skyData = useSkyData();
  const [confirming, setConfirming] = useState(false);
  const status = useQuery(`storage|${revision}`, null, (signal) => skyData.storageStatus(signal));
  const discard = useAction(
    useCallback((_: null, signal: AbortSignal) => skyData.discardUnreadableObjects(signal), [skyData]),
  );
  const discarding = discard.state.status === 'pending';

  if (status.failure) {
    return (
      <div className="notice notice--error" role="alert">
        <strong>{t('storage.checkFailed')}</strong> {problem(status.failure.error.problem)}
      </div>
    );
  }
  const state = status.answer?.data;
  if (state === undefined || state.kind === 'ok') return null;

  if (state.kind === 'unavailable') {
    return (
      <div className="notice notice--info storage-notice" role="status">
        <strong>{t('storage.unavailable')}</strong>
        <span>{t('storage.unavailableNote')}</span>
        {state.detail !== null && <span>{t('storage.browserSays', { detail: state.detail })}</span>}
      </div>
    );
  }

  return (
    <div className="notice notice--error storage-notice" role="alert">
      <strong>{t('storage.unreadable')}</strong>
      <span>{problem(state.problem)}</span>
      <span>{t('storage.unreadableNote')}</span>
      {discard.state.status === 'error' && (
        <span>
          {t('storage.discardFailed')} {problem(discard.state.error.problem)}
        </span>
      )}
      <div className="storage-notice__actions">
        <button
          type="button"
          className="btn"
          onClick={() => {
            saveFile(RESCUE_FILE_NAME, state.raw, RESCUE_MIME_TYPE);
          }}
        >
          {t('storage.download')}
        </button>
        {confirming ? (
          <div className="storage-notice__confirm" role="group" aria-label={t('storage.discardConfirm')}>
            <span>{t('storage.discardQuestion')}</span>
            <button
              type="button"
              className="btn btn--danger"
              aria-disabled={discarding}
              onClick={() => {
                if (discarding) return;
                discard.run(null, () => {
                  setConfirming(false);
                  onChanged();
                });
              }}
            >
              {t(discarding ? 'storage.discarding' : 'storage.discardYes')}
            </button>
            <button
              type="button"
              className="btn"
              aria-disabled={discarding}
              onClick={() => {
                if (!discarding) setConfirming(false);
              }}
            >
              {t('common.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--danger-quiet"
            onClick={() => {
              setConfirming(true);
            }}
          >
            {t('storage.discard')}
          </button>
        )}
      </div>
    </div>
  );
}

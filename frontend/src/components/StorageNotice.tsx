import { useCallback, useState } from 'react';
import { useAction } from '../hooks/useAction';
import { useQuery } from '../hooks/useQuery';
import { useI18n } from '../i18n/context';
import { saveTextFile } from '../lib/download';
import type { SaveTextFile } from '../lib/download';
import type { SaveResult } from '../lib/settingStorage';
import { useSkyData } from '../skyData/context';
import './StorageNotice.css';

const RESCUE_FILE_NAME = 'sky-tracker-unreadable-objects.txt';
const RESCUE_MIME_TYPE = 'text/plain';

/** What each setting of the user is called. */
const SETTING_NAMES = {
  site: 'site.title',
  pointing: 'pointing.title',
  theme: 'topBar.theme',
  language: 'topBar.language',
} as const;

type SettingName = keyof typeof SETTING_NAMES;
const SETTINGS: readonly SettingName[] = ['site', 'pointing', 'theme', 'language'];

/** For each setting, whether the browser kept it when it was last changed. */
export type SettingSaves = Readonly<Record<SettingName, SaveResult>>;

/** Says which settings the browser did not keep; nothing while it keeps them all. */
function SettingsNotice({ saves }: { saves: SettingSaves }) {
  const { t } = useI18n();
  const failures = SETTINGS.flatMap((name) => {
    const result = saves[name];
    return result.saved ? [] : [{ name: t(SETTING_NAMES[name]), detail: result.detail }];
  });
  if (failures.length === 0) return null;
  const details = new Set(failures.flatMap(({ detail }) => (detail === null ? [] : [detail])));
  return (
    <div className="notice notice--info storage-notice" role="status">
      <strong>{t('storage.settingsNotSaved', { settings: failures.map(({ name }) => name).join(', ') })}</strong>
      <span>{t('storage.settingsNotSavedNote')}</span>
      {[...details].map((detail) => (
        <span key={detail}>{t('storage.browserSays', { detail })}</span>
      ))}
    </div>
  );
}

interface ObjectsNoticeProps {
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
function ObjectsNotice({ revision, onChanged, saveFile = saveTextFile }: ObjectsNoticeProps) {
  const { t, problem } = useI18n();
  const skyData = useSkyData();
  const [confirming, setConfirming] = useState(false);
  const status = useQuery(`storage|${revision}`, 'storage', (signal) => skyData.storageStatus(signal));
  const discard = useAction(
    useCallback((_: null, signal: AbortSignal) => skyData.discardUnreadableObjects(signal), [skyData]),
  );
  const discarding = discard.state.status === 'pending';

  if (status.error) {
    return (
      <div className="notice notice--error" role="alert">
        <strong>{t('storage.checkFailed')}</strong> {problem(status.error.problem)}
      </div>
    );
  }
  const state = status.data;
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
              disabled={discarding}
              onClick={() => {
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
              disabled={discarding}
              onClick={() => {
                setConfirming(false);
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

interface StorageNoticeProps extends ObjectsNoticeProps {
  saves: SettingSaves;
}

/** What the browser's storage does not do for the page: keep the settings, or the custom objects. */
export function StorageNotice({ saves, ...objects }: StorageNoticeProps) {
  return (
    <>
      <SettingsNotice saves={saves} />
      <ObjectsNotice {...objects} />
    </>
  );
}

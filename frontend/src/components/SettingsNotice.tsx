import { useState } from 'react';
import { useI18n } from '../i18n/context';
import type { SaveResult } from '../lib/settingStorage';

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

/**
 * Says which settings the browser did not keep; nothing while it keeps them all. Once closed it
 * stays away until another setting is not kept either.
 */
export function SettingsNotice({ saves }: { saves: SettingSaves }) {
  const { t } = useI18n();
  const [closedFor, setClosedFor] = useState<readonly SettingName[]>([]);
  const failures = SETTINGS.flatMap((name) => {
    const result = saves[name];
    return result.saved ? [] : [{ name, detail: result.detail }];
  });
  if (failures.every(({ name }) => closedFor.includes(name))) return null;
  const details = new Set(failures.flatMap(({ detail }) => (detail === null ? [] : [detail])));
  return (
    <div className="notice notice--info notice--with-action">
      <div className="notice__text" role="status">
        <strong>
          {t('storage.settingsNotSaved', { settings: failures.map(({ name }) => t(SETTING_NAMES[name])).join(', ') })}
        </strong>
        <span>{t('storage.settingsNotSavedNote')}</span>
        {[...details].map((detail) => (
          <span key={detail}>{t('storage.browserSays', { detail })}</span>
        ))}
      </div>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setClosedFor(failures.map(({ name }) => name));
        }}
      >
        {t('common.close')}
      </button>
    </div>
  );
}

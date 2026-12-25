import { useId, useRef, useState } from 'react';
import { INSTRUMENT } from '../catalog/site';
import type { Clock } from '../hooks/useNow';
import { useI18n } from '../i18n/context';
import type { TimeZoneMode } from '../lib/format';
import type { SaveResult } from '../lib/settingStorage';
import type { SiteOverride } from '../lib/siteStorage';
import { LanguageSwitch } from './LanguageSwitch';
import { SiteEditor } from './SiteEditor';
import { StationClock } from './StationClock';
import { ThemeSwitch } from './ThemeSwitch';
import './TopBar.css';

const FREQUENCY_DIGITS = 1;

interface TopBarProps {
  clock: Clock;
  /** The location in use: the user's own, else the station. */
  site: SiteOverride;
  siteOverridden: boolean;
  /** Whether the browser kept the location when it was last saved. */
  siteStored: boolean;
  onSiteSave: (site: SiteOverride) => void;
  onSiteReset: () => void;
  tz: TimeZoneMode;
  /** Name of the browser's zone, e.g. "CET". */
  localZoneName: string;
  onTzChange: (tz: TimeZoneMode) => void;
  onThemeSave: (result: SaveResult) => void;
}

/** The bar across the top: what this is, where the station is, what time it is there. */
export function TopBar({
  clock,
  site,
  siteOverridden,
  siteStored,
  onSiteSave,
  onSiteReset,
  tz,
  localZoneName,
  onTzChange,
  onThemeSave,
}: TopBarProps) {
  const { t, format } = useI18n();
  const id = useId();
  const [editingSite, setEditingSite] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);
  /** Closes the editor from within: the focus goes back to the button that opened it. */
  const closeEditor = () => {
    setEditingSite(false);
    changeRef.current?.focus();
  };

  return (
    <header className="topbar no-print">
      <div className="topbar__row">
        <h1 className="topbar__wordmark">{t('app.name')}</h1>

        <div className="topbar__station" role="group" aria-label={t('topBar.station')}>
          <div className="topbar__site">
            {/* Cut off when it is too long for its line; the whole name is in the text all the same. */}
            <span className="topbar__site-name" title={site.name}>
              {site.name}
            </span>
            <button
              ref={changeRef}
              type="button"
              className="topbar__change"
              aria-expanded={editingSite}
              aria-controls={`${id}-site`}
              onClick={() => {
                setEditingSite((open) => !open);
              }}
            >
              {t('topBar.change')}
            </button>
          </div>
          <p className="topbar__place">
            <span className="num">{format.latLon(site.lat, site.lon)}</span>
            {/* The instrument stands at the station; elsewhere only the place applies. */}
            {!siteOverridden && (
              <>
                <span className="topbar__separator">{' \u00b7 '}</span>
                <span>
                  {t('topBar.instrument', {
                    frequency: format.fixed(INSTRUMENT.frequencyMhz, FREQUENCY_DIGITS),
                    wavelengths: INSTRUMENT.baselineWavelengths,
                  })}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="topbar__tools">
          <StationClock clock={clock} lonDeg={site.lon} tz={tz} />
          <fieldset className="segmented segmented--mono">
            <legend className="visually-hidden">{t('topBar.showTimesIn')}</legend>
            <div className="segmented__options">
              <label className="segmented__option">
                <input
                  type="radio"
                  name={`${id}-tz`}
                  aria-label={t('topBar.localTime', { zone: localZoneName })}
                  checked={tz === 'local'}
                  onChange={() => {
                    onTzChange('local');
                  }}
                />
                <span>{localZoneName}</span>
              </label>
              <label className="segmented__option">
                <input
                  type="radio"
                  name={`${id}-tz`}
                  checked={tz === 'utc'}
                  onChange={() => {
                    onTzChange('utc');
                  }}
                />
                <span>{t('topBar.utc')}</span>
              </label>
            </div>
          </fieldset>
          <LanguageSwitch />
          <ThemeSwitch onSave={onThemeSave} />
        </div>
      </div>

      <div id={`${id}-site`} className="topbar__site-editor" hidden={!editingSite}>
        {editingSite && (
          <SiteEditor
            initial={site}
            overridden={siteOverridden}
            stored={siteStored}
            onSave={(next) => {
              onSiteSave(next);
              closeEditor();
            }}
            onReset={() => {
              onSiteReset();
              closeEditor();
            }}
            onClose={closeEditor}
          />
        )}
      </div>
    </header>
  );
}

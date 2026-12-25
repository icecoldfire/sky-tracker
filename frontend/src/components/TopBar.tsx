import { useId, useState } from 'react';
import { INSTRUMENT } from '../catalog/site';
import type { Clock } from '../hooks/useNow';
import { useI18n } from '../i18n/context';
import type { TimeZoneMode } from '../lib/format';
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
  onSiteSave: (site: SiteOverride) => void;
  onSiteReset: () => void;
  tz: TimeZoneMode;
  /** Name of the browser's zone, e.g. "CET". */
  localZoneName: string;
  onTzChange: (tz: TimeZoneMode) => void;
}

/** The bar across the top: what this is, where the station is, what time it is there. */
export function TopBar({ clock, site, siteOverridden, onSiteSave, onSiteReset, tz, localZoneName, onTzChange }: TopBarProps) {
  const { t, rich, format } = useI18n();
  const id = useId();
  const [editingSite, setEditingSite] = useState(false);
  const closeEditor = () => {
    setEditingSite(false);
  };

  return (
    <header className="topbar no-print">
      <div className="topbar__row">
        <h1 className="topbar__wordmark">{t('app.name')}</h1>

        <div className="topbar__station" role="group" aria-label={t('topBar.station')}>
          <p>
            <span className="topbar__site-name">{site.name}</span>
            {' \u00b7 '}
            <span className="num">{format.latLon(site.lat, site.lon)}</span>
            {/* The instrument stands at the station; elsewhere only the place applies. */}
            {!siteOverridden && (
              <>
                {' \u00b7 '}
                {t('topBar.instrument', {
                  frequency: format.fixed(INSTRUMENT.frequencyMhz, FREQUENCY_DIGITS),
                  wavelengths: INSTRUMENT.baselineWavelengths,
                })}
              </>
            )}
          </p>
          <button
            type="button"
            className="topbar__change"
            aria-expanded={editingSite}
            aria-controls={`${id}-site`}
            onClick={() => {
              setEditingSite((open) => !open);
            }}
          >
            {rich('topBar.change', {}, { hidden: (text) => <span className="visually-hidden">{text}</span> })}
          </button>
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
          <ThemeSwitch />
        </div>
      </div>

      <div id={`${id}-site`} className="topbar__site-editor" hidden={!editingSite}>
        {editingSite && (
          <SiteEditor
            initial={site}
            overridden={siteOverridden}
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

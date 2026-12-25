import { useId, useState } from 'react';
import type { SubmitEvent } from 'react';
import { useI18n } from '../i18n/context';
import { parseDecimal } from '../lib/decimal';
import { DEFAULT_SITE_ELEVATION_M, validateSite } from '../lib/siteStorage';
import type { SiteOverride } from '../lib/siteStorage';
import type { Problem } from '../model/problem';
import './SiteEditor.css';

const COORD_INPUT_DIGITS = 4;
const ELEVATION_INPUT_DIGITS = 0;

interface NumberFieldProps {
  label: string;
  value: string;
  onChange: (text: string) => void;
}

function NumberField({ label, value, onChange }: NumberFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="num"
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

interface SiteEditorProps {
  /** Values to start from: the site currently in use. */
  initial: SiteOverride;
  /** Whether a saved override is active (enables "Reset to the station"). */
  overridden: boolean;
  onSave: (site: SiteOverride) => void;
  onReset: () => void;
  onClose: () => void;
}

export function SiteEditor({ initial, overridden, onSave, onReset, onClose }: SiteEditorProps) {
  const { t, format, problem: textOf } = useI18n();
  const id = useId();
  const [name, setName] = useState(initial.name);
  const initialLat = format.fixed(initial.lat, COORD_INPUT_DIGITS);
  const initialLon = format.fixed(initial.lon, COORD_INPUT_DIGITS);
  const [lat, setLat] = useState(initialLat);
  const [lon, setLon] = useState(initialLon);
  /** The height as typed; null until the user types one. */
  const [typedElevation, setTypedElevation] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  // The height belongs to the place: at other coordinates the one of the old place means nothing.
  const latValue = parseDecimal(lat) ?? Number.NaN;
  const lonValue = parseDecimal(lon) ?? Number.NaN;
  const samePlace = latValue === parseDecimal(initialLat) && lonValue === parseDecimal(initialLon);
  const elevation =
    typedElevation ?? format.fixed(samePlace ? initial.elevationM : DEFAULT_SITE_ELEVATION_M, ELEVATION_INPUT_DIGITS);

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const site: SiteOverride = {
      name: name.trim(),
      // The fields show rounded values: a place that was not changed keeps its exact ones.
      lat: samePlace ? initial.lat : latValue,
      lon: samePlace ? initial.lon : lonValue,
      elevationM:
        typedElevation === null && samePlace ? initial.elevationM : (parseDecimal(elevation) ?? Number.NaN),
    };
    const found = validateSite(site);
    setProblem(found);
    if (found === null) onSave(site);
  };

  return (
    <form className="site-editor" aria-label={t('site.title')} noValidate onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('site.name')}</label>
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
      </div>
      <div className="site-editor__coords">
        <NumberField label={t('site.latitude')} value={lat} onChange={setLat} />
        <NumberField label={t('site.longitude')} value={lon} onChange={setLon} />
        <NumberField label={t('site.elevation')} value={elevation} onChange={setTypedElevation} />
      </div>
      {problem !== null && (
        <p className="field__help field__help--error" role="alert">
          {textOf(problem)}
        </p>
      )}
      <p className="field__help">{t('site.stored')}</p>
      <div className="site-editor__actions">
        <button type="submit" className="btn btn--primary">
          {t('site.save')}
        </button>
        <button type="button" className="btn" disabled={!overridden} onClick={onReset}>
          {t('site.reset')}
        </button>
        <button type="button" className="btn btn--quiet" onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

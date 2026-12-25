import { useEffect, useId, useRef, useState } from 'react';
import type { RefObject, SubmitEvent } from 'react';
import { useI18n } from '../i18n/context';
import { parseDecimal } from '../lib/decimal';
import { DEFAULT_SITE_ELEVATION_M, siteProblems } from '../lib/siteStorage';
import type { SiteField, SiteOverride } from '../lib/siteStorage';
import type { Problem } from '../model/problem';
import './SiteEditor.css';

const COORD_INPUT_DIGITS = 4;
const ELEVATION_INPUT_DIGITS = 0;
/** The fields in the order they are on the form. */
const FIELDS: readonly SiteField[] = ['name', 'lat', 'lon', 'elevationM'];

interface FieldProps {
  label: string;
  value: string;
  /** The field holds a number. */
  numeric?: boolean;
  /** What is wrong with the value, once the user has tried to save it. */
  error: string | null;
  /** How often the user has tried to save: each time the error is read out again. */
  attempts: number;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
}

function Field({ label, value, numeric = false, error, attempts, inputRef, onChange }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={inputRef}
        className={numeric ? 'num' : undefined}
        type="text"
        inputMode={numeric ? 'decimal' : 'text'}
        value={value}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : `${id}-error`}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
      {error !== null && (
        <p key={attempts} id={`${id}-error`} className="field__help field__help--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface SiteEditorProps {
  /** Values to start from: the site currently in use. */
  initial: SiteOverride;
  /** Whether a location of the user is in use (enables "Reset to the station"). */
  overridden: boolean;
  /** Whether the browser kept the location when it was last saved. */
  stored: boolean;
  onSave: (site: SiteOverride) => void;
  onReset: () => void;
  onClose: () => void;
}

/** The form for a location of the user's own. It takes the focus when it opens. */
export function SiteEditor({ initial, overridden, stored, onSave, onReset, onClose }: SiteEditorProps) {
  const { t, format, problem: textOf } = useI18n();
  const nameRef = useRef<HTMLInputElement>(null);
  const latRef = useRef<HTMLInputElement>(null);
  const lonRef = useRef<HTMLInputElement>(null);
  const elevationRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial.name);
  const initialLat = format.fixed(initial.lat, COORD_INPUT_DIGITS);
  const initialLon = format.fixed(initial.lon, COORD_INPUT_DIGITS);
  const [lat, setLat] = useState(initialLat);
  const [lon, setLon] = useState(initialLon);
  /** The height as typed; null until the user types one. */
  const [typedElevation, setTypedElevation] = useState<string | null>(null);
  /** How often the user has tried to save: after the first time the fields say what is wrong with them. */
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // The height belongs to the place: at other coordinates the one of the old place means nothing.
  const latValue = parseDecimal(lat);
  const lonValue = parseDecimal(lon);
  const samePlace = latValue === parseDecimal(initialLat) && lonValue === parseDecimal(initialLon);
  const elevation =
    typedElevation ?? format.fixed(samePlace ? initial.elevationM : DEFAULT_SITE_ELEVATION_M, ELEVATION_INPUT_DIGITS);
  const elevationValue = typedElevation === null && samePlace ? initial.elevationM : parseDecimal(elevation);

  const site: SiteOverride = {
    name: name.trim(),
    // The fields show rounded values: a place that was not changed keeps its exact ones.
    lat: samePlace ? initial.lat : (latValue ?? Number.NaN),
    lon: samePlace ? initial.lon : (lonValue ?? Number.NaN),
    elevationM: elevationValue ?? Number.NaN,
  };
  const problems = siteProblems(site);
  const sentence = (problem: Problem | undefined): string | null => (problem === undefined ? null : textOf(problem));
  const errors: Readonly<Record<SiteField, string | null>> = {
    name: sentence(problems.name),
    lat: latValue === null ? t('site.notNumber.latitude') : sentence(problems.lat),
    lon: lonValue === null ? t('site.notNumber.longitude') : sentence(problems.lon),
    elevationM: elevationValue === null ? t('site.notNumber.elevation') : sentence(problems.elevationM),
  };
  const shownError = (field: SiteField): string | null => (attempts > 0 ? errors[field] : null);

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAttempts((n) => n + 1);
    const firstWrong = FIELDS.find((field) => errors[field] !== null);
    if (firstWrong === undefined) {
      onSave(site);
      return;
    }
    const inputs = { name: nameRef, lat: latRef, lon: lonRef, elevationM: elevationRef };
    inputs[firstWrong].current?.focus();
  };

  return (
    <form className="site-editor" aria-label={t('site.title')} noValidate onSubmit={submit}>
      <Field
        label={t('site.name')}
        value={name}
        error={shownError('name')}
        attempts={attempts}
        inputRef={nameRef}
        onChange={setName}
      />
      <div className="site-editor__coords">
        <Field
          label={t('site.latitude')}
          value={lat}
          numeric
          error={shownError('lat')}
          attempts={attempts}
          inputRef={latRef}
          onChange={setLat}
        />
        <Field
          label={t('site.longitude')}
          value={lon}
          numeric
          error={shownError('lon')}
          attempts={attempts}
          inputRef={lonRef}
          onChange={setLon}
        />
        <Field
          label={t('site.elevation')}
          value={elevation}
          numeric
          error={shownError('elevationM')}
          attempts={attempts}
          inputRef={elevationRef}
          onChange={setTypedElevation}
        />
      </div>
      <p className="field__help">{t(stored ? 'site.stored' : 'site.notStored')}</p>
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

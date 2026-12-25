import { useCallback, useId, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { NewObject, LookupResult, SkyObject } from '../model/types';
import { DEFAULT_KIND, DESCRIPTION_MAX_CHARS } from '../catalog/customObject';
import { FIXED_KINDS } from '../catalog/objectShape';
import type { FixedKind } from '../catalog/objectShape';
import { useAction } from '../hooks/useAction';
import { useI18n } from '../i18n/context';
import type { I18n } from '../i18n/i18n';
import { formatDec } from '../lib/format';
import { parseFlux, validateDescription, validateName } from '../lib/objectForm';
import { parseDec, parseRa } from '../lib/sexagesimal';
import type { ParseResult } from '../lib/sexagesimal';
import { kindFromSimbadType } from '../lib/simbad';
import { useSkyData } from '../skyData/context';
import type { SkyDataError } from '../skyData/skyData';
import './AddObjectForm.css';

const COORD_DIGITS = 5;

/** What went wrong with a lookup, and what to do about it. */
function lookupFailureText(error: SkyDataError, name: string, { t, problem }: I18n): string {
  switch (error.kind) {
    case 'lookup_not_found':
      return t('lookup.notFound', { name });
    case 'lookup_failed':
      return `${problem(error.problem)} ${t('lookup.byHand')}`;
    default:
      return `${t('lookup.failed')} ${problem(error.problem)}`;
  }
}

interface CoordinateFieldProps {
  label: string;
  hint: string;
  value: string;
  result: ParseResult;
  /** Show the validation error (only after the user tried to save or left the field). */
  showError: boolean;
  preview: string;
  onChange: (value: string) => void;
  onBlur: () => void;
}

function CoordinateField({ label, hint, value, result, showError, preview, onChange, onBlur }: CoordinateFieldProps) {
  const { problem } = useI18n();
  const id = useId();
  const invalid = showError && !result.ok;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        aria-invalid={invalid}
        aria-describedby={`${id}-help`}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        onBlur={onBlur}
      />
      <p id={`${id}-help`} className={`field__help${invalid ? ' field__help--error' : ''}`}>
        {invalid ? problem(result.error) : result.ok ? `= ${preview}` : hint}
      </p>
    </div>
  );
}

interface AddObjectFormProps {
  onCreated: (object: SkyObject) => void;
  onCancel: () => void;
}

export function AddObjectForm({ onCreated, onCancel }: AddObjectFormProps) {
  const i18n = useI18n();
  const { t, rich, format, problem } = i18n;
  const id = useId();
  const [name, setName] = useState('');
  const [ra, setRa] = useState('');
  const [dec, setDec] = useState('');
  const [kind, setKind] = useState<FixedKind>(DEFAULT_KIND);
  const [flux, setFlux] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState({ ra: false, dec: false });
  const [submitted, setSubmitted] = useState(false);
  /** The name the last lookup was started for (used in its messages). */
  const [lookedUp, setLookedUp] = useState('');

  const skyData = useSkyData();
  const lookup = useAction(
    useCallback((query: string, signal: AbortSignal) => skyData.resolve(query, signal), [skyData]),
  );
  const save = useAction(
    useCallback((newObject: NewObject, signal: AbortSignal) => skyData.createObject(newObject, signal), [skyData]),
  );

  const raResult = parseRa(ra);
  const decResult = parseDec(dec);
  const fluxResult = parseFlux(flux);
  const trimmedName = name.trim();
  const nameMissing = trimmedName === '';
  const nameError = validateName(name);
  const descriptionError = validateDescription(description);
  const saving = save.state.status === 'pending';
  const looking = lookup.state.status === 'pending';

  const foundText = ({ resolved_name: found, object_type: type }: LookupResult) => {
    const marks = { name: (text: string) => <strong>{text}</strong> };
    return type === null
      ? rich('lookup.foundNoType', { name: found }, marks)
      : rich('lookup.found', { name: found, type }, marks);
  };

  const startLookup = () => {
    if (nameMissing) return;
    setLookedUp(trimmedName);
    lookup.run(trimmedName, (resolved) => {
      setName(resolved.resolved_name);
      setRa(format.fixed(resolved.ra_deg, COORD_DIGITS));
      setDec(format.fixed(resolved.dec_deg, COORD_DIGITS));
      const suggested = kindFromSimbadType(resolved.object_type);
      if (suggested !== null) setKind(suggested);
    });
  };

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    if (nameError !== null || descriptionError !== null) return;
    if (!raResult.ok || !decResult.ok || fluxResult?.ok === false) return;
    const newObject: NewObject = { name: trimmedName, ra_deg: raResult.value, dec_deg: decResult.value, kind };
    if (description.trim() !== '') newObject.description = description.trim();
    if (fluxResult) newObject.flux_jy_1400 = fluxResult.value;
    save.run(newObject, onCreated);
  };

  return (
    <form className="add-object" aria-labelledby={`${id}-title`} noValidate onSubmit={submit}>
      <h3 id={`${id}-title`}>{t('objects.addTitle')}</h3>
      <p className="add-object__note">{t('objects.addNote')}</p>

      <div className="add-object__lookup">
        <div className="field field--grow">
          <label htmlFor={`${id}-name`}>{t('objects.name')}</label>
          <input
            id={`${id}-name`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={name}
            aria-invalid={submitted && nameError !== null}
            aria-describedby={`${id}-name-help`}
            placeholder={t('objects.nameExample')}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
          <p
            id={`${id}-name-help`}
            className={`field__help${submitted && nameError !== null ? ' field__help--error' : ''}`}
          >
            {submitted && nameError !== null
              ? problem(nameError)
              : t('objects.nameHelp')}
          </p>
        </div>
        <button type="button" className="btn" disabled={nameMissing || looking} onClick={startLookup}>
          {t(looking ? 'lookup.busy' : 'lookup.start')}
        </button>
      </div>

      <div className="add-object__lookup-result" aria-live="polite">
        {lookup.state.status === 'success' && (
          <p className="notice notice--ok">
            {foundText(lookup.state.data)}
          </p>
        )}
        {lookup.state.status === 'error' && (
          <p className="notice notice--error">{lookupFailureText(lookup.state.error, lookedUp, i18n)}</p>
        )}
      </div>

      <div className="add-object__grid">
        <CoordinateField
          label={t('objects.ra')}
          hint={t('objects.raHelp')}
          value={ra}
          result={raResult}
          showError={submitted || (touched.ra && ra.trim() !== '')}
          preview={raResult.ok ? format.ra(raResult.value) : ''}
          onChange={setRa}
          onBlur={() => {
            setTouched((t) => ({ ...t, ra: true }));
          }}
        />
        <CoordinateField
          label={t('objects.dec')}
          hint={t('objects.decHelp')}
          value={dec}
          result={decResult}
          showError={submitted || (touched.dec && dec.trim() !== '')}
          preview={decResult.ok ? formatDec(decResult.value) : ''}
          onChange={setDec}
          onBlur={() => {
            setTouched((t) => ({ ...t, dec: true }));
          }}
        />
        <div className="field">
          <label htmlFor={`${id}-kind`}>{t('objects.kind')}</label>
          <select
            id={`${id}-kind`}
            value={kind}
            onChange={(e) => {
              const next = FIXED_KINDS.find((k) => k === e.target.value);
              if (next !== undefined) setKind(next);
            }}
          >
            {FIXED_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-flux`}>{t('objects.flux')}</label>
          <input
            id={`${id}-flux`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={flux}
            aria-invalid={submitted && fluxResult?.ok === false}
            aria-describedby={`${id}-flux-help`}
            onChange={(e) => {
              setFlux(e.target.value);
            }}
          />
          <p
            id={`${id}-flux-help`}
            className={`field__help${submitted && fluxResult?.ok === false ? ' field__help--error' : ''}`}
          >
            {submitted && fluxResult?.ok === false ? problem(fluxResult.error) : t('objects.fluxHelp')}
          </p>
        </div>
      </div>

      <div className="field">
        <label htmlFor={`${id}-description`}>{t('objects.description')}</label>
        <input
          id={`${id}-description`}
          type="text"
          value={description}
          aria-invalid={descriptionError !== null}
          aria-describedby={`${id}-description-help`}
          onChange={(e) => {
            setDescription(e.target.value);
          }}
        />
        <p
          id={`${id}-description-help`}
          className={`field__help${descriptionError !== null ? ' field__help--error' : ''}`}
        >
          {descriptionError === null
            ? t('objects.descriptionHelp', { max: DESCRIPTION_MAX_CHARS })
            : problem(descriptionError)}
        </p>
      </div>

      {save.state.status === 'error' && (
        <p className="notice notice--error" role="alert">
          {t('objects.saveFailed')} {problem(save.state.error.problem)}
        </p>
      )}

      <div className="add-object__actions">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {t(saving ? 'objects.saving' : 'objects.save')}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

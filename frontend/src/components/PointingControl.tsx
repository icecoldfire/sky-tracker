import { useId, useState } from 'react';
import { useI18n } from '../i18n/context';
import { pointedDeclination } from '../astro/pointing';
import { OBSERVING_WAVELENGTH_M } from '../catalog/site';
import { beamWidthForDish, HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER } from '../lib/beam';
import type { MeridianSide } from '../astro/pointing';
import {
  BEAM_WIDTH_MAX_DEG,
  BEAM_WIDTH_MIN_DEG,
  ELEVATION_MAX_DEG,
  ELEVATION_MIN_DEG,
  parseBeamWidth,
  parseElevation,
  POINTING_DIGITS,
  roundToPointingStep,
} from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import type { ParseResult } from '../lib/sexagesimal';
import './PointingControl.css';

const ELEVATION_SLIDER_STEP = 0.5;
/** Dish diameter, in metres, used for the worked example in the beam-width hint. */
const EXAMPLE_DISH_M = 3;
const CM_PER_M = 100;
const WAVELENGTH_CM_DIGITS = 1;
const WAVELENGTH_M_DIGITS = 3;
const SIDES: readonly MeridianSide[] = ['south', 'north'];

interface DegreeFieldProps {
  id: string;
  label: string;
  /** The value in use; shown whenever the user is not in the middle of typing for it. */
  value: number;
  parse: (text: string) => ParseResult;
  /** The pointing is off: the value shows what would be applied, and cannot be typed. */
  disabled: boolean;
  onValue: (value: number) => void;
}

/** Text as the user typed it, with the value that was in use once it was typed. */
interface Draft {
  text: string;
  value: number;
}

/**
 * A number of degrees typed as text. Valid input is applied at once, rounded to the step the
 * pointing is set in, and the field shows the rounded value when it is left; invalid input stays as
 * typed and explained, and the last valid value stays in use. The text belongs to that value: when
 * the value is changed elsewhere (the slider, "Point dishes at this source"), or the pointing is switched off, the text goes.
 */
function DegreeField({ id, label, value, parse, disabled, onValue }: DegreeFieldProps) {
  const { format, problem } = useI18n();
  const [draft, setDraft] = useState<Draft | null>(null);
  if (draft !== null && (disabled || draft.value !== value)) setDraft(null);
  const result = draft === null ? null : parse(draft.text);
  const error = result !== null && !result.ok ? result.error : null;

  return (
    <div className="field pointing__field">
      <label htmlFor={id}>{label}</label>
      <div className="pointing__input">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={draft?.text ?? format.fixed(value, POINTING_DIGITS)}
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : `${id}-error`}
          onChange={(e) => {
            const text = e.target.value;
            const parsed = parse(text);
            const next = parsed.ok ? roundToPointingStep(parsed.value) : value;
            setDraft({ text, value: next });
            if (parsed.ok) onValue(next);
          }}
          onBlur={() => {
            // Valid text is replaced by the tidy value; invalid text stays for the user to fix.
            if (error === null) setDraft(null);
          }}
        />
        <span className="unit" aria-hidden="true">
          °
        </span>
      </div>
      {error !== null && (
        <p id={`${id}-error`} className="field__help field__help--error">
          {problem(error)}
        </p>
      )}
    </div>
  );
}

interface PointingControlProps {
  settings: PointingSettings;
  onChange: (next: PointingSettings) => void;
  /** Latitude of the site, for the declination read-out. */
  latDeg: number;
}

/** Where the fixed dishes point on the meridian, and how wide their beam is. */
export function PointingControl({ settings, onChange, latDeg }: PointingControlProps) {
  const { t, rich, format } = useI18n();
  const id = useId();

  return (
    <div className="pointing">
      <label className="check">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => {
            onChange({ ...settings, enabled: e.target.checked });
          }}
        />
        <span>{t('pointing.apply')}</span>
      </label>

      {/* There while the pointing is off as well: it shows what "apply" will apply, and what stands
          below does not move when it is switched on. */}
      <fieldset className="pointing__fields" disabled={!settings.enabled}>
        <legend className="visually-hidden">{t('pointing.fields')}</legend>
        <div className="pointing__row">
          <DegreeField
            id={`${id}-elevation`}
            label={t('pointing.elevation')}
            value={settings.elevationDeg}
            parse={parseElevation}
            disabled={!settings.enabled}
            onValue={(elevationDeg) => {
              onChange({ ...settings, elevationDeg });
            }}
          />
          <fieldset className="segmented pointing__side">
            <legend className="field__label">{t('pointing.towards')}</legend>
            <div className="segmented__options">
              {SIDES.map((side) => (
                <label key={side} className="segmented__option">
                  <input
                    type="radio"
                    name={`${id}-side`}
                    checked={settings.direction === side}
                    onChange={() => {
                      onChange({ ...settings, direction: side });
                    }}
                  />
                  <span>{t(`pointing.${side}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <DegreeField
            id={`${id}-beam`}
            label={t('pointing.beamWidth')}
            value={settings.beamWidthDeg}
            parse={parseBeamWidth}
            disabled={!settings.enabled}
            onValue={(beamWidthDeg) => {
              onChange({ ...settings, beamWidthDeg });
            }}
          />
        </div>
        <input
          className="pointing__slider"
          type="range"
          aria-label={t('pointing.elevationSlider')}
          min={ELEVATION_MIN_DEG}
          max={ELEVATION_MAX_DEG}
          step={ELEVATION_SLIDER_STEP}
          value={settings.elevationDeg}
          onChange={(e) => {
            onChange({ ...settings, elevationDeg: Number(e.target.value) });
          }}
        />
        <p className="pointing__readout num">
          {rich(
            'pointing.declination',
            { declination: format.deg(pointedDeclination(settings, latDeg), POINTING_DIGITS, true) },
            { value: (text) => <strong data-testid="pointing-declination">{text}</strong> },
          )}
        </p>
      </fieldset>
      {/* The two share one place, as high as the taller. */}
      <div className="pointing__notes field__help">
        <p className={settings.enabled ? 'pointing__note--away' : undefined}>{t('pointing.off')}</p>
        <p className={settings.enabled ? undefined : 'pointing__note--away'}>
          {t('pointing.help', {
            minElevation: ELEVATION_MIN_DEG,
            maxElevation: ELEVATION_MAX_DEG,
            step: 10 ** -POINTING_DIGITS,
            minWidth: BEAM_WIDTH_MIN_DEG,
            maxWidth: BEAM_WIDTH_MAX_DEG,
            wavelengthCm: format.fixed(OBSERVING_WAVELENGTH_M * CM_PER_M, WAVELENGTH_CM_DIGITS),
            factor: HPBW_DEG_PER_WAVELENGTH_OVER_DIAMETER,
            wavelength: format.fixed(OBSERVING_WAVELENGTH_M, WAVELENGTH_M_DIGITS),
            diameter: EXAMPLE_DISH_M,
            exampleWidth: format.deg(beamWidthForDish(EXAMPLE_DISH_M), POINTING_DIGITS),
          })}
        </p>
      </div>
    </div>
  );
}

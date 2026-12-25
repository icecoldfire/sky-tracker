import { useId, useState } from 'react';
import { useI18n } from '../i18n/context';
import { beamWidthForDish, H_LINE_WAVELENGTH_M, pointedDeclination } from '../lib/beam';
import type { MeridianSide } from '../lib/beam';
import {
  BEAM_WIDTH_MAX_DEG,
  BEAM_WIDTH_MIN_DEG,
  ELEVATION_MAX_DEG,
  ELEVATION_MIN_DEG,
  parseBeamWidth,
  parseElevation,
  POINTING_DIGITS,
} from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import type { ParseResult } from '../lib/sexagesimal';
import './PointingControl.css';

const ELEVATION_SLIDER_STEP = 0.5;
/** Dish diameter, in metres, used for the worked example in the beam-width hint. */
const EXAMPLE_DISH_M = 3;
const SIDES: readonly MeridianSide[] = ['south', 'north'];

interface DegreeFieldProps {
  id: string;
  label: string;
  /** The value in use; shown whenever the user is not in the middle of typing. */
  value: number;
  parse: (text: string) => ParseResult;
  onValue: (value: number) => void;
}

/**
 * A number of degrees typed as text. Valid input is applied at once; invalid input is left as
 * typed and explained, and the last valid value stays in use.
 */
function DegreeField({ id, label, value, parse, onValue }: DegreeFieldProps) {
  const { format, problem } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const result = draft === null ? null : parse(draft);
  const error = result !== null && !result.ok ? result.error : null;

  return (
    <div className="field pointing__field">
      <label htmlFor={id}>{label}</label>
      <div className="pointing__input">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={draft ?? format.fixed(value, POINTING_DIGITS)}
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : `${id}-error`}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const parsed = parse(text);
            if (parsed.ok) onValue(parsed.value);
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

      {settings.enabled ? (
        <>
          <div className="pointing__row">
            <DegreeField
              id={`${id}-elevation`}
              label={t('pointing.elevation')}
              value={settings.elevationDeg}
              parse={parseElevation}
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
          <p className="field__help">
            {t('pointing.help', {
              minElevation: ELEVATION_MIN_DEG,
              maxElevation: ELEVATION_MAX_DEG,
              step: 10 ** -POINTING_DIGITS,
              minWidth: BEAM_WIDTH_MIN_DEG,
              maxWidth: BEAM_WIDTH_MAX_DEG,
              wavelength: H_LINE_WAVELENGTH_M,
              diameter: EXAMPLE_DISH_M,
              exampleWidth: format.deg(beamWidthForDish(EXAMPLE_DISH_M), POINTING_DIGITS),
            })}
          </p>
        </>
      ) : (
        <p className="field__help">{t('pointing.off')}</p>
      )}
    </div>
  );
}

import { useId } from 'react';
import { toDateTimeInputValue } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { useI18n } from '../i18n/context';
import { comesTwice, plannedFromInput, stepDays } from '../lib/planTime';
import type { PlannedTime } from '../lib/planTime';
import { MS_PER_SECOND } from '../lib/duration';
import { LIVE_REFRESH_MS, PASS_WINDOWS_H, PICKER_MAX, PICKER_MIN } from '../lib/settings';
import { ControlGroup } from './ControlGroup';
import './PlanControls.css';

export type TimeMode = 'live' | 'fixed';

const DAYS_PER_WEEK = 7;
/** Steps offered next to the date-time field, in days. */
const TIME_STEPS = [
  { id: 'dayBack', days: -1 },
  { id: 'dayForward', days: 1 },
  { id: 'weekForward', days: DAYS_PER_WEEK },
] as const;

interface PlanControlsProps {
  timeMode: TimeMode;
  /** Start of the planned window: the live clock or the chosen time. */
  time: PlannedTime;
  onLive: () => void;
  onFixedTime: (time: PlannedTime) => void;
  windowHours: number;
  onWindowChange: (hours: number) => void;
  tz: TimeZoneMode;
  /** Name of the zone the times are shown in, e.g. "CET" or "UTC". */
  zoneName: string;
}

/** When to plan for: the start of the window and its length. */
export function PlanControls({
  timeMode,
  time,
  onLive,
  onFixedTime,
  windowHours,
  onWindowChange,
  tz,
  zoneName,
}: PlanControlsProps) {
  const { t, format } = useI18n();
  const id = useId();
  const live = timeMode === 'live';
  const ambiguous = !live && comesTwice(time.instant, tz);

  return (
    <ControlGroup title={t('plan.title')}>
      <div className="field">
        <label htmlFor={`${id}-datetime`}>{t('plan.dateTime', { zone: zoneName })}</label>
        <input
          id={`${id}-datetime`}
          className="plan__datetime"
          type="datetime-local"
          min={PICKER_MIN}
          max={PICKER_MAX}
          value={toDateTimeInputValue(time.instant, tz)}
          aria-describedby={ambiguous ? `${id}-twice` : undefined}
          onChange={(e) => {
            const next = plannedFromInput(e.target.value, tz);
            if (next !== null) onFixedTime(next);
          }}
        />
        {ambiguous && (
          <p id={`${id}-twice`} className="field__help">
            {t('plan.comesTwice')}
          </p>
        )}
      </div>
      <div className="plan__steps">
        <button type="button" className="btn plan__now" aria-pressed={live} onClick={onLive}>
          {t('plan.now')}
        </button>
        {TIME_STEPS.map((step) => (
          <button
            key={step.id}
            type="button"
            className="btn num"
            aria-label={t(`plan.steps.${step.id}.name`)}
            onClick={() => {
              onFixedTime(stepDays(time, step.days, tz));
            }}
          >
            {t(`plan.steps.${step.id}.text`)}
          </button>
        ))}
      </div>
      <p className={`plan__mode${live ? ' plan__mode--live' : ''}`} data-testid="time-mode">
        <span className="plan__mode-mark" aria-hidden="true" />
        {live ? t('plan.live', { seconds: LIVE_REFRESH_MS / MS_PER_SECOND }) : t('plan.fixed')}
      </p>
      <fieldset className="segmented segmented--mono plan__window">
        <legend className="field__label">{t('plan.window')}</legend>
        <div className="segmented__options">
          {PASS_WINDOWS_H.map((hours) => (
            <label key={hours} className="segmented__option">
              <input
                type="radio"
                name={`${id}-window`}
                checked={windowHours === hours}
                onChange={() => {
                  onWindowChange(hours);
                }}
              />
              <span>{format.windowLength(hours)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </ControlGroup>
  );
}

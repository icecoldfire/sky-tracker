import { useId } from 'react';
import type { KeyboardEvent } from 'react';
import { usePlaybackValue } from '../hooks/usePlayback';
import { useI18n } from '../i18n/context';
import { MS_PER_MINUTE } from '../lib/duration';
import { formatLst } from '../lib/format';
import type { TimeZoneMode } from '../lib/format';
import { PAGE_STEPS, SPEED_IDS, STEP_MS } from '../lib/playback';
import type { PlaybackController } from '../lib/playbackController';
import { useSkyData } from '../skyData/context';
import './PlaybackBar.css';

const ICON_SIZE = 16;
const STEP_MINUTES = STEP_MS / MS_PER_MINUTE;

/** Steps the keys of the scrubber move the animated time by; negative is back. */
const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -PAGE_STEPS,
  PageUp: PAGE_STEPS,
};

const ICON_PATHS = {
  toStart: 'M3 2v12M14 2 6 8l8 6z',
  stepBack: 'M10 2 3 8l7 6zM13 2v12',
  play: 'M4 2l10 6-10 6z',
  pause: 'M4 2h3v12H4zM9 2h3v12H9z',
  stepForward: 'M6 2l7 6-7 6zM3 2v12',
} as const;

function Icon({ shape }: { shape: keyof typeof ICON_PATHS }) {
  return (
    <svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={ICON_PATHS[shape]} />
    </svg>
  );
}

interface PlaybackBarProps {
  controller: PlaybackController;
  /** Start of the planned window, which the animation plays from. */
  planMs: number;
  /** Longitude of the observer, for the sidereal time of the animated instant. */
  lonDeg: number;
  tz: TimeZoneMode;
}

/**
 * Plays the planned window: the sky dome and the cursor of the pass timeline follow the
 * animated time shown here.
 */
export function PlaybackBar({ controller, planMs, lonDeg, tz }: PlaybackBarProps) {
  const { t, format } = useI18n();
  const id = useId();
  const skyData = useSkyData();
  const offsetMs = usePlaybackValue(controller, (s) => s.offsetMs);
  const windowMs = usePlaybackValue(controller, (s) => s.windowMs);
  const playing = usePlaybackValue(controller, (s) => s.playing);
  const speedId = usePlaybackValue(controller, (s) => s.speedId);

  const animated = new Date(planMs + offsetMs);
  const when = t('format.timeInZone', { time: format.dateTime(animated, tz), zone: format.zone(tz, animated) });
  const lst = formatLst(skyData.siderealHoursAt(lonDeg, animated));
  const sinceStart =
    offsetMs < MS_PER_MINUTE
      ? t('playback.startOfWindow')
      : t('playback.sinceStart', { duration: format.duration(offsetMs) });
  const atEnd = offsetMs >= windowMs;
  const status = playing
    ? t('playback.playing', { speed: t(`playback.speeds.${speedId}.name`) })
    : t(atEnd ? 'playback.pausedAtEnd' : 'playback.paused');

  const onScrubberKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === ' ') {
      e.preventDefault();
      controller.dispatch({ type: 'toggle' });
      return;
    }
    const steps = KEY_STEPS[e.key];
    if (steps === undefined) return;
    e.preventDefault();
    controller.dispatch({ type: 'step', steps });
  };

  return (
    <div className="playback" role="group" aria-label={t('playback.title')}>
      <div className="playback__buttons">
        <button
          type="button"
          className="playback__button"
          aria-label={t('playback.toStart')}
          disabled={offsetMs === 0 && !playing}
          onClick={() => {
            controller.dispatch({ type: 'toStart' });
          }}
        >
          <Icon shape="toStart" />
        </button>
        <button
          type="button"
          className="playback__button"
          aria-label={t('playback.stepBack', { count: STEP_MINUTES })}
          disabled={offsetMs === 0}
          onClick={() => {
            controller.dispatch({ type: 'step', steps: -1 });
          }}
        >
          <Icon shape="stepBack" />
        </button>
        <button
          type="button"
          className="playback__button playback__button--play"
          aria-label={t(playing ? 'playback.pause' : 'playback.play')}
          onClick={() => {
            controller.dispatch({ type: 'toggle' });
          }}
        >
          <Icon shape={playing ? 'pause' : 'play'} />
        </button>
        <button
          type="button"
          className="playback__button"
          aria-label={t('playback.stepForward', { count: STEP_MINUTES })}
          disabled={atEnd}
          onClick={() => {
            controller.dispatch({ type: 'step', steps: 1 });
          }}
        >
          <Icon shape="stepForward" />
        </button>
      </div>

      <div className="playback__time">
        <p className="playback__readout num" data-testid="playback-readout">
          <span className="playback__when">{when}</span>
          <span className="playback__lst">
            {' \u00b7 '}
            {t('playback.lst', { time: lst })}
          </span>
          <span className="playback__since">
            {' \u00b7 '}
            {sinceStart}
          </span>
        </p>
        <input
          className="playback__scrubber"
          type="range"
          aria-label={t('playback.scrubber')}
          aria-valuetext={t('playback.scrubberValue', { time: when, siderealTime: lst })}
          min={0}
          max={windowMs}
          step={MS_PER_MINUTE}
          value={offsetMs}
          onChange={(e) => {
            controller.dispatch({ type: 'seek', offsetMs: Number(e.target.value) });
          }}
          onKeyDown={onScrubberKey}
        />
      </div>

      <fieldset className="segmented segmented--mono playback__speed">
        <legend className="visually-hidden">{t('playback.speed')}</legend>
        <div className="segmented__options">
          {SPEED_IDS.map((speed) => (
            <label key={speed} className="segmented__option">
              <input
                type="radio"
                name={`${id}-speed`}
                aria-label={t(`playback.speeds.${speed}.name`)}
                checked={speedId === speed}
                onChange={() => {
                  controller.dispatch({ type: 'setSpeed', speedId: speed });
                }}
              />
              <span>{t(`playback.speeds.${speed}.text`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Says "playing" and "paused" once each; the time itself is read from the scrubber. */}
      <p className="visually-hidden" role="status">
        {status}
      </p>
      <p className="playback__note">{t('playback.note')}</p>
    </div>
  );
}

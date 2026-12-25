import { useI18n } from '../i18n/context';
import type { SkyDataError } from '../skyData/skyData';
import './CalculationStatus.css';

interface ErrorNoticeProps {
  /** What failed, e.g. "Could not work out the sky". */
  title: string;
  error: SkyDataError;
  /** Set when older data is still on screen: a sentence that says what it is. */
  showing?: string | undefined;
  onRetry: () => void;
}

/** Inline error with a retry button. */
export function ErrorNotice({ title, error, showing, onRetry }: ErrorNoticeProps) {
  const { t, problem } = useI18n();
  return (
    <div className="notice notice--error notice--with-action" role="alert">
      <div className="notice__text">
        <strong>{title}</strong>
        <span>{problem(error.problem)}</span>
        {showing !== undefined && <span>{showing}</span>}
      </div>
      <button type="button" className="btn" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </div>
  );
}

interface CalculationStatusProps {
  /** Which calculation this is the status of. */
  what: 'sky' | 'passes' | 'track';
  loading: boolean;
  hasData: boolean;
  error: SkyDataError | undefined;
  /**
   * The time of the older data that stays on screen while `error` is set, e.g. "Thu 24 Dec 19:00
   * CET". Leave undefined when nothing is shown.
   */
  showing?: string | undefined;
  onRetry: () => void;
}

/**
 * Working / error line for one calculation. Renders nothing once data is on screen and nothing
 * is failing. A failed update keeps the older data visible, and the line then says from when
 * that data is.
 */
export function CalculationStatus({ what, loading, hasData, error, showing, onRetry }: CalculationStatusProps) {
  const { t } = useI18n();
  if (error) {
    return (
      <ErrorNotice
        title={t(showing === undefined ? `status.${what}.failed` : `status.${what}.updateFailed`)}
        error={error}
        showing={showing === undefined ? undefined : t(`status.${what}.showing`, { time: showing })}
        onRetry={onRetry}
      />
    );
  }
  if (loading) {
    return (
      <p className={`calculation-status${hasData ? ' calculation-status--updating' : ''}`} role="status">
        <span className="spinner" aria-hidden="true" />
        {t(hasData ? `status.${what}.updating` : `status.${what}.working`)}
      </p>
    );
  }
  return null;
}

import { useI18n } from '../i18n/context';
import type { SkyDataError } from '../skyData/skyData';

interface ErrorNoticeProps {
  /** What failed, e.g. "Could not work out the sky". */
  title: string;
  error: SkyDataError;
  /** Set when older data is still on screen: a sentence that says what it is. */
  showing?: string | undefined;
  onRetry: () => void;
}

/** What went wrong, with a retry button. */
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

import { useEffect, useState } from 'react';

export type Clock = () => Date;

/**
 * Wall-clock time as state, refreshed every `intervalMs` while the tab is visible. Components
 * read the time from here instead of calling `Date.now()` while rendering.
 *
 * While the document is hidden no ticks are produced (so nothing downstream refetches); when it
 * becomes visible again the time is refreshed at once if at least one interval was missed.
 */
export function useNow(intervalMs: number, clock: Clock): Date {
  const [now, setNow] = useState(clock);

  useEffect(() => {
    let last = clock().getTime();
    const tick = () => {
      const current = clock();
      last = current.getTime();
      setNow(current);
    };
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') tick();
    }, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && clock().getTime() - last >= intervalMs) tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs, clock]);

  return now;
}

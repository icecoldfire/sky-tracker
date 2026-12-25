import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { toSkyDataError } from '../skyData/skyData';
import type { SkyDataError } from '../skyData/skyData';

interface QueryState<T> {
  /** Last good data for the current scope; see the rule on `useQuery`. */
  data: T | undefined;
  /** Failure of the latest run for the current key. */
  error: SkyDataError | undefined;
  /** A run for the current key is under way. */
  loading: boolean;
  /** `data` is older than the latest run, which failed: it is shown alongside `error`. */
  stale: boolean;
  /** Repeats the run for the current key. */
  reload: () => void;
}

interface Good<T> {
  scope: string;
  data: T;
}

interface Outcome {
  token: string;
  error: SkyDataError | undefined;
}

/**
 * Runs `fetcher` whenever `key` changes (or `reload` is called). `key === null` disables it.
 *
 * `key` identifies one question; `scope` names the family of questions whose answers may stand in
 * for one another, e.g. "the sky over this site with this catalogue" across times.
 *
 * Which data is returned:
 * - The last successful answer is kept for as long as the scope stays the same. A newer run
 *   in the same scope that is still loading, or that fails, does not remove it: a failed periodic
 *   refresh leaves the last good data on screen, with `error` set and `stale: true`.
 * - Data loaded under a different scope is never returned, neither while the new scope loads nor
 *   after it fails: an answer for another site or catalogue would be wrong, not merely old.
 *
 * Late answers can never win: every run gets its own AbortController, which is aborted as
 * soon as the key changes or the component unmounts, and aborted runs are ignored. Only that
 * signal counts: an abort error from a run that is still wanted is a failure like any other.
 */
export function useQuery<T>(
  key: string | null,
  scope: string,
  fetcher: (signal: AbortSignal) => Promise<T>,
): QueryState<T> {
  const [nonce, setNonce] = useState(0);
  const [good, setGood] = useState<Good<T> | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const token = key === null ? null : `${nonce}|${key}`;
  const run = useEffectEvent((signal: AbortSignal) => fetcher(signal));

  useEffect(() => {
    if (token === null) return;
    const controller = new AbortController();
    run(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setGood({ scope, data });
        setOutcome({ token, error: undefined });
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        setOutcome({ token, error: toSkyDataError(e) });
      },
    );
    return () => {
      controller.abort();
    };
  }, [token, scope]);

  const reload = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  if (token === null) return { data: undefined, error: undefined, loading: false, stale: false, reload };
  const settled = outcome?.token === token;
  const data = good?.scope === scope ? good.data : undefined;
  const error = settled ? outcome.error : undefined;
  return { data, error, loading: !settled, stale: data !== undefined && error !== undefined, reload };
}

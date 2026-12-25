import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { toSkyDataError } from '../skyData/skyData';
import type { SkyDataError } from '../skyData/skyData';

/** An answer with the settings its question was asked with. */
interface Answer<S, T> {
  settings: S;
  data: T;
}

interface Failure<S> {
  settings: S;
  error: SkyDataError;
}

interface QueryState<S, T> {
  /** The last good answer, whichever question it was to: see the rule on `useQuery`. */
  answer: Answer<S, T> | undefined;
  /** Why the last run that ended failed; undefined when it succeeded. */
  failure: Failure<S> | undefined;
  /** A run for the current key is under way. */
  loading: boolean;
  /** Repeats the run for the current key. */
  reload: () => void;
}

interface Ended<S, T> extends Pick<QueryState<S, T>, 'answer' | 'failure'> {
  /** The run that ended last. */
  token: string | null;
}

/**
 * Runs `fetcher` whenever `key` changes (or `reload` is called). `key === null` disables it.
 *
 * `key` identifies one question; `settings` is what the caller needs to know of a question to judge
 * an answer by, and must not change without the key.
 *
 * What is returned changes only when a run ends. Until then the last answer stays, and so does the
 * failure of the last run: nothing on the page comes and goes because a calculation is under way. A
 * failure does not remove the answer before it either. Both come with the settings they belong to,
 * and it is up to the caller whether they may still be shown (see `lib/answer.ts`).
 *
 * Late answers can never win: every run gets its own AbortController, which is aborted as
 * soon as the key changes or the component unmounts, and aborted runs are ignored. Only that
 * signal counts: an abort error from a run that is still wanted is a failure like any other.
 */
export function useQuery<S, T>(
  key: string | null,
  settings: S,
  fetcher: (signal: AbortSignal) => Promise<T>,
): QueryState<S, T> {
  const [nonce, setNonce] = useState(0);
  const [ended, setEnded] = useState<Ended<S, T>>({ token: null, answer: undefined, failure: undefined });
  const token = key === null ? null : `${nonce}|${key}`;
  const run = useEffectEvent((signal: AbortSignal) => ({ settings, answer: fetcher(signal) }));

  useEffect(() => {
    if (token === null) return;
    const controller = new AbortController();
    const asked = run(controller.signal);
    asked.answer.then(
      (data) => {
        if (controller.signal.aborted) return;
        setEnded({ token, answer: { settings: asked.settings, data }, failure: undefined });
      },
      (e: unknown) => {
        if (controller.signal.aborted) return;
        const failure = { settings: asked.settings, error: toSkyDataError(e) };
        setEnded((last) => ({ token, answer: last.answer, failure }));
      },
    );
    return () => {
      controller.abort();
    };
  }, [token]);

  const reload = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  if (token === null) return { answer: undefined, failure: undefined, loading: false, reload };
  return { answer: ended.answer, failure: ended.failure, loading: ended.token !== token, reload };
}

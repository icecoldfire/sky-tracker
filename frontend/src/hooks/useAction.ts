import { useCallback, useEffect, useRef, useState } from 'react';
import { toSkyDataError } from '../skyData/skyData';
import type { SkyDataError } from '../skyData/skyData';

type ActionState<T> =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: SkyDataError };

interface Action<A, T> {
  state: ActionState<T>;
  /** Starts the action; a run that is still pending is aborted first. */
  run: (arg: A, onSuccess?: (data: T) => void) => void;
  /** Aborts any pending run and returns to idle. */
  reset: () => void;
}

const IDLE = { status: 'idle' } as const;
const PENDING = { status: 'pending' } as const;

/**
 * Lifecycle of what the user sets off (look up, save, delete): the imperative
 * counterpart of `useQuery`. Only the latest run can report; unmounting aborts it. An abort error
 * from a run that was not aborted here is a failure like any other.
 */
export function useAction<A, T>(perform: (arg: A, signal: AbortSignal) => Promise<T>): Action<A, T> {
  const [state, setState] = useState<ActionState<T>>(IDLE);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const run = useCallback(
    (arg: A, onSuccess?: (data: T) => void) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setState(PENDING);
      perform(arg, controller.signal).then(
        (data) => {
          if (controller.signal.aborted) return;
          setState({ status: 'success', data });
          onSuccess?.(data);
        },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          setState({ status: 'error', error: toSkyDataError(e) });
        },
      );
    },
    [perform],
  );

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setState(IDLE);
  }, []);

  return { state, run, reset };
}

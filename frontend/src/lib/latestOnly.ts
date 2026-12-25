// Running an asynchronous task again and again for changing input, when only the answer for the
// newest input matters: an animation that asks where the sky is for every frame.

export interface LatestOnly<T> {
  /**
   * Asks for `task` to be run. One task runs at a time and runs to its end; of the tasks asked
   * for meanwhile only the last one is run after it, the others never.
   */
  run: (task: (signal: AbortSignal) => Promise<T>) => void;
  /** Aborts the running task and forgets the waiting one; neither is answered. */
  cancel: () => void;
}

interface Run {
  readonly abort: AbortController;
}

/**
 * `onResult` hears the value of every task that ran to its end, `onError` why one failed; a
 * cancelled task is heard of no more.
 */
export function createLatestOnly<T>(onResult: (value: T) => void, onError: (error: unknown) => void): LatestOnly<T> {
  let running: Run | null = null;
  let waiting: ((signal: AbortSignal) => Promise<T>) | null = null;

  const start = (task: (signal: AbortSignal) => Promise<T>): void => {
    const run: Run = { abort: new AbortController() };
    running = run;
    const finish = (deliver: () => void): void => {
      // A cancelled run is no longer the running one: it delivers nothing and starts nothing.
      if (running !== run) return;
      running = null;
      deliver();
      const next = waiting;
      waiting = null;
      if (next !== null) start(next);
    };
    // A task that throws before it returns its promise has failed like one that rejects.
    const answer = new Promise<T>((resolve) => {
      resolve(task(run.abort.signal));
    });
    answer.then(
      (value) => {
        finish(() => {
          onResult(value);
        });
      },
      (error: unknown) => {
        finish(() => {
          onError(error);
        });
      },
    );
  };

  return {
    run: (task) => {
      if (running === null) start(task);
      else waiting = task;
    },
    cancel: () => {
      waiting = null;
      const run = running;
      running = null;
      run?.abort.abort();
    },
  };
}

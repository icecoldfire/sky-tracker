// The engine of the browser: the sky service behind a worker.

import { acceptPasses, acceptPositions, acceptSky, acceptTrack } from './engine';
import type { Accept, EngineJob, EngineOutcome, EngineTask, EngineAnswer, SkyEngine } from './engine';
import { SkyDataError } from './skyData';

/** The value of `outcome`, or the `SkyDataError` that says why there is none. */
export function valueOf<T>(outcome: EngineOutcome, accept: Accept<T>): T {
  if (outcome.kind === 'error') {
    const { failure } = outcome;
    throw failure.kind === 'invalid_input'
      ? new SkyDataError('invalid_input', { code: 'calculation_input', reason: failure.reason })
      : new SkyDataError('failed', { code: 'calculation_failed', detail: failure.message });
  }
  const value = accept(outcome);
  if (value === undefined) {
    throw new SkyDataError('failed', {
      code: 'calculation_failed',
      detail: `answer of another kind (${outcome.kind})`,
    });
  }
  return value;
}

export const abortError = (): DOMException => new DOMException('The calculation is no longer wanted.', 'AbortError');

/** The connection to one worker that answers `EngineTask`s. */
export interface EnginePort {
  post: (task: EngineTask) => void;
  /**
   * Registers who hears the answers, and who hears that the worker as a whole has failed:
   * `onFailure` gets what the browser said about the failure, or null when it said nothing.
   */
  listen: (onAnswer: (answer: EngineAnswer) => void, onFailure: (detail: string | null) => void) => void;
  /** Ends the worker. */
  close: () => void;
}

interface Task {
  readonly id: number;
  readonly job: EngineJob;
  readonly settle: (outcome: EngineOutcome) => void;
  readonly reject: (error: Error) => void;
}

/**
 * Runs the jobs in a worker opened by `open`, one at a time and in the order asked. A job that
 * is aborted while it waits is never sent; one that is aborted while it runs has its answer
 * dropped. The worker is opened for the first job; when it fails, the job it was running is
 * rejected with kind `engine` and the next job opens a new one.
 */
export function createWorkerEngine(open: () => EnginePort): SkyEngine {
  let port: EnginePort | null = null;
  let nextId = 1;
  const waiting: Task[] = [];
  let running: Task | null = null;

  const engineError = (detail: string | null): SkyDataError =>
    new SkyDataError('engine', { code: 'engine_failed', detail });

  const onAnswer = ({ id, outcome }: EngineAnswer): void => {
    const task = running;
    if (task?.id !== id) return;
    running = null;
    task.settle(outcome);
    pump();
  };

  const onFailure = (detail: string | null): void => {
    port?.close();
    port = null;
    const task = running;
    running = null;
    task?.reject(engineError(detail));
    pump();
  };

  const connected = (): EnginePort => {
    if (port !== null) return port;
    const opened = open();
    opened.listen(onAnswer, onFailure);
    port = opened;
    return opened;
  };

  function pump(): void {
    if (running !== null) return;
    const task = waiting.shift();
    if (task === undefined) return;
    running = task;
    try {
      connected().post({ id: task.id, job: task.job });
    } catch (e) {
      onFailure(e instanceof Error && e.message !== '' ? e.message : null);
    }
  }

  /** Takes `task` out of the engine: unsent if it waits, unheard if it runs. */
  const withdraw = (task: Task): void => {
    const index = waiting.indexOf(task);
    if (index >= 0) waiting.splice(index, 1);
    if (running === task) {
      // The worker cannot be interrupted: the job keeps it occupied until it finishes. A stand-in
      // task holds its place and ignores the answer; only then is the next job sent.
      running = { ...task, settle: () => undefined, reject: () => undefined };
    }
  };

  const submit = <T>(job: EngineJob, signal: AbortSignal, accept: Accept<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (signal.aborted) {
        reject(abortError());
        return;
      }
      const onAbort = (): void => {
        withdraw(task);
        reject(abortError());
      };
      const finished = (): void => {
        signal.removeEventListener('abort', onAbort);
      };
      const task: Task = {
        id: nextId,
        job,
        settle: (outcome) => {
          finished();
          try {
            resolve(valueOf(outcome, accept));
          } catch (e) {
            reject(e instanceof Error ? e : engineError(null));
          }
        },
        reject: (error) => {
          finished();
          reject(error);
        },
      };
      nextId += 1;
      signal.addEventListener('abort', onAbort, { once: true });
      waiting.push(task);
      pump();
    });

  return {
    sky: (job, signal) => submit({ kind: 'sky', ...job }, signal, acceptSky),
    passes: (job, signal) => submit({ kind: 'passes', ...job }, signal, acceptPasses),
    track: (job, signal) => submit({ kind: 'track', ...job }, signal, acceptTrack),
    positions: (job, signal) => submit({ kind: 'positions', ...job }, signal, acceptPositions),
  };
}

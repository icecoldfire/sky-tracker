// The engine without a worker: the sky service on the calling thread. For tests, which have no
// worker; the browser uses `createWorkerEngine`, which keeps the service out of the page's script.

import { acceptPasses, acceptPositions, acceptSky, acceptTrack } from '../skyData/engine';
import type { Accept, EngineJob, SkyEngine } from '../skyData/engine';
import { abortError, valueOf } from '../skyData/engineClient';
import { runJob } from '../skyData/runJob';

/** Runs every job on the calling thread, after the current task has finished. */
export function createDirectEngine(): SkyEngine {
  const run = async <T>(job: EngineJob, signal: AbortSignal, accept: Accept<T>): Promise<T> => {
    await Promise.resolve();
    if (signal.aborted) throw abortError();
    return valueOf(runJob(job), accept);
  };
  return {
    sky: (job, signal) => run({ kind: 'sky', ...job }, signal, acceptSky),
    passes: (job, signal) => run({ kind: 'passes', ...job }, signal, acceptPasses),
    track: (job, signal) => run({ kind: 'track', ...job }, signal, acceptTrack),
    positions: (job, signal) => run({ kind: 'positions', ...job }, signal, acceptPositions),
  };
}

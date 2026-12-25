// Running one job of the sky engine. This is the only module of the app that reaches the sky
// service; in the browser it is loaded by the engine's worker alone.

import { AstroInputError, computePasses, computePositions, computeSky, computeTrack } from '../astro/service';
import type { EngineFailure, EngineJob, EngineOutcome } from './engine';

function failureOf(e: unknown): EngineFailure {
  if (e instanceof AstroInputError) return { kind: 'invalid_input', reason: e.reason };
  return { kind: 'failed', message: e instanceof Error ? e.message : 'unexpected error in the calculation' };
}

/** Runs one job to its outcome, here and now; never throws. */
export function runJob(job: EngineJob): EngineOutcome {
  const { lat, lon, elevation_m: elevationM } = job.params;
  const site = { lat, lon, elevationM };
  try {
    switch (job.kind) {
      case 'sky': {
        const { min_alt: minAlt, time, pointing } = job.params;
        return { kind: 'sky', value: computeSky(job.objects, { ...site, minAlt, pointing, time: new Date(time) }) };
      }
      case 'passes': {
        const { min_alt: minAlt, from, hours, pointing } = job.params;
        return {
          kind: 'passes',
          value: computePasses(job.objects, { ...site, minAlt, pointing, from: new Date(from), hours }),
        };
      }
      case 'track': {
        const { from, hours, step_min: stepMin } = job.params;
        return { kind: 'track', value: computeTrack(job.object, { ...site, from: new Date(from), hours, stepMin }) };
      }
      case 'positions':
        return {
          kind: 'positions',
          value: computePositions(job.objects, { ...site, time: new Date(job.params.timeMs) }),
        };
    }
  } catch (e) {
    return { kind: 'error', failure: failureOf(e) };
  }
}

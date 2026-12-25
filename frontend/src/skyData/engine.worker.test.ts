import { describe, expect, it, vi } from 'vitest';
import { runJob } from './runJob';
import type { EngineJob, EngineTask, EngineAnswer } from './engine';

describe('the engine worker script', () => {
  it('answers each task it is sent with the outcome of its job, under the same id', async () => {
    // The script talks to the global scope of its worker; here that is the window of the test.
    const postMessage = vi.fn<(answer: EngineAnswer) => void>();
    vi.stubGlobal('postMessage', postMessage);
    await import('./engine.worker');

    const skyAt = (lat: number): EngineJob => ({
      kind: 'sky',
     
      objects: [],
      params: { lat, lon: 4.581456, elevation_m: 9, min_alt: 20, pointing: null, time: '2026-12-24T18:00:00Z' },
    });
    const task: EngineTask = { id: 12, job: skyAt(51.190437) };
    dispatchEvent(new MessageEvent('message', { data: task }));
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ id: 12, outcome: runJob(task.job) });

    const outOfRange: EngineTask = { id: 13, job: skyAt(95) };
    dispatchEvent(new MessageEvent('message', { data: outOfRange }));
    expect(postMessage.mock.lastCall?.[0]).toMatchObject({
      id: 13,
      outcome: { kind: 'error', failure: { kind: 'invalid_input' } },
    });
  });
});

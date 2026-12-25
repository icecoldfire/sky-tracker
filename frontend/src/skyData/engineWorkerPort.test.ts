import { describe, expect, it, vi } from 'vitest';
import type { EngineTask, EngineAnswer } from './engine';
import { openEngineWorker } from './engineWorkerPort';

/** What becomes of the `Worker` that is created. */
class FakeWorker {
  static created: FakeWorker[] = [];
  readonly posted: unknown[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent<EngineAnswer>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    FakeWorker.created.push(this);
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }
}

function open() {
  FakeWorker.created = [];
  vi.stubGlobal('Worker', FakeWorker);
  const port = openEngineWorker();
  const [worker] = FakeWorker.created;
  if (worker === undefined) throw new Error('no worker was created');
  const onAnswer = vi.fn<(answer: EngineAnswer) => void>();
  const onFailure = vi.fn<(detail: string | null) => void>();
  port.listen(onAnswer, onFailure);
  return { port, worker, onAnswer, onFailure };
}

const TASK: EngineTask = {
  id: 4,
  job: { kind: 'sky', objects: [], params: { lat: 51, lon: 4, elevation_m: 9, min_alt: 20, pointing: null, time: '2026-12-24T18:00:00Z' } },
};

describe('openEngineWorker', () => {
  it('starts the engine script as a named module worker, beside the page', () => {
    const { worker } = open();
    expect(worker.url.pathname).toMatch(/\/engine\.worker\.ts$/);
    expect(worker.options).toEqual({ type: 'module', name: 'sky-engine' });
  });

  it('passes tasks to the worker and its answers back', () => {
    const { port, worker, onAnswer, onFailure } = open();
    port.post(TASK);
    expect(worker.posted).toEqual([TASK]);

    const answer: EngineAnswer = { id: 4, outcome: { kind: 'error', failure: { kind: 'failed', message: 'x' } } };
    worker.onmessage?.(new MessageEvent('message', { data: answer }));
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith(answer);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('reports an error of the worker with its message', () => {
    const { worker, onFailure } = open();
    worker.onerror?.(new ErrorEvent('error', { message: 'Uncaught RangeError: out of memory' }));
    expect(onFailure).toHaveBeenCalledExactlyOnceWith('Uncaught RangeError: out of memory');
  });

  it('says so when the worker fails without a message, as when its script cannot be loaded', () => {
    const { worker, onFailure } = open();
    worker.onerror?.(new Event('error'));
    worker.onerror?.(new ErrorEvent('error', { message: '' }));
    expect(onFailure.mock.calls).toEqual([
      [null],
      [null],
    ]);
  });

  it('reports an answer that could not be read', () => {
    const { worker, onFailure } = open();
    worker.onmessageerror?.(new MessageEvent('messageerror'));
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('ends the worker on close', () => {
    const { port, worker } = open();
    port.close();
    expect(worker.terminated).toBe(true);
  });
});

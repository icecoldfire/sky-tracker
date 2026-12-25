import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../catalog/catalog';
import { runJob } from './runJob';
import type { EngineOutcome, EngineTask, EngineAnswer } from './engine';
import { createDirectEngine } from '../test/directEngine';
import { createWorkerEngine } from './engineClient';
import type { EnginePort } from './engineClient';
import { SkyDataError } from './skyData';

const SITE = { lat: 51.190437, lon: 4.581456, elevation_m: 9 };
const objects = loadCatalog().objects.slice(0, 3);
const [first] = objects;
if (first === undefined) throw new Error('the catalogue is empty');

const skyJob = (time = '2026-12-24T18:00:00Z') => ({ objects, params: { ...SITE, min_alt: 20, pointing: null, time } });
const passesJob = {
  objects,
  params: { ...SITE, min_alt: 20, pointing: null, from: '2026-12-24T18:00:00Z', hours: 12 },
};
const trackJob = {
  object: first,
  params: { ...SITE, id: first.id, from: '2026-12-24T18:00:00Z', hours: 1, step_min: 30 },
};
const positionsJob = { objects, params: { ...SITE, timeMs: Date.parse('2026-12-24T18:00:00Z') } };
const live = (): AbortSignal => new AbortController().signal;

/** A worker under the control of the test: it answers when told to. */
function fakeWorker() {
  const ports: {
    posted: EngineTask[];
    closed: boolean;
    answer: (answer: EngineAnswer) => void;
    fail: (detail: string) => void;
  }[] = [];
  let failOnPost: string | null = null;
  const open = (): EnginePort => {
    const port: (typeof ports)[number] = {
      posted: [],
      closed: false,
      answer: () => undefined,
      fail: () => undefined,
    };
    ports.push(port);
    return {
      post: (task) => {
        if (failOnPost !== null) throw new Error(failOnPost);
        port.posted.push(task);
      },
      listen: (onAnswer, onFailure) => {
        port.answer = onAnswer;
        port.fail = onFailure;
      },
      close: () => {
        port.closed = true;
      },
    };
  };
  const latest = () => {
    const port = ports.at(-1);
    if (port === undefined) throw new Error('no worker was opened');
    return port;
  };
  return {
    open,
    opened: () => ports.length,
    latest,
    /** Answers the task the worker is working on the way the real worker would. */
    finish: (): void => {
      const task = latest().posted.at(-1);
      if (task === undefined) throw new Error('the worker has no task');
      latest().answer({ id: task.id, outcome: runJob(task.job) });
    },
    breakPosting: (message: string | null): void => {
      failOnPost = message;
    },
  };
}

describe('createDirectEngine', () => {
  const engine = createDirectEngine();

  it('answers each kind of job with the value of that kind', async () => {
    expect((await engine.sky(skyJob(), live())).positions).toHaveLength(objects.length);
    expect((await engine.passes(passesJob, live())).from).toBe('2026-12-24T18:00:00Z');
    expect((await engine.track(trackJob, live())).points).toHaveLength(3);
    expect((await engine.positions(positionsJob, live())).map((position) => position.id)).toEqual(
      objects.map((object) => object.id),
    );
  });

  it('answers later, never during the call', async () => {
    let answered = false;
    const pending = engine.sky(skyJob(), live()).then(() => {
      answered = true;
    });
    expect(answered).toBe(false);
    await pending;
    expect(answered).toBe(true);
  });

  it('rejects with an abort error when the call was aborted before it ran', async () => {
    const controller = new AbortController();
    const pending = engine.sky(skyJob(), controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects with a SkyDataError of the kind of the failure', async () => {
    const error: unknown = await engine.sky(skyJob('2050-06-01T12:00:00Z'), live()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SkyDataError);
    expect(error).toMatchObject({
      kind: 'invalid_input',
      problem: { code: 'calculation_input', reason: { code: 'year_range' } },
    });
  });
});

describe('createWorkerEngine', () => {
  it('opens the worker for the first job only, and answers each kind of job', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    expect(worker.opened()).toBe(0);

    const sky = engine.sky(skyJob(), live());
    expect(worker.opened()).toBe(1);
    expect(worker.latest().posted.map((task) => task.job.kind)).toEqual(['sky']);
    worker.finish();
    expect((await sky).positions).toHaveLength(objects.length);

    const passes = engine.passes(passesJob, live());
    worker.finish();
    expect((await passes).to).toBe('2026-12-25T06:00:00Z');

    const track = engine.track(trackJob, live());
    worker.finish();
    expect((await track).points).toHaveLength(3);

    const positions = engine.positions(positionsJob, live());
    worker.finish();
    expect(await positions).toHaveLength(objects.length);
    expect(worker.opened()).toBe(1);
  });

  it('sends one job at a time, in the order asked', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const a = engine.sky(skyJob('2026-12-24T18:00:00Z'), live());
    const b = engine.sky(skyJob('2026-12-24T19:00:00Z'), live());
    expect(worker.latest().posted).toHaveLength(1);

    worker.finish();
    expect((await a).time).toBe('2026-12-24T18:00:00Z');
    expect(worker.latest().posted).toHaveLength(2);
    worker.finish();
    expect((await b).time).toBe('2026-12-24T19:00:00Z');
    expect(worker.latest().posted.map((task) => task.id)).toEqual([1, 2]);
  });

  it('never sends a job that is aborted while it waits', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const waitingJob = new AbortController();
    const a = engine.sky(skyJob('2026-12-24T18:00:00Z'), live());
    const b = engine.sky(skyJob('2026-12-24T19:00:00Z'), waitingJob.signal);
    const c = engine.sky(skyJob('2026-12-24T20:00:00Z'), live());

    waitingJob.abort();
    await expect(b).rejects.toMatchObject({ name: 'AbortError' });
    worker.finish();
    await a;
    worker.finish();
    expect((await c).time).toBe('2026-12-24T20:00:00Z');
    expect(worker.latest().posted.map((task) => task.job.params)).toMatchObject([
      { time: '2026-12-24T18:00:00Z' },
      { time: '2026-12-24T20:00:00Z' },
    ]);
  });

  it('drops the answer to a job that is aborted while it runs, and goes on with the next', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const runningJob = new AbortController();
    const a = engine.sky(skyJob('2026-12-24T18:00:00Z'), runningJob.signal);
    const b = engine.sky(skyJob('2026-12-24T19:00:00Z'), live());

    runningJob.abort();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    // The worker cannot be interrupted: the next job waits for it.
    expect(worker.latest().posted).toHaveLength(1);
    worker.finish();
    expect(worker.latest().posted).toHaveLength(2);
    worker.finish();
    expect((await b).time).toBe('2026-12-24T19:00:00Z');
  });

  it('does not start a job whose call was aborted beforehand', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const controller = new AbortController();
    controller.abort();
    await expect(engine.sky(skyJob(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.opened()).toBe(0);
  });

  it('ignores an answer that belongs to no running job', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const sky = engine.sky(skyJob(), live());
    const stray: EngineOutcome = { kind: 'error', failure: { kind: 'failed', message: 'stray' } };
    worker.latest().answer({ id: 99, outcome: stray });
    worker.finish();
    expect((await sky).positions).toHaveLength(objects.length);
  });

  it('rejects with the failure the worker reports for a job', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const sky = engine.sky(skyJob('2050-06-01T12:00:00Z'), live());
    worker.finish();
    await expect(sky).rejects.toMatchObject({
      kind: 'invalid_input',
      problem: { code: 'calculation_input', reason: { code: 'year_range' } },
    });
  });

  it('rejects when the worker answers a different question', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const sky = engine.sky(skyJob(), live());
    const [task] = worker.latest().posted;
    worker.latest().answer({ id: task?.id ?? 0, outcome: runJob({ kind: 'passes', ...passesJob }) });
    await expect(sky).rejects.toMatchObject({
      kind: 'failed',
      problem: { code: 'calculation_failed', detail: 'answer of another kind (passes)' },
    });
  });

  it('when the worker fails: rejects the running job, closes the worker and opens a new one for the next', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    const a = engine.sky(skyJob('2026-12-24T18:00:00Z'), live());
    const b = engine.sky(skyJob('2026-12-24T19:00:00Z'), live());
    const broken = worker.latest();

    broken.fail('out of memory');
    await expect(a).rejects.toMatchObject({
      name: 'SkyDataError',
      kind: 'engine',
      problem: { code: 'engine_failed', detail: 'out of memory' },
    });
    expect(broken.closed).toBe(true);
    // The job that was waiting runs on a new worker.
    expect(worker.opened()).toBe(2);
    worker.finish();
    expect((await b).time).toBe('2026-12-24T19:00:00Z');
  });

  it('reports a worker that cannot be given a job, and tries anew for the next job', async () => {
    const worker = fakeWorker();
    const engine = createWorkerEngine(worker.open);
    worker.breakPosting('the job could not be cloned');
    await expect(engine.sky(skyJob(), live())).rejects.toMatchObject({
      kind: 'engine',
      problem: { code: 'engine_failed', detail: 'the job could not be cloned' },
    });

    worker.breakPosting(null);
    const sky = engine.sky(skyJob(), live());
    expect(worker.opened()).toBe(2);
    worker.finish();
    expect((await sky).positions).toHaveLength(objects.length);
  });

  it('reports a worker that cannot be opened', async () => {
    const engine = createWorkerEngine(() => {
      throw new Error('workers are not allowed here');
    });
    await expect(engine.sky(skyJob(), live())).rejects.toMatchObject({
      kind: 'engine',
      problem: { code: 'engine_failed', detail: 'workers are not allowed here' },
    });
  });
});

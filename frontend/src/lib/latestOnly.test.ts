import { describe, expect, it, vi } from 'vitest';
import { createLatestOnly } from './latestOnly';

/** A task whose promise the test settles. */
function manualTask() {
  let resolve: (value: string) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const signals: AbortSignal[] = [];
  const task = vi.fn((signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<string>((res, rej) => {
      resolve = res;
      reject = rej;
    });
  });
  return {
    task,
    signals,
    resolve: (value: string) => {
      resolve(value);
    },
    reject: (error: unknown) => {
      reject(error);
    },
  };
}
/** Lets the reactions to settled promises run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const onResult = vi.fn<(value: string) => void>();
  const onError = vi.fn<(error: unknown) => void>();
  return { latest: createLatestOnly(onResult, onError), onResult, onError };
}

describe('createLatestOnly', () => {
  it('runs a task at once when none is running, and delivers its value', async () => {
    const { latest, onResult } = setup();
    const a = manualTask();
    latest.run(a.task);
    expect(a.task).toHaveBeenCalledOnce();
    a.resolve('a');
    await settle();
    expect(onResult).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('lets the running task finish, then runs only the last of those asked for meanwhile', async () => {
    const { latest, onResult } = setup();
    const [a, b, c] = [manualTask(), manualTask(), manualTask()];
    latest.run(a.task);
    latest.run(b.task);
    latest.run(c.task);
    expect(b.task).not.toHaveBeenCalled();
    expect(c.task).not.toHaveBeenCalled();

    a.resolve('a');
    await settle();
    expect(b.task).not.toHaveBeenCalled();
    expect(c.task).toHaveBeenCalledOnce();
    expect(a.signals[0]?.aborted).toBe(false);
    c.resolve('c');
    await settle();
    expect(onResult.mock.calls).toEqual([['a'], ['c']]);
  });

  it('reports a failure and goes on with what was asked for meanwhile', async () => {
    const { latest, onResult, onError } = setup();
    const [a, b] = [manualTask(), manualTask()];
    latest.run(a.task);
    latest.run(b.task);
    const failure = new Error('no');
    a.reject(failure);
    await settle();
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    b.resolve('b');
    await settle();
    expect(onResult).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('reports a task that throws before it returns a promise, and goes on', async () => {
    const { latest, onResult, onError } = setup();
    const failure = new Error('at once');
    const b = manualTask();
    latest.run(() => {
      throw failure;
    });
    latest.run(b.task);
    await settle();
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(b.task).toHaveBeenCalledOnce();
    b.resolve('b');
    await settle();
    expect(onResult).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('on cancel: aborts the running task, forgets the waiting one and delivers neither', async () => {
    const { latest, onResult, onError } = setup();
    const [a, b] = [manualTask(), manualTask()];
    latest.run(a.task);
    latest.run(b.task);
    latest.cancel();
    expect(a.signals[0]?.aborted).toBe(true);

    a.resolve('late');
    await settle();
    a.reject(new Error('late'));
    await settle();
    expect(b.task).not.toHaveBeenCalled();
    expect(onResult).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('works again after a cancel', async () => {
    const { latest, onResult } = setup();
    const [a, b] = [manualTask(), manualTask()];
    latest.run(a.task);
    latest.cancel();
    latest.run(b.task);
    expect(b.task).toHaveBeenCalledOnce();
    a.resolve('stale');
    b.resolve('b');
    await settle();
    expect(onResult).toHaveBeenCalledExactlyOnceWith('b');
  });
});

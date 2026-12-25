import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkyDataError } from '../skyData/skyData';
import { useAction } from './useAction';

interface Call {
  arg: string;
  signal: AbortSignal;
  resolve: (value: number) => void;
  reject: (reason: unknown) => void;
}

function manualAction() {
  const calls: Call[] = [];
  const perform = (arg: string, signal: AbortSignal) =>
    new Promise<number>((resolve, reject) => {
      calls.push({ arg, signal, resolve, reject });
    });
  const call = (index: number): Call => {
    const found = calls[index];
    if (!found) throw new Error(`action was not run ${index + 1} times`);
    return found;
  };
  return { perform, call };
}

describe('useAction', () => {
  it('runs on demand and reports success to state and callback', async () => {
    const { perform, call } = manualAction();
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useAction(perform));
    expect(result.current.state).toEqual({ status: 'idle' });

    act(() => {
      result.current.run('m31', onSuccess);
    });
    expect(result.current.state).toEqual({ status: 'pending' });
    expect(call(0).arg).toBe('m31');

    act(() => {
      call(0).resolve(42);
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 42 });
    });
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith(42);
  });

  it('reports errors with their kind', async () => {
    const { perform, call } = manualAction();
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useAction(perform));
    act(() => {
      result.current.run('zzz', onSuccess);
    });
    act(() => {
      call(0).reject(new SkyDataError('not_found', { code: 'object_not_found', id: 'x' }));
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });
    expect(result.current.state).toMatchObject({
      error: { kind: 'not_found', problem: { code: 'object_not_found', id: 'x' } },
    });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('reports an abort error of a run it did not abort itself, instead of staying pending forever', async () => {
    const { perform, call } = manualAction();
    const { result } = renderHook(() => useAction(perform));
    act(() => {
      result.current.run('a');
    });
    act(() => {
      call(0).reject(new DOMException('aborted elsewhere', 'AbortError'));
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });
    expect(call(0).signal.aborted).toBe(false);
    expect(result.current.state).toMatchObject({ error: { kind: 'failed' } });
  });

  it('lets only the latest run report', async () => {
    const { perform, call } = manualAction();
    const first = vi.fn();
    const second = vi.fn();
    const { result } = renderHook(() => useAction(perform));
    act(() => {
      result.current.run('a', first);
    });
    act(() => {
      result.current.run('b', second);
    });
    expect(call(0).signal.aborted).toBe(true);

    act(() => {
      call(0).resolve(1);
      call(1).resolve(2);
    });
    await waitFor(() => {
      expect(result.current.state).toEqual({ status: 'success', data: 2 });
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('aborts on reset and on unmount', () => {
    const { perform, call } = manualAction();
    const { result, unmount } = renderHook(() => useAction(perform));
    act(() => {
      result.current.run('a');
    });
    act(() => {
      result.current.reset();
    });
    expect(call(0).signal.aborted).toBe(true);
    expect(result.current.state).toEqual({ status: 'idle' });

    act(() => {
      result.current.run('b');
    });
    unmount();
    expect(call(1).signal.aborted).toBe(true);
  });
});

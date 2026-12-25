import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkyDataError } from '../skyData/skyData';
import { useDeletions } from './useDeletions';

/** Deletions that are settled by hand. */
function manualDeletions() {
  const runs = new Map<string, { resolve: () => void; reject: (reason: unknown) => void }>();
  const perform = vi.fn(
    (id: string) =>
      new Promise<void>((resolve, reject) => {
        runs.set(id, { resolve, reject });
      }),
  );
  const settle = async (id: string, reason?: unknown) => {
    await act(async () => {
      if (reason === undefined) runs.get(id)?.resolve();
      else runs.get(id)?.reject(reason);
      await Promise.resolve();
    });
  };
  return { perform, settle };
}

describe('useDeletions', () => {
  it('follows several deletions side by side and reports each when it is done', async () => {
    const { perform, settle } = manualDeletions();
    const onDeleted = vi.fn();
    const { result } = renderHook(() => useDeletions(perform, onDeleted));
    act(() => {
      result.current.begin('a');
    });
    act(() => {
      result.current.begin('b');
    });
    expect([result.current.of('a'), result.current.of('b')]).toEqual([{ status: 'pending' }, { status: 'pending' }]);

    await settle('a');
    expect(onDeleted).toHaveBeenCalledExactlyOnceWith('a');
    expect([result.current.of('a'), result.current.of('b')]).toEqual([undefined, { status: 'pending' }]);
    await settle('b');
    expect(onDeleted).toHaveBeenLastCalledWith('b');
  });

  it('does not begin a deletion that is under way again', () => {
    const { perform } = manualDeletions();
    const { result } = renderHook(() => useDeletions(perform, vi.fn()));
    act(() => {
      result.current.begin('a');
    });
    act(() => {
      result.current.begin('a');
    });
    expect(perform).toHaveBeenCalledOnce();
  });

  it('keeps a failure until the deletion is tried again', async () => {
    const { perform, settle } = manualDeletions();
    const onDeleted = vi.fn();
    const { result } = renderHook(() => useDeletions(perform, onDeleted));
    act(() => {
      result.current.begin('a');
    });
    await settle('a', new SkyDataError('storage', { code: 'storage_refused', detail: null }));
    expect(result.current.of('a')).toMatchObject({ status: 'error', error: { kind: 'storage' } });
    expect(onDeleted).not.toHaveBeenCalled();

    act(() => {
      result.current.begin('a');
    });
    expect(result.current.of('a')).toEqual({ status: 'pending' });
    await settle('a');
    expect(result.current.of('a')).toBeUndefined();
    expect(onDeleted).toHaveBeenCalledExactlyOnceWith('a');
  });
});

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkyDataError } from '../skyData/skyData';
import { useQuery as useQueryFor } from './useQuery';

/** The query with what it returns as flat values: the data, whose it is, and the error. */
function useQuery(key: string | null, settings: string, fetcher: (signal: AbortSignal) => Promise<string>) {
  const { answer, failure, loading, reload } = useQueryFor(key, settings, fetcher);
  return {
    data: answer?.data,
    dataOf: answer?.settings,
    error: failure?.error,
    errorOf: failure?.settings,
    loading,
    reload,
  };
}

interface Deferred {
  signal: AbortSignal;
  resolve: (value: string) => void;
  reject: (reason: unknown) => void;
}

/** A fetcher whose calls are settled by hand, so the order of the answers is under the test's control. */
function manualFetcher() {
  const calls: Deferred[] = [];
  const fetcher = vi.fn(
    (signal: AbortSignal) =>
      new Promise<string>((resolve, reject) => {
        calls.push({ signal, resolve, reject });
      }),
  );
  const call = (index: number): Deferred => {
    const found = calls[index];
    if (!found) throw new Error(`fetcher was not called ${index + 1} times`);
    return found;
  };
  return { fetcher, call };
}

describe('useQuery', () => {
  it('goes from loading to data', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    expect(result.current).toMatchObject({ loading: true, data: undefined, error: undefined });

    act(() => {
      call(0).resolve('first');
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.data).toBe('first');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('reports failures as SkyDataError', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    act(() => {
      call(0).reject(new SkyDataError('invalid_input', { code: 'latitude_range' }));
    });
    await waitFor(() => {
      expect(result.current.error?.problem).toEqual({ code: 'latitude_range' });
    });
    expect(result.current).toMatchObject({ loading: false, data: undefined });
    expect(result.current.error?.kind).toBe('invalid_input');
  });

  it('wraps unexpected rejections', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    act(() => {
      call(0).reject(new Error('boom'));
    });
    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(SkyDataError);
    });
    expect(result.current.error?.problem).toEqual({ code: 'unexpected', detail: 'boom' });
  });

  it('reports an abort error of a run it did not abort itself, instead of loading forever', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    act(() => {
      call(0).reject(new DOMException('aborted elsewhere', 'AbortError'));
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(call(0).signal.aborted).toBe(false);
    expect(result.current.error?.kind).toBe('failed');
  });

  it('aborts the previous run when the key changes and ignores its late answer', async () => {
    const { fetcher, call } = manualFetcher();
    const { result, rerender } = renderHook(({ k }: { k: string }) => useQuery(k, 'scope', fetcher), {
      initialProps: { k: 'a' },
    });
    rerender({ k: 'b' });
    expect(call(0).signal.aborted).toBe(true);
    expect(call(1).signal.aborted).toBe(false);

    act(() => {
      call(1).resolve('answer for b');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('answer for b');
    });
    // The superseded run answers last; it must not overwrite the current data.
    act(() => {
      call(0).resolve('late answer for a');
    });
    await Promise.resolve();
    expect(result.current.data).toBe('answer for b');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps showing the previous data while the next key loads', async () => {
    const { fetcher, call } = manualFetcher();
    const { result, rerender } = renderHook(({ k }: { k: string }) => useQuery(k, 'scope', fetcher), {
      initialProps: { k: 'a' },
    });
    act(() => {
      call(0).resolve('first');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('first');
    });
    rerender({ k: 'b' });
    expect(result.current).toMatchObject({ loading: true, data: 'first', error: undefined });
  });

  it('keeps the last good data when a refresh fails, and the error until a refresh succeeds', async () => {
    const { fetcher, call } = manualFetcher();
    const { result, rerender } = renderHook(({ k }: { k: string }) => useQuery(k, 'site-a', fetcher), {
      initialProps: { k: 'site-a@18:00' },
    });
    act(() => {
      call(0).resolve('sky at 18:00');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('sky at 18:00');
    });
    rerender({ k: 'site-a@18:01' });
    expect(result.current).toMatchObject({ data: 'sky at 18:00', loading: true, error: undefined });
    act(() => {
      call(1).reject(new SkyDataError('engine', { code: 'engine_failed', detail: 'the worker stopped' }));
    });
    await waitFor(() => {
      expect(result.current.error?.kind).toBe('engine');
    });
    expect(result.current).toMatchObject({ data: 'sky at 18:00', loading: false });

    // Nothing changes while the next refresh runs; it succeeds: fresh data, no error.
    rerender({ k: 'site-a@18:02' });
    expect(result.current).toMatchObject({ data: 'sky at 18:00', loading: true });
    expect(result.current.error?.kind).toBe('engine');
    act(() => {
      call(2).resolve('sky at 18:02');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('sky at 18:02');
    });
    expect(result.current).toMatchObject({ error: undefined, loading: false });
  });

  it('keeps the data when a reload of the same key fails', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    act(() => {
      call(0).resolve('first');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('first');
    });
    act(() => {
      result.current.reload();
    });
    act(() => {
      call(1).reject(new SkyDataError('engine', { code: 'engine_failed', detail: null }));
    });
    await waitFor(() => {
      expect(result.current.error?.kind).toBe('engine');
    });
    expect(result.current.data).toBe('first');
  });

  it('says which settings the data and the error belong to: those of the question, not the current ones', async () => {
    const { fetcher, call } = manualFetcher();
    const { result, rerender } = renderHook(({ site }: { site: string }) => useQuery(`${site}@18:00`, site, fetcher), {
      initialProps: { site: 'broechem' },
    });
    act(() => {
      call(0).resolve('sky over Broechem');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('sky over Broechem');
    });

    rerender({ site: 'brussels' });
    expect(result.current).toMatchObject({ data: 'sky over Broechem', dataOf: 'broechem', loading: true });
    act(() => {
      call(1).reject(new SkyDataError('invalid_input', { code: 'latitude_range' }));
    });
    await waitFor(() => {
      expect(result.current.error?.kind).toBe('invalid_input');
    });
    expect(result.current).toMatchObject({ dataOf: 'broechem', errorOf: 'brussels' });

    rerender({ site: 'antwerp' });
    expect(result.current).toMatchObject({ dataOf: 'broechem', errorOf: 'brussels', loading: true });
    act(() => {
      call(2).resolve('sky over Antwerp');
    });
    await waitFor(() => {
      expect(result.current).toMatchObject({ data: 'sky over Antwerp', dataOf: 'antwerp', error: undefined });
    });
  });

  it('does not stack runs: every superseded run is aborted', () => {
    const { fetcher, call } = manualFetcher();
    const { rerender } = renderHook(({ k }: { k: string }) => useQuery(k, 'scope', fetcher), {
      initialProps: { k: '1' },
    });
    for (const k of ['2', '3', '4']) rerender({ k });
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect([0, 1, 2, 3].map((i) => call(i).signal.aborted)).toEqual([true, true, true, false]);
  });

  it('aborts on unmount and ignores aborted rejections', async () => {
    const { fetcher, call } = manualFetcher();
    const { result, unmount } = renderHook(() => useQuery('a', 'scope', fetcher));
    unmount();
    expect(call(0).signal.aborted).toBe(true);
    call(0).reject(new DOMException('aborted', 'AbortError'));
    await Promise.resolve();
    expect(result.current.error).toBeUndefined();
  });

  it('retries the same key on reload, keeping the error until it succeeds', async () => {
    const { fetcher, call } = manualFetcher();
    const { result } = renderHook(() => useQuery('a', 'scope', fetcher));
    act(() => {
      call(0).reject(new SkyDataError('engine', { code: 'engine_failed', detail: null }));
    });
    await waitFor(() => {
      expect(result.current.error?.kind).toBe('engine');
    });

    act(() => {
      result.current.reload();
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.error?.kind).toBe('engine');
    act(() => {
      call(1).resolve('back');
    });
    await waitFor(() => {
      expect(result.current.data).toBe('back');
    });
    expect(result.current.error).toBeUndefined();
  });

  it('does nothing while the key is null', () => {
    const { fetcher } = manualFetcher();
    const initialProps: { k: string | null } = { k: null };
    const { result, rerender } = renderHook(({ k }: { k: string | null }) => useQuery(k, 'scope', fetcher), {
      initialProps,
    });
    expect(result.current).toMatchObject({ loading: false, data: undefined, error: undefined });
    expect(fetcher).not.toHaveBeenCalled();
    rerender({ k: 'a' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

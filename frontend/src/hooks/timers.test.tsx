import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';
import { useNow } from './useNow';

const MINUTE = 60_000;
const clock = (): Date => new Date();

function setVisibility(state: 'visible' | 'hidden'): void {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T18:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useNow', () => {
  it('starts at the clock time and advances once per interval', () => {
    const { result } = renderHook(() => useNow(MINUTE, clock));
    expect(result.current.toISOString()).toBe('2026-12-24T18:00:00.000Z');

    act(() => {
      vi.advanceTimersByTime(MINUTE - 1);
    });
    expect(result.current.toISOString()).toBe('2026-12-24T18:00:00.000Z');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.toISOString()).toBe('2026-12-24T18:01:00.000Z');
  });

  it('pauses while the tab is hidden and catches up at once when it is shown again', () => {
    const { result } = renderHook(() => useNow(MINUTE, clock));
    act(() => {
      setVisibility('hidden');
    });
    act(() => {
      vi.advanceTimersByTime(10 * MINUTE + 5_000);
    });
    expect(result.current.toISOString()).toBe('2026-12-24T18:00:00.000Z');

    act(() => {
      setVisibility('visible');
    });
    expect(result.current.toISOString()).toBe('2026-12-24T18:10:05.000Z');
  });

  it('does not tick early when the tab is only briefly hidden', () => {
    const { result } = renderHook(() => useNow(MINUTE, clock));
    act(() => {
      setVisibility('hidden');
      vi.advanceTimersByTime(10_000);
      setVisibility('visible');
    });
    expect(result.current.toISOString()).toBe('2026-12-24T18:00:00.000Z');
  });

  it('stops its timer and listener on unmount', () => {
    const { unmount } = renderHook(() => useNow(MINUTE, clock));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('useDebouncedValue', () => {
  it('only passes on a value once it has been stable for the delay', () => {
    const { result, rerender } = renderHook(({ v }: { v: number }) => useDebouncedValue(v, 250), {
      initialProps: { v: 20 },
    });
    rerender({ v: 21 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ v: 30 });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe(20);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(30);
  });
});

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlaybackController } from '../lib/playbackController';
import { manualFrames } from '../test/frames';
import {
  browserFrames,
  browserPrefersReducedMotion,
  usePauseWhenHidden,
  usePlaybackValue,
  useSettledOffset,
} from './usePlayback';

const MS_PER_HOUR = 3_600_000;
const QUIET_MS = 250;

function setup() {
  const frames = manualFrames();
  const controller = createPlaybackController({
    scheduler: frames.scheduler,
    windowMs: 24 * MS_PER_HOUR,
    prefersReducedMotion: () => false,
  });
  return { frames, controller };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('usePlaybackValue', () => {
  it('renders again only when the selected value changes', () => {
    const { controller } = setup();
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return usePlaybackValue(controller, (snapshot) => snapshot.playing);
    });
    expect(result.current).toBe(false);
    const before = renders;

    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: MS_PER_HOUR });
      controller.dispatch({ type: 'setSpeed', speedId: '6h' });
    });
    expect(renders).toBe(before);

    act(() => {
      controller.dispatch({ type: 'play' });
    });
    expect(result.current).toBe(true);
    expect(renders).toBe(before + 1);
  });
});

describe('useSettledOffset', () => {
  it('passes on where a series of seeks ends, once, after the quiet time', () => {
    vi.useFakeTimers();
    const { controller } = setup();
    const seen: number[] = [];
    const { result } = renderHook(() => {
      const settled = useSettledOffset(controller, QUIET_MS);
      seen.push(settled);
      return settled;
    });
    for (const hours of [1, 2, 3]) {
      act(() => {
        controller.dispatch({ type: 'seek', offsetMs: hours * MS_PER_HOUR });
        vi.advanceTimersByTime(QUIET_MS - 1);
      });
    }
    expect(result.current).toBe(0);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(3 * MS_PER_HOUR);
    expect([...new Set(seen)]).toEqual([0, 3 * MS_PER_HOUR]);
  });

  it('stands still while playing and follows on pause', () => {
    vi.useFakeTimers();
    const { controller, frames } = setup();
    const { result } = renderHook(() => useSettledOffset(controller, QUIET_MS));
    act(() => {
      controller.dispatch({ type: 'setSpeed', speedId: '1h' });
      controller.dispatch({ type: 'play' });
      frames.tick(0);
      frames.tick(200);
      frames.tick(200);
      vi.advanceTimersByTime(10 * QUIET_MS);
    });
    expect(result.current).toBe(0);
    act(() => {
      controller.dispatch({ type: 'pause' });
      vi.advanceTimersByTime(QUIET_MS);
    });
    expect(result.current).toBe(0.4 * MS_PER_HOUR);
  });

  it('passes a return to the start on at once', () => {
    vi.useFakeTimers();
    const { controller } = setup();
    const { result } = renderHook(() => useSettledOffset(controller, QUIET_MS));
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: MS_PER_HOUR });
      vi.advanceTimersByTime(QUIET_MS);
    });
    expect(result.current).toBe(MS_PER_HOUR);
    act(() => {
      controller.dispatch({ type: 'setWindow', windowMs: 48 * MS_PER_HOUR });
    });
    expect(result.current).toBe(0);
  });

  it('drops a pending value when it is unmounted', () => {
    vi.useFakeTimers();
    const { controller } = setup();
    const { unmount } = renderHook(() => useSettledOffset(controller, QUIET_MS));
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: MS_PER_HOUR });
    });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('usePauseWhenHidden', () => {
  it('pauses when the page is hidden and leaves starting again to the user', () => {
    const { controller, frames } = setup();
    renderHook(() => {
      usePauseWhenHidden(controller);
    });
    act(() => {
      controller.dispatch({ type: 'play' });
    });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(controller.getSnapshot().playing).toBe(false);
    expect(frames.waiting()).toBe(0);

    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(controller.getSnapshot().playing).toBe(false);
  });

  it('ends the animation when the page that shows it goes away', () => {
    const { controller, frames } = setup();
    const { unmount } = renderHook(() => {
      usePauseWhenHidden(controller);
    });
    act(() => {
      controller.dispatch({ type: 'play' });
    });
    expect(frames.waiting()).toBe(1);
    unmount();
    expect(frames.waiting()).toBe(0);
  });
});

describe('browserFrames', () => {
  it("asks the browser for frames and cancels them by the browser's handle", () => {
    const request = vi.fn<(callback: FrameRequestCallback) => number>(() => 7);
    const cancel = vi.fn<(handle: number) => void>();
    vi.stubGlobal('requestAnimationFrame', request);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const callback = vi.fn();
    expect(browserFrames.request(callback)).toBe(7);
    expect(request).toHaveBeenCalledExactlyOnceWith(callback);
    browserFrames.cancel(7);
    expect(cancel).toHaveBeenCalledExactlyOnceWith(7);
  });
});

describe('browserPrefersReducedMotion', () => {
  it.each([true, false])('reports the setting of the system (%s)', (matches) => {
    const matchMedia = vi.fn<(query: string) => Pick<MediaQueryList, 'matches'>>(() => ({ matches }));
    vi.stubGlobal('matchMedia', matchMedia);
    expect(browserPrefersReducedMotion()).toBe(matches);
    expect(matchMedia).toHaveBeenCalledExactlyOnceWith('(prefers-reduced-motion: reduce)');
  });
});

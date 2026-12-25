import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FrameScheduler, PlaybackController, PlaybackSnapshot } from '../lib/playbackController';

/** The browser's animation frames. */
export const browserFrames: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => {
    cancelAnimationFrame(handle);
  },
};

/** Whether the user has asked the system for reduced motion. */
export function browserPrefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * One value of the playback, kept up to date. `select` must return a primitive: the component
 * renders again only when that value changes, which for the animated time is every frame and
 * for `playing` only on play and pause.
 */
export function usePlaybackValue<T extends string | number | boolean>(
  controller: PlaybackController,
  select: (snapshot: PlaybackSnapshot) => T,
): T {
  return useSyncExternalStore(controller.subscribe, () => select(controller.getSnapshot()));
}

/**
 * The animated time at which the playback rests (`settledOffsetMs`), once it has rested there
 * for `quietMs`: dragging the scrubber gives one value at the end, not one per pixel. A return
 * to the start is passed on at once, so that a new plan never meets the offset of the old one.
 */
export function useSettledOffset(controller: PlaybackController, quietMs: number): number {
  const [settled, setSettled] = useState(() => controller.getSnapshot().settledOffsetMs);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const follow = () => {
      clearTimeout(timer);
      const { settledOffsetMs } = controller.getSnapshot();
      if (settledOffsetMs === 0) {
        setSettled(0);
        return;
      }
      timer = setTimeout(() => {
        setSettled(settledOffsetMs);
      }, quietMs);
    };
    const unsubscribe = controller.subscribe(follow);
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [controller, quietMs]);

  return settled;
}

/** Pauses the playback when the page is hidden; the user starts it again on return. */
export function usePauseWhenHidden(controller: PlaybackController): void {
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') controller.dispatch({ type: 'pause' });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      // Leaving the page for good ends the animation frames as well.
      controller.dispatch({ type: 'pause' });
    };
  }, [controller]);
}

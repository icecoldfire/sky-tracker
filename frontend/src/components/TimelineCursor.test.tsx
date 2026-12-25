import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createPlaybackController } from '../lib/playbackController';
import { manualFrames } from '../test/frames';
import { TimelineCursor } from './TimelineCursor';

const MS_PER_HOUR = 3_600_000;

function renderCursor(windowMs = 24 * MS_PER_HOUR) {
  const frames = manualFrames();
  const controller = createPlaybackController({
    scheduler: frames.scheduler,
    windowMs,
    prefersReducedMotion: () => false,
  });
  render(<TimelineCursor controller={controller} />);
  return { controller, frames };
}
const cursor = () => screen.queryByTestId('timeline-cursor');

describe('TimelineCursor', () => {
  it('is not drawn while the animation rests at the start', () => {
    renderCursor();
    expect(cursor()).toBeNull();
  });

  it('stands where the animated time is in the window', () => {
    const { controller } = renderCursor();
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: 6 * MS_PER_HOUR });
    });
    expect(cursor()?.style.left).toBe('25%');
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: 24 * MS_PER_HOUR });
    });
    expect(cursor()?.style.left).toBe('100%');
  });

  it('is drawn from the first moment of playing, and moves with the frames', () => {
    const { controller, frames } = renderCursor();
    act(() => {
      controller.dispatch({ type: 'setSpeed', speedId: '6h' });
      controller.dispatch({ type: 'play' });
    });
    expect(cursor()?.style.left).toBe('0%');
    act(() => {
      frames.tick(0);
    });
    act(() => {
      frames.tick(200);
    });
    // 0.2 s at six hours a second is 1.2 h of 24.
    expect(Number.parseFloat(cursor()?.style.left ?? '')).toBeCloseTo(5, 5);
  });

  it('goes away when the playback returns to the start, and for a window without length', () => {
    const { controller } = renderCursor();
    act(() => {
      controller.dispatch({ type: 'seek', offsetMs: MS_PER_HOUR });
    });
    expect(cursor()).not.toBeNull();
    act(() => {
      controller.dispatch({ type: 'toStart' });
    });
    expect(cursor()).toBeNull();
    act(() => {
      controller.dispatch({ type: 'setWindow', windowMs: 0 });
      controller.dispatch({ type: 'play' });
    });
    expect(cursor()).toBeNull();
  });
});

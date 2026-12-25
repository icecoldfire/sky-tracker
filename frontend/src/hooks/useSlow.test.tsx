import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SLOW_CALCULATION_MS } from '../lib/settings';
import { useSlow } from './useSlow';

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useSlow', () => {
  it('says nothing before the threshold, and stops at once when the work is done', () => {
    const { result, rerender } = renderHook(useSlow, { initialProps: true });
    pass(SLOW_CALCULATION_MS - 1);
    expect(result.current).toBe(false);
    pass(1);
    expect(result.current).toBe(true);
    rerender(false);
    expect(result.current).toBe(false);
  });

  it('starts anew for the next piece of work', () => {
    const { result, rerender } = renderHook(useSlow, { initialProps: true });
    pass(SLOW_CALCULATION_MS);
    rerender(false);
    rerender(true);
    expect(result.current).toBe(false);
    pass(SLOW_CALCULATION_MS - 1);
    expect(result.current).toBe(false);
  });
});

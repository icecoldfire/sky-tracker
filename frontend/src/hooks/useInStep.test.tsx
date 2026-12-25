import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useInStep } from './useInStep';

describe('useInStep', () => {
  it('hands out what several calculations found together, once none is under way', () => {
    const initialProps = { latest: { sky: 'old sky', passes: 'old passes' }, settled: true };
    const { result, rerender } = renderHook(({ latest, settled }) => useInStep(latest, settled), { initialProps });
    rerender({ latest: { sky: 'new sky', passes: 'old passes' }, settled: false });
    expect(result.current).toEqual({ sky: 'old sky', passes: 'old passes' });
    rerender({ latest: { sky: 'new sky', passes: 'new passes' }, settled: true });
    expect(result.current).toEqual({ sky: 'new sky', passes: 'new passes' });
  });
});

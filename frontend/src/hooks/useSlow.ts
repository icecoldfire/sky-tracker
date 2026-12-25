import { useEffect, useState } from 'react';
import { SLOW_CALCULATION_MS } from '../lib/settings';

/**
 * Whether `working` has been true for so long, without a break, that the user should be told.
 * Almost every calculation is done before that.
 */
export function useSlow(working: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => {
      setSlow(true);
    }, SLOW_CALCULATION_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [working]);
  return working && slow;
}

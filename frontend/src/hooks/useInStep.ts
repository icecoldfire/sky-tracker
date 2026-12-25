import { useState } from 'react';

/**
 * `latest` as it was when it was last `settled`. What several calculations found is handed out
 * together once none of them is under way, so that the parts of the page change in one step.
 * The values in `latest` are compared by identity.
 */
export function useInStep<T extends Readonly<Record<string, unknown>>>(latest: T, settled: boolean): T {
  const [shown, setShown] = useState(latest);
  if (!settled || Object.entries(latest).every(([name, value]) => Object.is(value, shown[name]))) return shown;
  setShown(latest);
  return latest;
}

import { createContext, useContext } from 'react';
import type { SkyData } from './skyData';

/**
 * Carries the `SkyData` implementation to the components that need it. There is deliberately no
 * default: whoever renders the app (main.tsx, a test) decides which implementation it talks to.
 */
export const SkyDataContext = createContext<SkyData | null>(null);

export function useSkyData(): SkyData {
  const skyData = useContext(SkyDataContext);
  if (skyData === null) throw new Error('No SkyData implementation was provided (wrap the tree in SkyDataContext).');
  return skyData;
}

import { useEffect, useState } from 'react';

/**
 * Tracks the content width of an element so charts can be laid out in real pixels.
 * Returns a callback ref (so it also works for elements that mount later) and the width;
 * `fallback` is used until the first measurement and where ResizeObserver is unavailable.
 */
export function useElementWidth(fallback: number): [(element: HTMLElement | null) => void, number] {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (measured !== undefined && measured > 0) setWidth(Math.round(measured));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);

  return [setElement, width];
}

// jsdom has no object URLs (URL.createObjectURL); this gives a test its own for as long as it runs.
import { onTestFinished } from 'vitest';

const METHODS = ['createObjectURL', 'revokeObjectURL'] as const;

interface ObjectUrls {
  /** The blobs object URLs were made for, in order. */
  created: Blob[];
  /** The URLs that were revoked, in order. */
  revoked: string[];
}

/** Installs object URLs of the form `blob:test/<n>` until the current test finishes. */
export function stubObjectUrls(): ObjectUrls {
  const before = METHODS.map((name) => [name, Object.getOwnPropertyDescriptor(URL, name)] as const);
  const created: Blob[] = [];
  const revoked: string[] = [];
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (blob: Blob) => `blob:test/${created.push(blob)}`,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: (url: string) => {
      revoked.push(url);
    },
  });
  onTestFinished(() => {
    for (const [name, descriptor] of before) {
      if (descriptor === undefined) Reflect.deleteProperty(URL, name);
      else Object.defineProperty(URL, name, descriptor);
    }
  });
  return { created, revoked };
}

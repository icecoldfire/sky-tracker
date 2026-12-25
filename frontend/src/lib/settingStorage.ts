// Reading and writing the user's settings in localStorage, where the browser allows it.

import { messageOfThrown } from './thrown';

/** Whether the browser keeps a setting as it is now; `detail` is what it said when it refused, if anything. */
export type SaveResult = { readonly saved: true } | { readonly saved: false; readonly detail: string | null };

export const SAVED: SaveResult = { saved: true };

/** The stored text of the setting `key`, or null when there is none or the storage is blocked. */
export function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Stores the setting, or removes it for null. Never throws: where the storage is full or blocked
 * the result says so, and the setting lives for this page load only.
 */
export function writeSetting(key: string, value: string | null): SaveResult {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return SAVED;
  } catch (e) {
    return { saved: false, detail: messageOfThrown(e) };
  }
}

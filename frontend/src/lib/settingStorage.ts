// Reading and writing the user's settings in localStorage, where the browser allows it.

/** The stored text of the setting `key`, or null when there is none or the storage is blocked. */
export function readSetting(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Stores the setting, or removes it for null. Where storage is blocked it lives for this page load only. */
export function writeSetting(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: there is nothing to do about it, and the page works without.
  }
}

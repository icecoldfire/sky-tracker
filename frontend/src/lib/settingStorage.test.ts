import { describe, expect, it, vi } from 'vitest';
import { readSetting, writeSetting } from './settingStorage';

describe('readSetting', () => {
  it('returns what is stored under the key, or null', () => {
    expect(readSetting('k')).toBeNull();
    localStorage.setItem('k', 'value');
    expect(readSetting('k')).toBe('value');
  });

  it('returns null when the storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(readSetting('k')).toBeNull();
  });
});

describe('writeSetting', () => {
  it('stores a value and removes it for null', () => {
    expect(writeSetting('k', 'v')).toEqual({ saved: true });
    expect(localStorage.getItem('k')).toBe('v');
    expect(writeSetting('k', null)).toEqual({ saved: true });
    expect(localStorage.getItem('k')).toBeNull();
  });

  it('says that the setting was not saved when the storage is full, and what the browser said', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(writeSetting('k', 'v')).toEqual({ saved: false, detail: 'full' });
  });

  it('says so when a setting cannot be removed, also when the browser gives no reason', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('', 'SecurityError');
    });
    expect(writeSetting('k', null)).toEqual({ saved: false, detail: null });
  });
});

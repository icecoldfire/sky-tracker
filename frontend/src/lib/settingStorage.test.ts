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
    writeSetting('k', 'v');
    expect(localStorage.getItem('k')).toBe('v');
    writeSetting('k', null);
    expect(localStorage.getItem('k')).toBeNull();
  });

  it('does not throw when the storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => {
      writeSetting('k', 'v');
    }).not.toThrow();
  });
});

import { describe, expect, it, vi } from 'vitest';
import { stubObjectUrls } from '../test/objectUrls';
import { saveTextFile } from './download';

describe('saveTextFile', () => {
  it('clicks a temporary download link to the text and cleans up after itself', async () => {
    const urls = stubObjectUrls();
    const clicks: Array<{ href: string; download: string; attached: boolean }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.href, download: this.download, attached: this.isConnected });
    });

    saveTextFile('objects.json', '{"a":1}', 'application/json');

    expect(clicks).toEqual([{ href: 'blob:test/1', download: 'objects.json', attached: true }]);
    expect(urls.created).toHaveLength(1);
    expect(urls.created[0]?.type).toBe('application/json');
    expect(await urls.created[0]?.text()).toBe('{"a":1}');
    expect(urls.revoked).toEqual(['blob:test/1']);
    expect(document.querySelector('a')).toBeNull();
  });

  it('cleans up even when the click fails', () => {
    const urls = stubObjectUrls();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => {
      saveTextFile('objects.json', 'x', 'text/plain');
    }).toThrow('blocked');
    expect(urls.revoked).toEqual(['blob:test/1']);
    expect(document.querySelector('a')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { messageOfThrown } from './thrown';

describe('messageOfThrown', () => {
  it('gives the message of an error, of whatever class', () => {
    expect(messageOfThrown(new Error('boom'))).toBe('boom');
    expect(messageOfThrown(new DOMException('full', 'QuotaExceededError'))).toBe('full');
    expect(messageOfThrown({ message: 'from elsewhere' })).toBe('from elsewhere');
  });

  it.each([null, undefined, 'text', 3, {}, { message: 3 }, new Error('')])('gives null for %o', (thrown) => {
    expect(messageOfThrown(thrown)).toBeNull();
  });
});

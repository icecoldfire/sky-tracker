import { describe, expect, it } from 'vitest';
import { fill, fragmentsOf, marksIn, placeholdersIn } from './template';

describe('the notation of the messages', () => {
  it('finds placeholders and marks, each name once and sorted', () => {
    const text = '<b>{to}</b> after <a>{from}</a>, {from}';
    expect(placeholdersIn(text)).toEqual(['from', 'to']);
    expect(marksIn(text)).toEqual(['a', 'b']);
    expect(placeholdersIn('nothing here')).toEqual([]);
    expect(marksIn('less <1m than')).toEqual([]);
  });

  it('fills in every occurrence and leaves what a value looks like alone', () => {
    expect(fill('{a}-{b}-{a}', (name) => (name === 'a' ? '{b}' : '$&'))).toBe('{b}-$&-{b}');
  });

  it('cuts a text up at its marks, in order', () => {
    expect(fragmentsOf('rises <rise>{rise}</rise>, sets <set>{set}</set>')).toEqual([
      { mark: null, text: 'rises ' },
      { mark: 'rise', text: '{rise}' },
      { mark: null, text: ', sets ' },
      { mark: 'set', text: '{set}' },
    ]);
    expect(fragmentsOf('<all>of it</all>')).toEqual([{ mark: 'all', text: 'of it' }]);
    expect(fragmentsOf('plain')).toEqual([{ mark: null, text: 'plain' }]);
  });
});

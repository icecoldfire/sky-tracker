import { describe, expect, it } from 'vitest';
import { parseDecimal } from './decimal';

describe('parseDecimal', () => {
  it.each([
    ['4.5814', 4.5814],
    ['4,5814', 4.5814],
    [' 62 ', 62],
    ['+58,8', 58.8],
    ['-0,5', -0.5],
    ['\u22124.5', -4.5],
    ['.5', 0.5],
    [',5', 0.5],
    ['5,', 5],
  ])('reads %j with a point or a comma', (text, value) => {
    expect(parseDecimal(text)).toBe(value);
  });

  it.each(['', ' ', '-', ',', '1.234,5', '1,234,567', '1 000', '1e3', '0x10', 'Infinity', '12 m'])(
    'refuses %j',
    (text) => {
      expect(parseDecimal(text)).toBeNull();
    },
  );
});

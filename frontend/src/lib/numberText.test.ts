import { describe, expect, it } from 'vitest';
import { numberText } from './numberText';

describe('numberText', () => {
  it.each([
    ['en-GB', '\u22121,234.5'],
    ['nl-BE', '\u22121.234,5'],
    // Swedish has the real minus sign of itself; Hebrew has a direction mark before it.
    ['sv-SE', '\u22121\u00a0234,5'],
    ['he-IL', '\u200e\u22121,234.5'],
  ])('writes a negative number in %s with a minus sign', (locale, text) => {
    expect(numberText(new Intl.NumberFormat(locale), -1234.5)).toBe(text);
  });

  it('leaves other signs alone', () => {
    expect(numberText(new Intl.NumberFormat('en-GB', { signDisplay: 'exceptZero' }), 3)).toBe('+3');
    expect(
      numberText(new Intl.NumberFormat('en-GB', { style: 'unit', unit: 'kilometer-per-hour', unitDisplay: 'long' }), 3),
    ).toBe('3 kilometres per hour');
  });
});

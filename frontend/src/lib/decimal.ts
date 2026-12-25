// Numbers as people type them: with a decimal point or a decimal comma, whatever the language of
// the page, since a Dutch-speaking user may type either. Digit grouping and exponents are not
// accepted: "1.234" is one and a bit, never a thousand.

const DECIMAL = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;
/** Minus signs and dashes that stand for one in typed or pasted text. */
const TYPED_MINUS = /^[\u2212\u2013\u2014]/;

/** The number `text` stands for, or null when it is not a plain decimal number. */
export function parseDecimal(text: string): number | null {
  const tidy = text.trim().replace(TYPED_MINUS, '-');
  return DECIMAL.test(tidy) ? Number(tidy.replace(',', '.')) : null;
}

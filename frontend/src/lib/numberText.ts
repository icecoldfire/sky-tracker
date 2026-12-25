import { MINUS } from './format';

/** `value` as `format` writes it, with a real minus sign whatever sign the locale has for it. */
export function numberText(format: Intl.NumberFormat, value: number): string {
  return format
    .formatToParts(value)
    .map((part) => (part.type === 'minusSign' ? MINUS : part.value))
    .join('');
}

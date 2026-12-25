import { describe, expect, it } from 'vitest';
import { slug } from './slug';

describe('slug', () => {
  it('keeps ASCII letters and digits and joins the rest with single hyphens', () => {
    expect(slug('Cassiopeia A')).toBe('cassiopeia-a');
    expect(slug('  3C 454.3 ')).toBe('3c-454-3');
    expect(slug('PSR B0329+54')).toBe('psr-b0329-54');
  });

  it('is empty when nothing usable is left, and drops non-ASCII letters', () => {
    expect(slug('***')).toBe('');
    expect(slug('')).toBe('');
    expect(slug('Étoile')).toBe('toile');
  });
});

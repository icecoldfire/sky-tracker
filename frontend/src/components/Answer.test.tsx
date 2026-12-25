import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Standing } from '../lib/answer';
import { Answer } from './Answer';

const answer = (standing: Standing, list?: string) => (
  <Answer standing={standing} skeleton={<i data-testid="skeleton" />} failure={<p role="alert">It failed</p>}>
    {list === undefined ? undefined : <ul data-testid="list">{list}</ul>}
  </Answer>
);
const busy = () => document.querySelector('.answer')?.getAttribute('aria-busy');

describe('Answer', () => {
  it('holds the place until there is a first answer', () => {
    const { rerender } = render(answer('first'));
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    expect(busy()).toBe('true');
    rerender(answer('current', 'new'));
    expect(screen.queryByTestId('skeleton')).toBeNull();
    expect(busy()).toBe('false');
  });

  it('keeps the same content mounted while it is updated, and only marks it', () => {
    const { rerender } = render(answer('current', 'old'));
    const list = screen.getByTestId('list');
    rerender(answer('updating', 'old'));
    expect(screen.getByTestId('list')).toBe(list);
    expect(busy()).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(answer('current', 'new'));
    expect(screen.getByTestId('list')).toBe(list);
    expect(list.textContent).toBe('new');
  });

  it('says that it failed over the old content, which keeps its room but cannot be reached', () => {
    const { rerender } = render(answer('current', 'old'));
    rerender(answer('failed', 'old'));
    expect(screen.getByRole('alert').textContent).toBe('It failed');
    expect(screen.getByTestId('list')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    expect(busy()).toBe('false');
  });
});

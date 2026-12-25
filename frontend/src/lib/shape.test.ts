import { describe, expect, it } from 'vitest';
import { arrayOf, isRecord, nullable, number, oneOf, record, ShapeError, string } from './shape';

function shapeErrorOf(run: () => unknown): ShapeError {
  try {
    run();
  } catch (e) {
    if (e instanceof ShapeError) return e;
    throw e;
  }
  throw new Error('expected a ShapeError');
}

describe('isRecord and record', () => {
  it('recognise plain records only', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isRecord('x')).toBe(false);
    expect(record({ a: 1 }, 'r')).toEqual({ a: 1 });
    expect(shapeErrorOf(() => record([], 'r')).message).toBe('r should be an object, got an array.');
    expect(shapeErrorOf(() => record(null, 'r')).message).toBe('r should be an object, got null.');
  });
});

describe('primitive parsers', () => {
  it('return the value when it has the right type', () => {
    expect(string('a', 'p')).toBe('a');
    expect(number(1.5, 'p')).toBe(1.5);
  });

  it('name the path, the expectation and what was found', () => {
    expect(shapeErrorOf(() => string(3, 'a.b')).message).toBe('a.b should be a string, got 3.');
    expect(shapeErrorOf(() => number('3', 'a.b')).message).toBe('a.b should be a finite number, got "3".');
    expect(shapeErrorOf(() => number(Number.NaN, 'a.b')).path).toBe('a.b');
    expect(shapeErrorOf(() => number(Number.POSITIVE_INFINITY, 'a.b')).path).toBe('a.b');
    expect(shapeErrorOf(() => string({}, 'a.b')).message).toBe('a.b should be a string, got object.');
  });

  it('shorten long offending strings', () => {
    const error = shapeErrorOf(() => number('y'.repeat(100), 'r'));
    expect(error.message).toBe(`r should be a finite number, got "${'y'.repeat(40)}\u2026".`);
  });
});

describe('combinators', () => {
  it('nullable lets null through and nothing else', () => {
    expect(nullable(number)(null, 'p')).toBeNull();
    expect(nullable(number)(2, 'p')).toBe(2);
    expect(shapeErrorOf(() => nullable(number)(undefined, 'p')).path).toBe('p');
  });

  it('arrayOf parses every item and points at the faulty one', () => {
    expect(arrayOf(string)(['a', 'b'], 'p')).toEqual(['a', 'b']);
    expect(shapeErrorOf(() => arrayOf(string)(['a', 2], 'p')).path).toBe('p[1]');
    expect(shapeErrorOf(() => arrayOf(string)('ab', 'p')).message).toBe('p should be an array, got "ab".');
  });

  it('oneOf accepts the listed strings', () => {
    const colour = oneOf(['red', 'green']);
    expect(colour('green', 'p')).toBe('green');
    expect(shapeErrorOf(() => colour('blue', 'p')).message).toBe('p should be one of "red", "green", got "blue".');
  });
});

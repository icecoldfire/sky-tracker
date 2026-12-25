// Runtime validation of data that comes from outside the program (stored settings, imported
// files, the catalogue file): small parsers that either return a typed value or throw a
// ShapeError naming the offending field.

const MAX_QUOTED_LENGTH = 40;

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'string') {
    return `"${value.length > MAX_QUOTED_LENGTH ? `${value.slice(0, MAX_QUOTED_LENGTH)}…` : value}"`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return typeof value;
}

export class ShapeError extends Error {
  readonly path: string;

  constructor(path: string, expected: string, actual: unknown) {
    super(`${path} should be ${expected}, got ${describe(actual)}.`);
    this.name = 'ShapeError';
    this.path = path;
  }
}

export type Parser<T> = (value: unknown, path: string) => T;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ShapeError(path, 'an object', value);
  return value;
}

export const string: Parser<string> = (value, path) => {
  if (typeof value !== 'string') throw new ShapeError(path, 'a string', value);
  return value;
};

export const number: Parser<number> = (value, path) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ShapeError(path, 'a finite number', value);
  }
  return value;
};

export function nullable<T>(parser: Parser<T>): Parser<T | null> {
  return (value, path) => (value === null ? null : parser(value, path));
}

export function arrayOf<T>(parser: Parser<T>): Parser<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) throw new ShapeError(path, 'an array', value);
    return value.map((item: unknown, index) => parser(item, `${path}[${index}]`));
  };
}

export function oneOf<const T extends string>(allowed: readonly T[]): Parser<T> {
  return (value, path) => {
    const match = allowed.find((candidate) => candidate === value);
    if (match === undefined) {
      throw new ShapeError(path, `one of ${allowed.map((a) => `"${a}"`).join(', ')}`, value);
    }
    return match;
  };
}

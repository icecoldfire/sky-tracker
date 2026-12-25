import { describe, expect, it } from 'vitest';
import { ShapeError } from '../lib/shape';
import { makeObject } from '../test/fixtures';
import { OBJECT_KINDS, parseObjectKind, parseObjectSource, parseSkyObject } from './objectShape';

/** A JSON round trip, so the parser sees what reading a file or a store would produce. */
function wire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

function shapeErrorOf(run: () => unknown): ShapeError {
  try {
    run();
  } catch (e) {
    if (e instanceof ShapeError) return e;
    throw e;
  }
  throw new Error('expected a ShapeError');
}

describe('object parsers', () => {
  it('accepts a SkyObject, including nulls', () => {
    const sun = makeObject({
      id: 'sun',
      ra_deg: null,
      dec_deg: null,
      flux_jy_1400: null,
      source: 'solar_system',
      kind: 'sun',
    });
    expect(parseSkyObject(wire(sun), 'entry')).toEqual(sun);
  });

  it('names the offending field', () => {
    const error = shapeErrorOf(() => parseSkyObject(wire({ ...makeObject(), ra_deg: '350.85' }), 'entry'));
    expect(error.path).toBe('entry.ra_deg');
    expect(error.message).toBe('entry.ra_deg should be a finite number, got "350.85".');
  });

  it('rejects unknown enum values, missing fields and wrong containers', () => {
    expect(shapeErrorOf(() => parseSkyObject(wire({ ...makeObject(), kind: 'comet' }), 'r')).path).toBe('r.kind');
    expect(shapeErrorOf(() => parseSkyObject(wire({ ...makeObject(), source: 'user' }), 'r')).path).toBe('r.source');
    expect(shapeErrorOf(() => parseSkyObject(wire({ ...makeObject(), aliases: 'Cas A' }), 'r')).path).toBe('r.aliases');
    expect(shapeErrorOf(() => parseSkyObject(wire({ ...makeObject(), aliases: ['ok', 3] }), 'r')).path).toBe(
      'r.aliases[1]',
    );
    expect(shapeErrorOf(() => parseSkyObject(wire({ id: 'x' }), 'r')).path).toBe('r.name');
    expect(shapeErrorOf(() => parseSkyObject([], 'r')).message).toContain('got an array');
    expect(shapeErrorOf(() => parseSkyObject(null, 'r')).message).toContain('got null');
  });

  it('parses kinds on their own', () => {
    expect(parseObjectKind('quasar', 'kind')).toBe('quasar');
    expect(() => parseObjectKind('nebula', 'kind')).toThrow(ShapeError);
  });

  it('knows every kind and source', () => {
    expect(OBJECT_KINDS).toHaveLength(11);
    for (const kind of OBJECT_KINDS) expect(parseObjectKind(kind, 'kind')).toBe(kind);
    expect(parseObjectSource('custom', 'source')).toBe('custom');
    expect(() => parseObjectSource('user', 'source')).toThrow(ShapeError);
  });
});

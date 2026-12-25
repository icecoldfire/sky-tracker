import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POINTING,
  POINTING_STORAGE_KEY,
  loadPointingSettings,
  parseBeamWidth,
  parseElevation,
  parsePointingSettings,
  savePointingSettings,
  roundToPointingStep,
} from './pointingStorage';

describe('parseElevation', () => {
  it('accepts 0 to 90 degrees, with decimals', () => {
    expect(parseElevation('0')).toEqual({ ok: true, value: 0 });
    expect(parseElevation(' 82.2 ')).toEqual({ ok: true, value: 82.2 });
    expect(parseElevation('90')).toEqual({ ok: true, value: 90 });
  });

  it('takes a decimal comma like a decimal point', () => {
    expect(parseElevation('82,2')).toEqual({ ok: true, value: 82.2 });
    expect(parseBeamWidth('4,9')).toEqual({ ok: true, value: 4.9 });
    expect(parseElevation('8,2,2')).toEqual({ ok: false, error: { code: 'degrees_not_number', field: 'elevation' } });
  });

  it('explains what is wrong instead of clamping', () => {
    expect(parseElevation('')).toEqual({ ok: false, error: { code: 'degrees_required', field: 'elevation' } });
    expect(parseElevation('up')).toEqual({ ok: false, error: { code: 'degrees_not_number', field: 'elevation' } });
    expect(parseElevation('90.1')).toEqual({
      ok: false,
      error: { code: 'degrees_range', field: 'elevation', min: 0, max: 90 },
    });
    expect(parseElevation('-1')).toEqual({
      ok: false,
      error: { code: 'degrees_range', field: 'elevation', min: 0, max: 90 },
    });
  });
});

describe('parseBeamWidth', () => {
  it('accepts 0.1 to 30 degrees', () => {
    expect(parseBeamWidth('0.1')).toEqual({ ok: true, value: 0.1 });
    expect(parseBeamWidth('4.9')).toEqual({ ok: true, value: 4.9 });
    expect(parseBeamWidth('30')).toEqual({ ok: true, value: 30 });
  });

  it('rejects everything else with a message', () => {
    expect(parseBeamWidth(' ')).toEqual({ ok: false, error: { code: 'degrees_required', field: 'beam_width' } });
    expect(parseBeamWidth('wide')).toEqual({ ok: false, error: { code: 'degrees_not_number', field: 'beam_width' } });
    expect(parseBeamWidth('0')).toEqual({
      ok: false,
      error: { code: 'degrees_range', field: 'beam_width', min: 0.1, max: 30 },
    });
    expect(parseBeamWidth('31')).toEqual({
      ok: false,
      error: { code: 'degrees_range', field: 'beam_width', min: 0.1, max: 30 },
    });
  });
});

describe('parsePointingSettings', () => {
  it('reads a stored pointing', () => {
    expect(
      parsePointingSettings('{"enabled":true,"elevationDeg":82.2,"direction":"north","beamWidthDeg":4.9}'),
    ).toEqual({
      enabled: true,
      elevationDeg: 82.2,
      direction: 'north',
      beamWidthDeg: 4.9,
    });
  });

  it.each([
    null,
    '',
    'not json',
    '[]',
    '{"enabled":true}',
    '{"enabled":"yes","elevationDeg":60,"direction":"south","beamWidthDeg":5}',
    '{"enabled":true,"elevationDeg":91,"direction":"south","beamWidthDeg":5}',
    '{"enabled":true,"elevationDeg":"60","direction":"south","beamWidthDeg":5}',
    '{"enabled":true,"elevationDeg":60,"direction":"east","beamWidthDeg":5}',
    '{"enabled":true,"elevationDeg":60,"direction":"south","beamWidthDeg":0}',
    '{"enabled":true,"elevationDeg":60,"direction":"south","beamWidthDeg":45}',
  ])('rejects %j', (raw) => {
    expect(parsePointingSettings(raw)).toBeNull();
  });
});

describe('localStorage round trip', () => {
  it('starts with the default: off, 60° south, 5° beam', () => {
    expect(loadPointingSettings()).toEqual({ enabled: false, elevationDeg: 60, direction: 'south', beamWidthDeg: 5 });
    expect(loadPointingSettings()).toBe(DEFAULT_POINTING);
  });

  it('saves and loads the pointing', () => {
    const saved = { enabled: true, elevationDeg: 38.8, direction: 'south', beamWidthDeg: 7 } as const;
    savePointingSettings(saved);
    expect(loadPointingSettings()).toEqual(saved);
  });

  it('falls back to the default when the stored value is damaged', () => {
    localStorage.setItem(POINTING_STORAGE_KEY, '{"enabled":true,"elevationDeg":200}');
    expect(loadPointingSettings()).toBe(DEFAULT_POINTING);
  });
});

describe('roundToPointingStep', () => {
  it('rounds to 0.1° without floating-point residue', () => {
    expect(roundToPointingStep(60.8342)).toBe(60.8);
    expect(roundToPointingStep(82.25)).toBe(82.3);
    expect(roundToPointingStep(-0.04)).toBe(-0);
    expect(roundToPointingStep(0.1 + 0.2)).toBe(0.3);
  });
});

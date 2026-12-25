import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeSkyData } from '../test/fakeSkyData';
import { SkyDataContext, useSkyData } from './context';
import { SkyDataError, toSkyDataError } from './skyData';

function SiteName() {
  return <p>{useSkyData().defaultSite.name}</p>;
}

describe('toSkyDataError', () => {
  it('passes SkyDataErrors through and wraps everything else', () => {
    const original = new SkyDataError('duplicate', { code: 'object_exists' });
    expect(toSkyDataError(original)).toBe(original);
    expect(toSkyDataError(new Error('boom'))).toMatchObject({
      kind: 'failed',
      problem: { code: 'unexpected', detail: 'boom' },
      name: 'SkyDataError',
    });
    expect(toSkyDataError('weird')).toMatchObject({ kind: 'failed', problem: { code: 'unexpected', detail: null } });
  });
});

describe('useSkyData', () => {
  it('hands out the implementation the tree was given', () => {
    render(
      <SkyDataContext value={fakeSkyData()}>
        <SiteName />
      </SkyDataContext>,
    );
    expect(screen.getByText('Urania interferometer')).toBeTruthy();
  });

  it('fails loudly when no implementation was provided', () => {
    // React reports the render error on the console as well.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<SiteName />)).toThrow('No SkyData implementation was provided');
  });
});

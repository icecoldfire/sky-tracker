import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SkyObject } from '../model/types';
import { CUSTOM_OBJECTS_KEY } from '../catalog/customObjectStore';
import { renderWithSkyData } from '../test/appHarness';
import { CUSTOM_SOURCE, installTestData, storeCustomObject } from '../test/localData';
import { fakeSkyData } from '../test/fakeSkyData';
import { SkyDataError } from '../skyData/skyData';
import { AddObjectForm } from './AddObjectForm';

function setup() {
  const data = installTestData();
  const onCreated = vi.fn<(object: SkyObject) => void>();
  const onCancel = vi.fn();
  renderWithSkyData(<AddObjectForm onCreated={onCreated} onCancel={onCancel} />, data.skyData);
  const user = userEvent.setup();
  const field = (name: RegExp) => screen.getByRole('textbox', { name });
  return {
    fetched: data.fetched,
    onCreated,
    onCancel,
    user,
    name: () => field(/^Name/),
    ra: () => field(/^Right ascension/),
    dec: () => field(/^Declination/),
    flux: () => field(/^Flux/),
    description: () => field(/^Description/),
    lookUp: () => screen.getByRole('button', { name: /Look/ }),
    save: () => screen.getByRole('button', { name: /Sav/ }),
  };
}

/** The custom objects as the browser's storage holds them. */
const stored = (): unknown => JSON.parse(localStorage.getItem(CUSTOM_OBJECTS_KEY) ?? '[]');

describe('AddObjectForm lookup', () => {
  it('fills name, coordinates and kind from SIMBAD', async () => {
    const t = setup();
    await t.user.type(t.name(), 'vela');
    await t.user.click(t.lookUp());

    expect(await screen.findByText('Vela Pulsar', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByText(/SIMBAD type Psr/)).toBeTruthy();
    expect(t.name()).toHaveProperty('value', 'Vela Pulsar');
    expect(t.ra()).toHaveProperty('value', '128.83583');
    expect(t.dec()).toHaveProperty('value', '\u221245.17639');
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveProperty('value', 'pulsar');
    expect(screen.getByText('= 08h 35m 20.6s')).toBeTruthy();
    expect(screen.getByText('= \u221245° 10′ 35″')).toBeTruthy();
    expect(t.fetched()).toEqual(['https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?vela']);
  });

  it('says when SIMBAD has no type and leaves the kind alone', async () => {
    const t = setup();
    await t.user.type(t.name(), 'W3');
    await t.user.click(t.lookUp());
    expect(await screen.findByText(/no SIMBAD type/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveProperty('value', 'other');
  });

  it('reports a name CDS does not know', async () => {
    const t = setup();
    await t.user.type(t.name(), 'Zzyzx 9');
    await t.user.click(t.lookUp());
    expect(
      await screen.findByText(
        '“Zzyzx 9” was not found by the CDS name resolver. Check the spelling or enter the coordinates by hand.',
      ),
    ).toBeTruthy();
    expect(t.ra()).toHaveProperty('value', '');
  });

  it('reports that CDS could not be reached, and how to carry on', async () => {
    const t = setup();
    await t.user.type(t.name(), 'offline test');
    await t.user.click(t.lookUp());
    expect(
      await screen.findByText(
        'The CDS name resolver could not be reached. You can still enter the coordinates by hand.',
      ),
    ).toBeTruthy();
  });

  it('says where a lookup goes before it is used', () => {
    setup();
    expect(
      screen.getByText(
        /sends this name to the CDS name resolver \(SIMBAD\) in Strasbourg, which may pass it on to one of its mirror sites/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/the only request this app makes to another service/)).toBeTruthy();
  });

  it('says that custom objects stay in this browser', () => {
    setup();
    expect(screen.getByText(/Your own objects are kept in this browser only/)).toBeTruthy();
  });

  it('encodes the name in the address it asks CDS for', async () => {
    const t = setup();
    await t.user.type(t.name(), 'M 31');
    await t.user.click(t.lookUp());
    expect(await screen.findByText('M 31', { selector: 'strong' })).toBeTruthy();
    expect(t.fetched()).toEqual(['https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?M%2031']);
  });

  it('cannot look up an empty name', () => {
    const t = setup();
    expect(t.lookUp()).toHaveProperty('disabled', true);
  });
});

describe('AddObjectForm coordinates', () => {
  it('accepts sexagesimal input and previews what it understood', async () => {
    const t = setup();
    await t.user.type(t.ra(), '13 31 08.3');
    await t.user.type(t.dec(), '+30 30 33');
    expect(screen.getByText('= 13h 31m 08.3s')).toBeTruthy();
    expect(screen.getByText('= +30° 30′ 33″')).toBeTruthy();
    expect(t.ra()).toHaveProperty('ariaInvalid', 'false');
  });

  it('accepts decimal degrees', async () => {
    const t = setup();
    await t.user.type(t.ra(), '202.7845');
    await t.user.type(t.dec(), '-5.39');
    expect(screen.getByText('= 13h 31m 08.3s')).toBeTruthy();
    expect(screen.getByText('= \u221205° 23′ 24″')).toBeTruthy();
  });

  it('flags invalid coordinates when the field is left, with a specific message', async () => {
    const t = setup();
    await t.user.type(t.ra(), '25 00 00');
    await t.user.type(t.dec(), '45 61 00');
    await t.user.tab();
    expect(screen.getByText('Right ascension in hours must be below 24.')).toBeTruthy();
    expect(screen.getByText('Minutes and seconds must be below 60.')).toBeTruthy();
    expect(t.ra()).toHaveProperty('ariaInvalid', 'true');
    expect(t.dec()).toHaveProperty('ariaInvalid', 'true');
  });

  it('does not nag about empty fields before a save is attempted', async () => {
    const t = setup();
    await t.user.click(t.ra());
    await t.user.tab();
    expect(screen.queryByText('Enter a right ascension.')).toBeNull();
  });
});

describe('AddObjectForm saving', () => {
  it('blocks saving and shows per-field messages when fields are invalid', async () => {
    const t = setup();
    await t.user.type(t.flux(), '-3');
    await t.user.click(t.save());
    expect(screen.getByText('Enter a name.')).toBeTruthy();
    expect(screen.getByText('Enter a right ascension.')).toBeTruthy();
    expect(screen.getByText('Enter a declination.')).toBeTruthy();
    expect(screen.getByText('Flux cannot be negative.')).toBeTruthy();
    expect(stored()).toEqual([]);
    expect(t.onCreated).not.toHaveBeenCalled();
  });

  it('applies the limits to name and description', async () => {
    const t = setup();
    await t.user.type(t.name(), '***');
    await t.user.type(t.ra(), '10');
    await t.user.type(t.dec(), '20');
    await t.user.click(t.description());
    await t.user.paste('d'.repeat(501));
    await t.user.click(t.save());
    expect(screen.getByText('The name must contain a letter (a–z) or a digit.')).toBeTruthy();
    expect(screen.getByText('The description can be at most 500 characters (now 501).')).toBeTruthy();

    await t.user.clear(t.name());
    await t.user.click(t.name());
    await t.user.paste('n'.repeat(81));
    expect(screen.getByText('The name can be at most 80 characters.')).toBeTruthy();
    expect(stored()).toEqual([]);
  });

  it('stores the parsed values and reports the created object', async () => {
    const t = setup();
    await t.user.type(t.name(), '  My Source ');
    await t.user.type(t.ra(), '13 31 08.3');
    await t.user.type(t.dec(), '+30 30 33');
    await t.user.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), 'quasar');
    await t.user.type(t.flux(), '14.9');
    await t.user.type(t.description(), 'Calibrator');
    await t.user.click(t.save());

    await waitFor(() => {
      expect(t.onCreated).toHaveBeenCalledTimes(1);
    });
    const created = t.onCreated.mock.calls[0]?.[0];
    expect(created).toMatchObject({
      id: 'custom-my-source',
      source: 'custom',
      name: 'My Source',
      kind: 'quasar',
      flux_jy_1400: 14.9,
      description: 'Calibrator',
    });
    expect(created?.ra_deg).toBeCloseTo(202.784583, 5);
    expect(created?.dec_deg).toBeCloseTo(30.509167, 5);
    expect(stored()).toEqual([created]);
  });

  it('fills in what the optional fields leave open', async () => {
    const t = setup();
    await t.user.type(t.name(), 'Bare');
    await t.user.type(t.ra(), '10');
    await t.user.type(t.dec(), '20');
    await t.user.click(t.save());
    await waitFor(() => {
      expect(t.onCreated).toHaveBeenCalled();
    });
    expect(stored()).toEqual([
      {
        id: 'custom-bare',
        name: 'Bare',
        aliases: [],
        kind: 'other',
        source: 'custom',
        ra_deg: 10,
        dec_deg: 20,
        flux_jy_1400: null,
        description: '',
      },
    ]);
  });

  it('explains a duplicate', async () => {
    storeCustomObject(CUSTOM_SOURCE);
    const t = setup();
    await t.user.type(t.name(), 'garden source');
    await t.user.type(t.ra(), '212.8');
    await t.user.type(t.dec(), '52.2');
    await t.user.click(t.save());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The object was not saved. An object with this name exists already.',
    );
    expect(t.onCreated).not.toHaveBeenCalled();
  });

  it.each([
    [
      'invalid_input',
      { code: 'object_dec_range' },
      'The object was not saved. The declination must be between \u221290° and +90°.',
    ],
    [
      'storage',
      { code: 'storage_refused', detail: 'the storage is full' },
      'The object was not saved. The browser refused to change its storage (the storage is full).',
    ],
    ['failed', { code: 'unexpected', detail: null }, 'The object was not saved. Something unexpected went wrong.'],
  ] as const)('explains a save that fails with "%s"', async (kind, problem, shown) => {
    const onCreated = vi.fn<(object: SkyObject) => void>();
    renderWithSkyData(
      <AddObjectForm onCreated={onCreated} onCancel={vi.fn()} />,
      fakeSkyData({ createObject: () => Promise.reject(new SkyDataError(kind, problem)) }),
    );
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Cas A');
    await user.type(screen.getByRole('textbox', { name: /^Right ascension/ }), '1');
    await user.type(screen.getByRole('textbox', { name: /^Declination/ }), '2');
    await user.click(screen.getByRole('button', { name: /Sav/ }));
    expect((await screen.findByRole('alert')).textContent).toBe(shown);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('cancels', async () => {
    const t = setup();
    await t.user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(t.onCancel).toHaveBeenCalledTimes(1);
  });
});

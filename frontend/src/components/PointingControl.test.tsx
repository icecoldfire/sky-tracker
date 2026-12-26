import { fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_POINTING } from '../lib/pointingStorage';
import type { PointingSettings } from '../lib/pointingStorage';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { PointingControl } from './PointingControl';

const STATION_LAT = 51.190437;
const ON: PointingSettings = { ...DEFAULT_POINTING, enabled: true };

/** Keeps the settings in state like the app does, and records every change. */
function renderControl(initial: PointingSettings, latDeg: number = STATION_LAT) {
  const onChange = vi.fn<(next: PointingSettings) => void>();
  function Host() {
    const [settings, setSettings] = useState(initial);
    return (
      <PointingControl
        settings={settings}
        latDeg={latDeg}
        onChange={(next) => {
          onChange(next);
          setSettings(next);
        }}
      />
    );
  }
  const view = renderUi(<Host />);
  return { onChange, user: setupUser(), ...view };
}

describe('PointingControl', () => {
  it('is off by default and then shows what applying it would apply, not to be changed yet', () => {
    renderControl(DEFAULT_POINTING);
    expect(screen.getByRole('checkbox', { name: 'Apply dish pointing' })).toHaveProperty('checked', false);
    const elevation = screen.getByRole('textbox', { name: 'Elevation' });
    expect(elevation).toHaveProperty('value', '60.0');
    expect(within(screen.getByRole('group', { name: 'Where the dishes point' })).getAllByRole('textbox')).toHaveLength(
      2,
    );
    for (const field of [elevation, screen.getByRole('slider'), ...screen.getAllByRole('radio')])
      expect(field.matches(':disabled')).toBe(true);
    expect(screen.getByText(/^Off: every transit is listed/)).toBeTruthy();
  });

  it('switches on with the stored elevation, direction and beam width', async () => {
    const { user, onChange } = renderControl(DEFAULT_POINTING);
    await user.click(screen.getByRole('checkbox', { name: 'Apply dish pointing' }));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, elevationDeg: 60, direction: 'south', beamWidthDeg: 5 });
    expect(screen.getByRole('textbox', { name: 'Elevation' })).toHaveProperty('value', '60.0');
    expect(screen.getByRole('textbox', { name: 'Beam width (HPBW)' })).toHaveProperty('value', '5.0');
    expect(screen.getByRole('radio', { name: 'South' })).toHaveProperty('checked', true);
  });

  it('shows the declination the dishes point at, and follows the direction', async () => {
    const { user } = renderControl(ON);
    // 60° above the southern horizon at latitude 51.19° is declination 51.19 + 60 - 90.
    expect(screen.getByTestId('pointing-declination').textContent).toBe('+21.2°');
    await user.click(screen.getByRole('radio', { name: 'North' }));
    // The same elevation on the north side lies beyond the zenith: 51.19 + 120 - 90.
    expect(screen.getByTestId('pointing-declination').textContent).toBe('+81.2°');
  });

  it('applies a typed elevation in steps of 0.1° at once', async () => {
    const { user, onChange } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    await user.clear(field);
    await user.type(field, '82.3');
    expect(onChange).toHaveBeenLastCalledWith({ ...ON, elevationDeg: 82.3 });
    expect(screen.getByRole('slider', { name: 'Elevation slider' })).toHaveProperty('value', '82.3');
  });

  it('rounds a typed elevation to the step, and shows what is applied when the field is left', async () => {
    const { user, onChange } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    await user.clear(field);
    await user.type(field, '45.56');
    expect(field).toHaveProperty('value', '45.56');
    expect(onChange).toHaveBeenLastCalledWith({ ...ON, elevationDeg: 45.6 });
    await user.tab();
    expect(field).toHaveProperty('value', '45.6');
  });

  it('explains an invalid elevation instead of clamping it, and keeps the last valid value in use', async () => {
    const { user, onChange } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    await user.clear(field);
    await user.type(field, '95');
    await user.tab();

    expect(field).toHaveProperty('value', '95');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('The elevation must be between 0° and 90°.').id).toBe(
      field.getAttribute('aria-describedby'),
    );
    // "9" was valid on the way; "95" never reached the app.
    expect(onChange).toHaveBeenLastCalledWith({ ...ON, elevationDeg: 9 });
    expect(onChange.mock.calls.every(([next]) => next.elevationDeg <= 90)).toBe(true);
  });

  it('validates the beam width the same way', async () => {
    const { user, onChange } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Beam width (HPBW)' });
    await user.clear(field);
    expect(screen.getByText('Enter a beam width.')).toBeTruthy();
    await user.type(field, '45');
    expect(screen.getByText('The beam width must be between 0.1° and 30°.')).toBeTruthy();
    await user.clear(field);
    await user.type(field, '4.9');
    expect(screen.queryByText(/beam width must be/)).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith({ ...ON, beamWidthDeg: 4.9 });
  });

  it('tidies valid text when the field is left', async () => {
    const { user } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    await user.clear(field);
    await user.type(field, '45');
    await user.tab();
    expect(field).toHaveProperty('value', '45.0');
  });

  it('moves the elevation with the slider, which is a native range input over 0–90°', () => {
    const { onChange } = renderControl(ON);
    const slider = screen.getByRole('slider', { name: 'Elevation slider' });
    expect([slider.getAttribute('min'), slider.getAttribute('max'), slider.getAttribute('step')]).toEqual([
      '0',
      '90',
      '0.5',
    ]);
    // jsdom does not move a range input on arrow keys, so the change is sent directly.
    fireEvent.change(slider, { target: { value: '60.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...ON, elevationDeg: 60.5 });
    expect(screen.getByRole('textbox', { name: 'Elevation' })).toHaveProperty('value', '60.5');
  });

  it('drops invalid text when the slider sets another elevation, and does not bring it back', async () => {
    const { user } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    const slider = screen.getByRole('slider', { name: 'Elevation slider' });
    await user.clear(field);
    await user.type(field, '95');
    expect(field.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(slider, { target: { value: '40' } });
    expect(field).toHaveProperty('value', '40.0');
    expect(field.getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByText(/elevation must be/)).toBeNull();
    // 9° was in use while "95" was typed.
    fireEvent.change(slider, { target: { value: '9' } });
    expect(field).toHaveProperty('value', '9.0');
  });

  it('keeps invalid text while something else is changed', async () => {
    const { user } = renderControl(ON);
    const field = screen.getByRole('textbox', { name: 'Elevation' });
    await user.type(field, 'x');
    await user.click(screen.getByRole('radio', { name: 'North' }));
    expect(field).toHaveProperty('value', '60.0x');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('gives the beam-width rule of thumb with a worked example', () => {
    renderControl(ON);
    expect(screen.getByText(/at 21\.2 cm the beam is about 70° × 0\.212 m \/ D \(3 m → 4\.9°\)/)).toBeTruthy();
  });

  it('has no accessibility violations, on or off', async () => {
    const on = renderControl(ON);
    await expectNoAxeViolations(on.container);
    on.unmount();
    const off = renderControl(DEFAULT_POINTING);
    await expectNoAxeViolations(off.container);
  });
});

import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TimeZoneMode } from '../lib/format';
import { expectNoAxeViolations, renderUi, setupUser } from '../test/appHarness';
import { TEST_NOW_ISO } from '../test/fixtures';
import { PlanControls } from './PlanControls';
import type { TimeMode } from './PlanControls';

function renderPlan(timeMode: TimeMode = 'live', tz: TimeZoneMode = 'local', time = new Date(TEST_NOW_ISO)) {
  const onLive = vi.fn();
  const onFixedTime = vi.fn<(time: Date) => void>();
  const onWindowChange = vi.fn<(hours: number) => void>();
  const view = renderUi(
    <PlanControls
      timeMode={timeMode}
      time={time}
      onLive={onLive}
      onFixedTime={onFixedTime}
      windowHours={24}
      onWindowChange={onWindowChange}
      tz={tz}
      zoneName={tz === 'utc' ? 'UTC' : 'CET'}
    />,
  );
  const chosen = (): string | undefined => onFixedTime.mock.lastCall?.[0].toISOString();
  return { onLive, onFixedTime, onWindowChange, chosen, user: setupUser(), ...view };
}

describe('PlanControls', () => {
  it('is one named group', () => {
    renderPlan();
    expect(screen.getByRole('group', { name: 'Plan for' })).toBeTruthy();
  });

  it('always shows the date-time field, set to the start of the window in the display zone', () => {
    const local = renderPlan('live', 'local');
    expect(screen.getByLabelText('Date and time (CET)')).toHaveProperty('value', '2026-12-24T19:00');
    local.unmount();
    renderPlan('live', 'utc');
    expect(screen.getByLabelText('Date and time (UTC)')).toHaveProperty('value', '2026-12-24T18:00');
  });

  it('marks live mode on the Now button and in words', () => {
    renderPlan('live');
    expect(screen.getByRole('button', { name: 'Now' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('time-mode').textContent).toBe('Live: follows the clock, refreshes every minute');
  });

  it('marks a fixed time and returns to live with Now', async () => {
    const { user, onLive } = renderPlan('fixed');
    const now = screen.getByRole('button', { name: 'Now' });
    expect(now.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('time-mode').textContent).toBe('Fixed time: not following the clock');
    await user.click(now);
    expect(onLive).toHaveBeenCalledOnce();
  });

  it('switches to the picked time as soon as one is entered', () => {
    const { chosen, onLive } = renderPlan('live', 'local');
    fireEvent.change(screen.getByLabelText('Date and time (CET)'), { target: { value: '2027-03-01T21:30' } });
    expect(chosen()).toBe('2027-03-01T20:30:00.000Z');
    expect(onLive).not.toHaveBeenCalled();
  });

  it('ignores a cleared date-time field', () => {
    const { onFixedTime } = renderPlan();
    fireEvent.change(screen.getByLabelText('Date and time (CET)'), { target: { value: '' } });
    expect(onFixedTime).not.toHaveBeenCalled();
  });

  it.each([
    ['One day earlier', '\u2212 1 d', '2026-12-23T18:00:00.000Z'],
    ['One day later', '+ 1 d', '2026-12-25T18:00:00.000Z'],
    ['One week later', '+ 1 wk', '2026-12-31T18:00:00.000Z'],
  ])('steps with "%s" from the start of the window, in local and UTC mode alike', async (name, text, expected) => {
    for (const tz of ['local', 'utc'] as const) {
      const { user, chosen, unmount } = renderPlan('live', tz);
      const button = screen.getByRole('button', { name });
      expect(button.textContent).toBe(text);
      await user.click(button);
      expect(chosen()).toBe(expected);
      unmount();
    }
  });

  it('steps from a fixed time, and by calendar days across a clock change', async () => {
    // The night of 28 March 2027 is 23 hours long in Brussels.
    const { user, chosen } = renderPlan('fixed', 'local', new Date('2027-03-27T20:00:00Z'));
    await user.click(screen.getByRole('button', { name: 'One day later' }));
    expect(chosen()).toBe('2027-03-28T19:00:00.000Z');
  });

  it('does not step past the years that are covered', async () => {
    const { user, chosen } = renderPlan('fixed', 'utc', new Date('2049-12-30T12:00:00Z'));
    await user.click(screen.getByRole('button', { name: 'One week later' }));
    expect(chosen()).toBe('2049-12-30T23:59:00.000Z');
  });

  it('offers the windows and reports the one chosen', async () => {
    const { user, onWindowChange } = renderPlan();
    expect(screen.getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual(['12 h', '24 h', '48 h', '72 h', '7 d']);
    expect(screen.getByRole('radio', { name: '24 h' })).toHaveProperty('checked', true);
    await user.click(screen.getByRole('radio', { name: '7 d' }));
    expect(onWindowChange).toHaveBeenCalledExactlyOnceWith(168);
  });

  it('has no accessibility violations', async () => {
    const { container } = renderPlan('fixed');
    await expectNoAxeViolations(container);
  });
});

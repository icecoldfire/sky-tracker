import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Position } from '../model/types';
import type { Pointing } from '../astro/pointing';
import { textRect } from '../lib/dome';
import type { TextAnchor } from '../lib/dome';
import { makePosition, TEST_NOW_ISO } from '../test/fixtures';
import { expectNoAxeViolations, renderUi } from '../test/appHarness';
import { SkyDome } from './SkyDome';

const east = makePosition({ id: 'east', name: 'East Source', aliases: [] }, { alt_deg: 45, az_deg: 90 });
const low = makePosition({ id: 'low', name: 'Low Source', aliases: [] }, { alt_deg: 10, az_deg: 180, is_up: false });
const below = makePosition({ id: 'below', name: 'Set Source', aliases: [] }, { alt_deg: -5, az_deg: 0, is_up: false });

function renderDome(
  positions: Position[],
  selectedId: string | null = null,
  minAlt = 20,
  beam: Pointing | null = null,
) {
  const onSelect = vi.fn();
  renderUi(
    <SkyDome
      positions={positions}
      minAlt={minAlt}
      timeIso={TEST_NOW_ISO}
      beam={beam}
      selectedId={selectedId}
      onSelect={onSelect}
    />,
  );
  return { onSelect };
}

describe('SkyDome', () => {
  it('plots only objects above the horizon', () => {
    renderDome([east, low, below]);
    expect(screen.getByRole('button', { name: /^East Source/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Low Source/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Set Source/ })).toBeNull();
    expect(screen.getByRole('group', { name: /2 objects above the horizon/ })).toBeTruthy();
  });

  it('puts east on the left and south at the bottom', () => {
    renderDome([east, low]);
    // alt 45 → half the radius (100): east = (-50, 0); alt 10 south = (0, +88.89).
    expect(screen.getByRole('button', { name: /^East Source/ }).getAttribute('transform')).toBe(
      'translate(-50.00 0.00)',
    );
    expect(screen.getByRole('button', { name: /^Low Source/ }).getAttribute('transform')).toBe('translate(0.00 88.89)');
  });

  it('distinguishes objects below the minimum altitude in the label and the marker class', () => {
    renderDome([east, low]);
    const marker = screen.getByRole('button', { name: /^Low Source/ });
    expect(marker.getAttribute('aria-label')).toContain('below minimum altitude');
    expect(marker.getAttribute('class')).toContain('dome__marker--low');
    expect(screen.getByRole('button', { name: /^East Source/ }).getAttribute('class')).toBe('dome__marker');
  });

  it('draws the dashed minimum-altitude ring, except at 0°', () => {
    const { unmount } = renderUi(
      <SkyDome
        positions={[east]}
        minAlt={30}
        timeIso={TEST_NOW_ISO}
        beam={null}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(Number(screen.getByTestId('dome-min-alt').getAttribute('r'))).toBeCloseTo(66.667, 2);
    unmount();
    renderDome([east], null, 0);
    expect(screen.queryByTestId('dome-min-alt')).toBeNull();
  });

  it('is operable from the keyboard: Tab reaches markers, Enter and Space select', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderDome([east, low]);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^East Source/ }));
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith('east');

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Low Source/ }));
    await user.keyboard(' ');
    expect(onSelect).toHaveBeenLastCalledWith('low');
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('shows the tooltip on focus and hover, and hides it again', async () => {
    const user = userEvent.setup();
    renderDome([east]);
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.tab();
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.textContent).toContain('East Source');
    expect(tooltip.textContent).toContain('alt 45.0° · az 90.0° E');
    expect(tooltip.textContent).toContain('transit in 2h 00m at 82.3°');

    await user.tab();
    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.hover(screen.getByRole('button', { name: /^East Source/ }));
    expect(screen.getByRole('tooltip')).toBeTruthy();
    await user.unhover(screen.getByRole('button', { name: /^East Source/ }));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('hides the tooltip on Escape, whether it came by focus or by pointer, until the next time', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderDome([east, low]);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^East Source/ }));
    await user.tab();
    expect(screen.getByRole('tooltip').textContent).toContain('Low Source');
    await user.tab();

    // By pointer, with the focus on the page as a whole.
    expect(document.activeElement).toBe(document.body);
    await user.hover(screen.getByRole('button', { name: /^East Source/ }));
    expect(screen.getByRole('tooltip').textContent).toContain('East Source');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the tooltip while the pointer is on it, and while its marker has the focus', async () => {
    const user = userEvent.setup();
    renderDome([east, low]);
    const marker = screen.getByRole('button', { name: /^East Source/ });
    await user.hover(marker);
    // A browser names the element the pointer goes to when it leaves one; user-event does not.
    const tooltip = screen.getByRole('tooltip');
    fireEvent.mouseOut(marker, { relatedTarget: tooltip });
    fireEvent.mouseOver(tooltip, { relatedTarget: marker });
    expect(screen.getByRole('tooltip')).toBe(tooltip);
    expect(tooltip.textContent).toContain('East Source');
    fireEvent.mouseOut(tooltip, { relatedTarget: document.body });
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.tab();
    await user.hover(screen.getByRole('button', { name: /^Low Source/ }));
    expect(screen.getByRole('tooltip').textContent).toContain('Low Source');
    await user.unhover(screen.getByRole('button', { name: /^Low Source/ }));
    expect(screen.getByRole('tooltip').textContent).toContain('East Source');
  });

  it('describes the marker with what its name does not say, and announces nothing by itself', async () => {
    const user = userEvent.setup();
    const { container } = renderUi(
      <SkyDome
        positions={[east]}
        minAlt={20}
        timeIso={TEST_NOW_ISO}
        beam={null}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    const marker = screen.getByRole('button', { name: /^East Source/ });
    expect(marker.hasAttribute('aria-describedby')).toBe(false);
    await user.tab();
    const description = document.getElementById(marker.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toBe('transit in 2h 00m at 82.3°');
    expect(container.querySelector('[role="status"], [aria-live]')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('marks the selected object and selects on click', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderDome([east, low], 'east');
    expect(screen.getByRole('button', { name: /^East Source/ }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: /^Low Source/ }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('low');
  });

  it('explains an empty dome', () => {
    renderDome([below]);
    expect(screen.getByText('Nothing above the horizon matches the filters.')).toBeTruthy();
  });

  describe('with dish pointing on', () => {
    const beam: Pointing = { elevationDeg: 45, direction: 'south', beamWidthDeg: 18 };
    const outline = (): { x: number; y: number }[] =>
      (screen.getByTestId('dome-beam').getAttribute('points') ?? '').split(' ').map((pair) => {
        const [x = NaN, y = NaN] = pair.split(',').map(Number);
        return { x, y };
      });

    it('draws no beam while pointing is off', () => {
      renderDome([east]);
      expect(screen.queryByTestId('dome-beam')).toBeNull();
      expect(screen.queryByText('beam')).toBeNull();
    });

    it('outlines the beam on the meridian at its true angular size', () => {
      renderDome([east], null, 20, beam);
      const points = outline();
      const ys = points.map((p) => p.y);
      const xs = points.map((p) => p.x);
      // Altitude 45° south is y = +50; 9° either way along the meridian is 10 units of radius.
      expect(Math.min(...ys)).toBeCloseTo(40, 1);
      expect(Math.max(...ys)).toBeCloseTo(60, 1);
      // Symmetric about the meridian (x = 0).
      expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 1);
      expect(Math.max(...xs)).toBeGreaterThan(10);
    });

    it('puts a north-pointing beam in the upper half', () => {
      renderDome([east], null, 20, { ...beam, direction: 'north' });
      expect(outline().every((p) => p.y < 0)).toBe(true);
    });

    it('captions the beam and explains it in the legend', () => {
      renderDome([east], null, 20, beam);
      expect(screen.getByText('beam').getAttribute('class')).toBe('dome__beam-label');
      expect(
        screen.getByText('Beam of the dishes (18.0° wide); a source inside it is drawn in the beam colour'),
      ).toBeTruthy();
    });

    it('keeps object labels clear of the beam caption', () => {
      const atCaption = makePosition({ id: 'cap', name: 'Caption Source', aliases: [] }, { alt_deg: 45, az_deg: 165 });
      renderDome([atCaption], null, 20, beam);
      const number = (element: Element, name: string): number => Number(element.getAttribute(name));
      const anchor = (element: Element): TextAnchor =>
        element.getAttribute('text-anchor') === 'end' ? 'end' : 'start';
      const caption = screen.getByText('beam');
      const label = screen.getByText('Caption Source');
      const transform = screen.getByRole('button', { name: /^Caption Source/ }).getAttribute('transform') ?? '';
      const [markerX = NaN, markerY = NaN] = Array.from(transform.matchAll(/-?\d+\.\d+/g), (m) => Number(m[0]));

      const captionBox = textRect(number(caption, 'x'), number(caption, 'y'), anchor(caption), 'beam', 6);
      // Labels are positioned relative to their marker.
      const labelBox = textRect(
        markerX + number(label, 'x'),
        markerY + number(label, 'y'),
        anchor(label),
        'Caption Source',
        7,
      );
      const apart =
        labelBox.x1 <= captionBox.x0 ||
        captionBox.x1 <= labelBox.x0 ||
        labelBox.y1 <= captionBox.y0 ||
        captionBox.y1 <= labelBox.y0;
      expect(apart).toBe(true);
      // The marker sits just left of the caption on the same line, so a label to its right would
      // run straight through the caption.
      expect(markerX).toBeLessThan(number(caption, 'x'));
      expect(Math.abs(markerY - number(caption, 'y'))).toBeLessThan(5);
    });
  });

  it('explains filled and hollow markers in a legend', () => {
    renderDome([east]);
    expect(screen.getByText('Filled: at or above the minimum altitude')).toBeTruthy();
    expect(screen.getByText('Dashed outline: above the horizon, below the minimum altitude')).toBeTruthy();
    // Without a pointing there is only the room for it.
    expect(getComputedStyle(screen.getByText(/^Beam of the dishes/)).visibility).toBe('hidden');
  });
});

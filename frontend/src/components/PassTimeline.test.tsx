import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Pass } from '../model/types';
import type { Beam } from '../lib/beamSchedule';
import { CIRCUMPOLAR_PASS, makePass, makeTransit } from '../test/fixtures';
import { renderUi } from '../test/appHarness';
import { PassTimeline } from './PassTimeline';

const FROM = '2026-12-24T18:00:00Z';
const TO = '2026-12-25T18:00:00Z';

const ordinary = makePass({ id: 'tau-a', name: 'Taurus A', aliases: [] });
const openStart = makePass(
  { id: 'cyg-a', name: 'Cygnus A', aliases: [] },
  { start: FROM, end: '2026-12-24T20:00:00Z', starts_before_window: true, transits: [] },
);
const openEnd = makePass(
  { id: 'vir-a', name: 'Virgo A', aliases: [] },
  { start: '2026-12-25T14:00:00Z', end: TO, ends_after_window: true, transits: [] },
);
const circumpolar = makePass(
  { id: '3c-390-3', name: '3C 390.3', aliases: [] },
  {
    start: FROM,
    end: TO,
    starts_before_window: true,
    ends_after_window: true,
    transits: [makeTransit('2026-12-24T18:30:00Z', { alt_deg: 61.4 }), makeTransit('2026-12-25T18:26:00Z', { alt_deg: 61.4 })],
  },
);

function renderTimeline(passes: Pass[], nowIso = FROM, beam: Beam | null = null) {
  const onSelect = vi.fn();
  renderUi(
    <PassTimeline
      from={FROM}
      to={TO}
      passes={passes}
      nowMs={Date.parse(nowIso)}
      tz="utc"
      beam={beam}
      selectedId={null}
      onSelect={onSelect}
    />,
  );
  return { onSelect };
}

const bar = (name: RegExp) => screen.getByRole('img', { name });

describe('PassTimeline', () => {
  it('draws a closed bar with one transit tick for an ordinary pass', () => {
    renderTimeline([ordinary]);
    const element = bar(/^Taurus A/);
    expect(element.className).toBe('bar');
    expect(within(element).getAllByTestId('transit-tick')).toHaveLength(1);
    // 19:00–23:00 in an 18:00–18:00 window, transit at 21:00 = middle of the bar.
    expect(element.style.left).toBe('4.167%');
    expect(element.style.width).toBe('16.667%');
    expect(within(element).getByTestId('transit-tick').style.left).toBe('50%');
    expect(element.getAttribute('aria-label')).toBe(
      'Taurus A, above the limit: 19:00 \u2013 23:00; transit 21:00 at 82.3°.',
    );
  });

  it('marks clipped passes as open-ended and draws no tick when there is no transit', () => {
    renderTimeline([openStart, openEnd]);
    const start = bar(/^Cygnus A/);
    const end = bar(/^Virgo A/);
    expect(start.className).toBe('bar bar--open-start');
    expect(end.className).toBe('bar bar--open-end');
    expect(within(start).queryByTestId('transit-tick')).toBeNull();
    expect(within(end).queryByTestId('transit-tick')).toBeNull();
    expect(start.getAttribute('aria-label')).toContain('Cygnus A, above the limit: until 20:00;');
    expect(start.getAttribute('title')).toBe(start.getAttribute('aria-label'));
    expect(start.getAttribute('aria-label')).toContain('no transit in this stretch, highest 82.3°');
    expect(end.getAttribute('aria-label')).toContain('Virgo A, above the limit: from Fri 14:00;');
  });

  it('draws one tick per transit on a circumpolar pass that is open at both ends', () => {
    renderTimeline([circumpolar]);
    const element = bar(/^3C 390\.3/);
    expect(element.className).toBe('bar bar--open-start bar--open-end');
    expect(element.style.width).toBe('100%');
    expect(within(element).getAllByTestId('transit-tick')).toHaveLength(2);
    expect(element.getAttribute('aria-label')).toBe(
      '3C 390.3, above the limit: always up; transit 18:30 at 61.4°, transit Fri 18:26 at 61.4°.',
    );
  });

  it('orders rows by earliest transit and puts transit-less objects last by start', () => {
    renderTimeline([openEnd, openStart, ordinary, circumpolar]);
    const labels = within(screen.getByRole('list')).getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual(['3C 390.3', 'Taurus A', 'Cygnus A', 'Virgo A']);
  });

  it('puts several passes of one object on the same row', () => {
    const second = makePass({ id: 'tau-a', name: 'Taurus A', aliases: [] }, { start: '2026-12-25T17:00:00Z', end: TO, ends_after_window: true, transits: [] });
    renderTimeline([ordinary, second]);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('draws the now line only while now is inside the window', () => {
    renderTimeline([ordinary], '2026-12-25T00:00:00Z');
    expect(screen.getByTestId('now-line').style.left).toBe('25%');
  });

  it('omits the now line when the window lies in the past or future', () => {
    renderTimeline([ordinary], '2026-12-26T00:00:00Z');
    expect(screen.queryByTestId('now-line')).toBeNull();
  });

  it('selects an object from its row label', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderTimeline([ordinary]);
    await user.click(screen.getByRole('button', { name: 'Taurus A' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('tau-a');
  });

  it('has an empty state', () => {
    renderTimeline([]);
    expect(screen.getByText('No passes above the minimum altitude in this window.')).toBeTruthy();
  });

  it('labels a tick on midnight with the date and marks it as a day boundary', () => {
    renderTimeline([ordinary]);
    const day = screen.getByText('Fri 25 Dec');
    expect(day.className).toContain('timeline__tick-label--day');
    expect(day.style.left).toBe('25%');
    expect(document.querySelectorAll('.timeline__grid--day')).toHaveLength(1);
  });

  it('carries the exact times of each row for the detail line', () => {
    renderTimeline([ordinary]);
    const row = screen.getByRole('listitem');
    const detail = row.querySelector('.timeline__row-detail');
    expect(detail?.textContent).toBe('Taurus A, above the limit: 19:00 \u2013 23:00; transit 21:00 at 82.3°.');
    expect(detail?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Point at a row, or focus its name, for the exact times.')).toBeTruthy();
  });

  describe('with dish pointing on', () => {
    // Taurus A in the fixture transits at 82.3° on the north side.
    const beam: Beam = { pointing: { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 }, latDeg: 51.190437 };

    it('marks the stretch of the pass spent in the beam, around the transit tick', () => {
      renderTimeline([ordinary], FROM, beam);
      const element = bar(/^Taurus A/);
      expect(element.className).toBe('bar bar--in-beam');
      const mark = within(element).getByTestId('beam-interval');
      const left = parseFloat(mark.style.left);
      const width = parseFloat(mark.style.width);
      // About 39 minutes of a 4 h pass, centred on the transit in the middle of the bar.
      expect(width).toBeGreaterThan(15);
      expect(width).toBeLessThan(17.5);
      expect(left + width / 2).toBeCloseTo(50, 1);
      expect(element.getAttribute('aria-label')).toBe(
        'Taurus A, above the limit: 19:00 \u2013 23:00; transit 21:00 at 82.3°; in the beam 20:40 \u2013 21:19.',
      );
      expect(screen.getByText('marked stretch = in the beam')).toBeTruthy();
    });

    it('marks the lower culmination, not the transit, when the dishes point below the pole', () => {
      const belowPole: Beam = { ...beam, pointing: { elevationDeg: 36, direction: 'north', beamWidthDeg: 5 } };
      renderTimeline([CIRCUMPOLAR_PASS], FROM, belowPole);
      const element = bar(/^Polar Source/);
      expect(within(element).getAllByTestId('transit-tick')).toHaveLength(2);
      // 21:00 is 3 h into the window of 24 h.
      const { left, width } = within(element).getByTestId('beam-interval').style;
      expect(parseFloat(left) + parseFloat(width) / 2).toBeCloseTo(12.5, 1);
      expect(element.getAttribute('aria-label')).toMatch(
        /always up; transit Fri 08:58 at 66\.2°, lower culmination 21:00 at 36\.2°; in the beam 20:\d\d \u2013 21:\d\d\.$/,
      );
    });

    it('leaves passes that miss the beam unmarked', () => {
      const south: Beam = { ...beam, pointing: { ...beam.pointing, direction: 'south' } };
      renderTimeline([ordinary], FROM, south);
      const element = bar(/^Taurus A/);
      expect(element.className).toBe('bar');
      expect(within(element).queryByTestId('beam-interval')).toBeNull();
      expect(element.getAttribute('aria-label')).not.toContain('beam');
    });

    it('marks one interval per transit that crosses', () => {
      const wide: Beam = { ...beam, pointing: { elevationDeg: 61, direction: 'north', beamWidthDeg: 5 } };
      renderTimeline([circumpolar], FROM, wide);
      expect(within(bar(/^3C 390\.3/)).getAllByTestId('beam-interval')).toHaveLength(2);
    });

    it('has no legend entry for the beam while pointing is off', () => {
      renderTimeline([ordinary]);
      expect(screen.queryByText('marked stretch = in the beam')).toBeNull();
    });
  });
});

describe('PassTimeline animated time', () => {
  function renderScrubbable(onScrub?: (fraction: number) => void) {
    renderUi(
      <PassTimeline
        from={FROM}
        to={TO}
        passes={[ordinary]}
        nowMs={Date.parse(FROM)}
        tz="utc"
        beam={null}
        selectedId={null}
        onSelect={vi.fn()}
        cursor={<span data-testid="cursor" />}
        {...(onScrub === undefined ? {} : { onScrub })}
      />,
    );
    const scale = screen.getByTestId('timeline-scale');
    // jsdom has no layout: the scale is given the box it would have, 600 px wide from x = 100.
    vi.spyOn(scale, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 0, 600, 24));
    return scale;
  }

  it('draws the cursor it is given across the rows, hidden from assistive technology', () => {
    renderScrubbable(vi.fn());
    const overlay = screen.getByTestId('cursor').closest('li');
    expect(overlay?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText(/animated time; drag along the time axis to move it/)).toBeTruthy();
  });

  it('reports where in the window the pointer is pressed on the time axis, and while it is dragged', () => {
    const onScrub = vi.fn<(fraction: number) => void>();
    const scale = renderScrubbable(onScrub);
    fireEvent.pointerDown(scale, { clientX: 250, buttons: 1 });
    fireEvent.pointerMove(scale, { clientX: 400, buttons: 1 });
    expect(onScrub.mock.calls).toEqual([[0.25], [0.5]]);
  });

  it('keeps the position inside the window when the pointer leaves the axis sideways', () => {
    const onScrub = vi.fn<(fraction: number) => void>();
    const scale = renderScrubbable(onScrub);
    fireEvent.pointerMove(scale, { clientX: 20, buttons: 1 });
    fireEvent.pointerMove(scale, { clientX: 900, buttons: 1 });
    expect(onScrub.mock.calls).toEqual([[0], [1]]);
  });

  it('ignores a pointer that only passes over, or presses another button', () => {
    const onScrub = vi.fn<(fraction: number) => void>();
    const scale = renderScrubbable(onScrub);
    fireEvent.pointerMove(scale, { clientX: 250, buttons: 0 });
    fireEvent.pointerDown(scale, { clientX: 250, buttons: 2 });
    expect(onScrub).not.toHaveBeenCalled();
  });

  it('does nothing on the axis when scrubbing is not offered', () => {
    const scale = renderScrubbable();
    expect(scale.className).toBe('timeline__scale');
    fireEvent.pointerDown(scale, { clientX: 250, buttons: 1 });
    expect(screen.getByText('animated time')).toBeTruthy();
  });
});

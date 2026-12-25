import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Pass } from '../model/types';
import type { WindowBeam } from '../lib/beamSchedule';
import {
  CIRCUMPOLAR_CULMINATIONS,
  CIRCUMPOLAR_PASS,
  CROSSING_IN_PROGRESS,
  makeCrossing,
  makePass,
  makeTransit,
  makeWindowCulmination,
  PASS_IN_PROGRESS,
} from '../test/fixtures';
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
    transits: [
      makeTransit('2026-12-24T18:01:00Z', { alt_deg: 61.4 }),
      makeTransit('2026-12-25T17:57:00Z', { alt_deg: 61.4 }),
    ],
  },
);

function renderTimeline(passes: Pass[], nowIso = FROM, beam: WindowBeam | null = null) {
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
/** The row of an object: what is drawn over its bars lies next to them. */
const row = (name: string) => {
  const item = screen.getByRole('button', { name }).closest('li');
  if (item === null) throw new Error(`no row for ${name}`);
  return within(item);
};

describe('PassTimeline', () => {
  it('draws a closed bar with one transit tick for an ordinary pass', () => {
    renderTimeline([ordinary]);
    const element = bar(/^Taurus A/);
    expect(element.className).toBe('bar');
    // 19:00–23:00 in an 18:00–18:00 window, transit at 21:00.
    expect(element.style.left).toBe('4.167%');
    expect(element.style.width).toBe('16.667%');
    expect(row('Taurus A').getByTestId('transit-tick').style.left).toBe('12.5%');
    expect(element.getAttribute('aria-label')).toBe(
      'Taurus A, above the minimum altitude: 19:00 \u2013 23:00; transit 21:00 at 82.3°.',
    );
  });

  it('marks clipped passes as open-ended and draws no tick when there is no transit', () => {
    renderTimeline([openStart, openEnd]);
    const start = bar(/^Cygnus A/);
    const end = bar(/^Virgo A/);
    expect(start.className).toBe('bar bar--open-start');
    expect(end.className).toBe('bar bar--open-end');
    expect(screen.queryByTestId('transit-tick')).toBeNull();
    expect(start.getAttribute('aria-label')).toContain('Cygnus A, above the minimum altitude: until 20:00;');
    expect(start.getAttribute('title')).toBe(start.getAttribute('aria-label'));
    expect(start.getAttribute('aria-label')).toContain('no transit in this stretch, highest 82.3°');
    expect(end.getAttribute('aria-label')).toContain('Virgo A, above the minimum altitude: from Fri 14:00;');
  });

  it('draws one tick per transit on a circumpolar pass that is open at both ends', () => {
    renderTimeline([circumpolar]);
    const element = bar(/^3C 390\.3/);
    expect(element.className).toBe('bar bar--open-start bar--open-end');
    expect(element.style.width).toBe('100%');
    expect(row('3C 390.3').getAllByTestId('transit-tick')).toHaveLength(2);
    expect(element.getAttribute('aria-label')).toBe(
      '3C 390.3, above the minimum altitude: always up; transit 18:01 at 61.4°, transit Fri 17:57 at 61.4°.',
    );
  });

  it('orders rows by earliest transit and puts transit-less objects last by start', () => {
    renderTimeline([openEnd, openStart, ordinary, circumpolar]);
    const labels = within(screen.getByRole('list'))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels).toEqual(['3C 390.3', 'Taurus A', 'Cygnus A', 'Virgo A']);
  });

  it('puts several passes of one object on the same row', () => {
    const second = makePass(
      { id: 'tau-a', name: 'Taurus A', aliases: [] },
      { start: '2026-12-25T17:00:00Z', end: TO, ends_after_window: true, transits: [] },
    );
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
    const detail = screen.getByRole('listitem').querySelector('.timeline__row-detail');
    expect(detail?.textContent).toBe(
      'Taurus A, above the minimum altitude: 19:00 \u2013 23:00; transit 21:00 at 82.3°.',
    );
    expect(detail?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Point at a row, or focus its name, for the exact times.')).toBeTruthy();
  });

  describe('with dish pointing on', () => {
    const LEGEND = 'marked stretch = in the beam, also below the minimum altitude';
    const beamWith = (...culminations: WindowBeam['culminations']): WindowBeam => ({
      pointing: { elevationDeg: 82, direction: 'north', beamWidthDeg: 5 },
      latDeg: 51.190437,
      culminations,
    });
    const taurus = makeWindowCulmination(ordinary.object);
    /** Place of a mark on the time scale, as percentages of the window. */
    const place = ({ style }: HTMLElement) => ({ left: parseFloat(style.left), width: parseFloat(style.width) });
    const DAY_MINUTES = 1440;

    it('marks the time in the beam, over the bar and around the transit tick', () => {
      renderTimeline([ordinary], FROM, beamWith(taurus));
      const mark = row('Taurus A').getByTestId('beam-interval');
      expect(mark.className).toBe('beam-span');
      // 20:40:20 to 21:19:40 in a window from 18:00.
      expect(place(mark).left).toBeCloseTo((160.33 / DAY_MINUTES) * 100, 2);
      expect(place(mark).width).toBeCloseTo((39.33 / DAY_MINUTES) * 100, 2);
      const tick = row('Taurus A').getByTestId('transit-tick');
      expect(tick.className).toBe('transit-tick transit-tick--in-beam');
      expect(bar(/^Taurus A/).getAttribute('aria-label')).toBe(
        'Taurus A, above the minimum altitude: 19:00 \u2013 23:00; transit 21:00 at 82.3°; in the beam 20:40 \u2013 21:19.',
      );
      expect(screen.getByText(LEGEND)).toBeTruthy();
    });

    it('marks the lower culmination, not the transit, when the dishes point below the pole', () => {
      renderTimeline([CIRCUMPOLAR_PASS], FROM, beamWith(...CIRCUMPOLAR_CULMINATIONS));
      const ticks = row('Polar Source').getAllByTestId('transit-tick');
      expect(ticks.map(({ className }) => className.includes('in-beam')).sort()).toEqual([false, true]);
      const { left, width } = place(row('Polar Source').getByTestId('beam-interval'));
      // 21:00 is 3 h into the window of 24 h.
      expect(left + width / 2).toBeCloseTo(12.5, 2);
      expect(bar(/^Polar Source/).getAttribute('aria-label')).toMatch(
        /always up; transit Fri 08:58 at 66\.2°, lower culmination 21:00 at 36\.2°; in the beam 20:21 \u2013 21:38\.$/,
      );
    });

    it('marks the rest of a crossing whose transit was before the window, without a tick for that transit', () => {
      renderTimeline([PASS_IN_PROGRESS], FROM, beamWith(CROSSING_IN_PROGRESS));
      const mark = row('Cassiopeia A').getByTestId('beam-interval');
      expect(mark.className).toBe('beam-span beam-span--open-start');
      expect(place(mark).left).toBe(0);
      // Until 18:09:40.
      expect(place(mark).width).toBeCloseTo((9.67 / DAY_MINUTES) * 100, 2);
      expect(row('Cassiopeia A').queryByTestId('transit-tick')).toBeNull();
      expect(bar(/^Cassiopeia A/).getAttribute('aria-label')).toBe(
        'Cassiopeia A, above the minimum altitude: until 23:00; no transit in this stretch, highest 82.3°; ' +
          'in the beam 17:30 \u2013 18:09, began before the window.',
      );
    });

    it('gives a crossing below the minimum altitude a row and a description of its own', () => {
      renderTimeline([], FROM, beamWith({ ...taurus, below_min_alt: true }));
      const mark = bar(/^Taurus A/);
      expect(mark.className).toBe('beam-span beam-span--alone');
      expect(mark.getAttribute('aria-label')).toBe(
        'Taurus A: transit 21:00 at 82.3°; in the beam 20:40 \u2013 21:19, below your minimum altitude.',
      );
      expect(row('Taurus A').getAllByTestId('transit-tick')).toHaveLength(1);
    });

    it('marks a crossing up to the end of the window when it goes on after it', () => {
      const late = makeWindowCulmination(ordinary.object, {
        transit: makeTransit('2026-12-25T18:10:00Z'),
        crossing: makeCrossing('2026-12-25T17:45:36Z', '2026-12-25T18:34:24Z'),
        ends_after_window: true,
      });
      renderTimeline([], FROM, beamWith(late));
      const mark = bar(/^Taurus A/);
      expect(mark.className).toContain('beam-span--open-end');
      expect(place(mark)).toEqual({ left: 99, width: 1 });
      expect(mark.getAttribute('aria-label')).toMatch(/continues beyond the window\.$/);
      expect(row('Taurus A').queryByTestId('transit-tick')).toBeNull();
    });

    it('marks the whole window for a source that never leaves the beam', () => {
      const stays = makeWindowCulmination(CIRCUMPOLAR_PASS.object, {
        transit: makeTransit('2026-12-25T08:58:02Z', { alt_deg: 66.2 }),
        crossing: { kind: 'stays' },
        starts_before_window: true,
        ends_after_window: true,
      });
      renderTimeline([CIRCUMPOLAR_PASS], FROM, beamWith(stays));
      const mark = row('Polar Source').getByTestId('beam-interval');
      expect(place(mark)).toEqual({ left: 0, width: 100 });
      expect(mark.className).toBe('beam-span');
      expect(bar(/^Polar Source/).getAttribute('aria-label')).toMatch(/; stays in the beam\.$/);
    });

    it('leaves passes that miss the beam unmarked', () => {
      renderTimeline([ordinary], FROM, beamWith({ ...taurus, crossing: { kind: 'miss' } }));
      expect(screen.queryByTestId('beam-interval')).toBeNull();
      expect(row('Taurus A').getByTestId('transit-tick').className).toBe('transit-tick');
      expect(bar(/^Taurus A/).getAttribute('aria-label')).not.toContain('beam');
    });

    it('marks every crossing of the window', () => {
      const culminations = circumpolar.transits.map((transit) =>
        makeWindowCulmination(circumpolar.object, {
          transit,
          crossing: makeCrossing(transit.time, new Date(Date.parse(transit.time) + 60_000).toISOString()),
        }),
      );
      renderTimeline([circumpolar], FROM, beamWith(...culminations));
      expect(row('3C 390.3').getAllByTestId('beam-interval')).toHaveLength(2);
    });

    it('hides the legend entry for the beam, but keeps its room, while pointing is off', () => {
      renderTimeline([ordinary]);
      expect(getComputedStyle(screen.getByText(LEGEND)).visibility).toBe('hidden');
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

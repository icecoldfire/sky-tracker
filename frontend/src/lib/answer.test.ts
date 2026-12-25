import { describe, expect, it } from 'vitest';
import { SkyDataError } from '../skyData/skyData';
import type { Pointing } from '../astro/pointing';
import { beamStandingOf, failureNow, standingOf, standingWithMarks } from './answer';
import type { Outcome, Settings } from './answer';

const SOUTH: Pointing = { elevationDeg: 60, direction: 'south', beamWidthDeg: 5 };
const NORTH: Pointing = { ...SOUTH, direction: 'north' };
const ASKED: Settings = { place: 'station', plan: 'live, 24 h', pointing: SOUTH };
const OTHER_PLACE: Settings = { ...ASKED, place: 'garden' };
const OTHER_PLAN: Settings = { ...ASKED, plan: 'live, 48 h' };
const OTHER_POINTING: Settings = { ...ASKED, pointing: NORTH };
const OFF: Settings = { ...ASKED, pointing: null };
const ERROR = new SkyDataError('engine', { code: 'engine_failed', detail: null });

const outcome = (answered: Settings | null, failed: Settings | null = null): Outcome<string> => ({
  answer: answered ? { settings: answered, data: 'the sky' } : undefined,
  failure: failed ? { settings: failed, error: ERROR } : undefined,
});

describe('standings', () => {
  it.each([
    { given: 'nothing yet', of: outcome(null), rest: 'first', beam: 'first' },
    { given: 'a failure and nothing else', of: outcome(null, ASKED), rest: 'failed', beam: 'failed' },
    { given: 'the answer', of: outcome({ ...ASKED, pointing: { ...SOUTH } }), rest: 'current', beam: 'current' },
    { given: 'one for another place', of: outcome(OTHER_PLACE), rest: 'updating', beam: 'updating' },
    { given: 'one for another place, and a failure', of: outcome(OTHER_PLACE, ASKED), rest: 'failed', beam: 'failed' },
    { given: 'one for another plan', of: outcome(OTHER_PLAN), rest: 'updating', beam: 'updating' },
    { given: 'one for another plan, and a failure', of: outcome(OTHER_PLAN, ASKED), rest: 'current', beam: 'current' },
    { given: 'one for another pointing', of: outcome(OTHER_POINTING), rest: 'current', beam: 'updating' },
    {
      given: 'one for another pointing, and a failure',
      of: outcome(OTHER_POINTING, ASKED),
      rest: 'current',
      beam: 'failed',
    },
    { given: 'one without a pointing', of: outcome(OFF), rest: 'current', beam: 'updating' },
    // The failure is of the question before: this one is still on its way.
    { given: 'an old answer and an old failure', of: outcome(OTHER_POINTING, OFF), rest: 'current', beam: 'updating' },
    { given: 'only the failure of another question', of: outcome(null, OTHER_PLACE), rest: 'first', beam: 'first' },
  ])('given $given: $rest, and $beam for the beam', ({ of, rest, beam }) => {
    expect(standingOf(ASKED, of)).toBe(rest);
    expect(beamStandingOf(ASKED, of)).toBe(beam);
  });

  it('do not mind an answer with a pointing while the pointing is off', () => {
    expect(beamStandingOf(OFF, outcome(ASKED))).toBe('current');
  });

  it('count a failure only for the question that is asked now', () => {
    expect(failureNow(ASKED, outcome(null, { ...ASKED, pointing: { ...SOUTH } }))).toBe(ERROR);
    expect(failureNow(ASKED, outcome(null, OTHER_POINTING))).toBeUndefined();
  });

  it.each([
    ['current', 'updating', 'updating'],
    ['current', 'failed', 'current'],
    ['updating', 'failed', 'updating'],
    ['failed', 'failed', 'failed'],
  ] as const)('of a part that also marks the beam: %s with marks that are %s is %s', (rest, beam, expected) => {
    expect(standingWithMarks(rest, beam)).toBe(expected);
  });
});

import type { ReactNode } from 'react';
import type { Standing } from '../lib/answer';
import './Answer.css';

interface AnswerProps {
  standing: Standing;
  /** Holds the place, at about the right size, until there is something to show. */
  skeleton: ReactNode;
  /** Said in the place of the answer when there is none that may be shown. */
  failure: ReactNode;
  /** What was worked out; undefined while there is no answer at all. */
  children: ReactNode;
}

/**
 * The place of something that is worked out. Whatever the state of the calculation, the place keeps
 * its size and its content stays mounted:
 *
 * - while a new answer is under way the last one stays, marked as busy, and dimmed if the wait is
 *   long enough to see;
 * - when there is no answer that may be shown, the content is hidden but keeps its room, and the
 *   failure is laid over it.
 */
export function Answer({ standing, skeleton, failure, children }: AnswerProps) {
  const failed = standing === 'failed';
  const busy = standing === 'updating' || standing === 'first';
  return (
    <div className={`answer answer--${standing}`} aria-busy={busy}>
      {/* Hidden this way it also leaves the tab order and the accessibility tree. */}
      <div className="answer__content" style={failed ? { visibility: 'hidden' } : undefined}>
        {children ?? skeleton}
      </div>
      {failed && <div className="answer__failure">{failure}</div>}
    </div>
  );
}

/** Holds the height of a line of text where there is none yet. */
export const BLANK = '\u00a0';

/** Empty rows of a table, as high as those with text, for as many as a list usually has. */
export function RowsSkeleton({ rows }: { rows: number }) {
  return (
    <table className="skeleton" aria-hidden="true">
      <tbody>
        {Array.from({ length: rows }, (_, row) => (
          <tr key={row}>
            <td>{BLANK}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

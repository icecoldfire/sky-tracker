import './Working.css';

/**
 * Turns beside a heading while the calculation behind the section takes long. Its room is always
 * there, so that nothing moves when it appears.
 */
export function WorkingMark({ slow }: { slow: boolean }) {
  return (
    <span className={`working-mark${slow ? ' working-mark--on' : ''}`} aria-hidden="true" data-testid="working-mark" />
  );
}

/** Says to a screen reader what is taking long; `text` is null while nothing is. */
export function WorkingStatus({ text }: { text: string | null }) {
  return (
    <p className="visually-hidden" role="status">
      {text}
    </p>
  );
}

import { DASH } from '../lib/format';

interface NoValueProps {
  /** What the dash stands for, read out by screen readers instead of the dash. */
  label: string;
}

/** An em dash for a value that does not exist, with a spoken explanation. */
export function NoValue({ label }: NoValueProps) {
  return (
    <span className="no-value">
      <span aria-hidden="true">{DASH}</span>
      <span className="visually-hidden">{label}</span>
    </span>
  );
}

import { useId } from 'react';
import type { ReactNode } from 'react';
import './ControlGroup.css';

interface ControlGroupProps {
  title: string;
  /** The group is about the dish beam: its title takes the beam colour. */
  beam?: boolean;
  children: ReactNode;
}

/** A titled group of controls in the planning column. */
export function ControlGroup({ title, beam = false, children }: ControlGroupProps) {
  const id = useId();
  return (
    <div className="control-group" role="group" aria-labelledby={id}>
      <h2 id={id} className={`label${beam ? ' label--beam' : ''}`}>
        {title}
      </h2>
      {children}
    </div>
  );
}

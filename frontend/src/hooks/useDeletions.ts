import { useState } from 'react';
import { toSkyDataError } from '../skyData/skyData';
import type { SkyDataError } from '../skyData/skyData';

/** A deletion that is under way, or that failed. */
export type Deletion = { status: 'pending' } | { status: 'error'; error: SkyDataError };

interface Deletions {
  /** What became of the deletion of an object; undefined when none was begun, or once it is done. */
  of: (id: string) => Deletion | undefined;
  /** Deletes an object, unless that is already under way. */
  begin: (id: string) => void;
}

const NONE: ReadonlyMap<string, Deletion> = new Map();
const PENDING: Deletion = { status: 'pending' };

/**
 * The deletions the user has confirmed, by object. Unlike a run of `useAction` a deletion is never
 * aborted, and it reports whatever the page shows by then: any number can be under way, each is
 * followed by `onDeleted` when it is done, and one that fails is kept until it is tried again.
 */
export function useDeletions(perform: (id: string) => Promise<void>, onDeleted: (id: string) => void): Deletions {
  const [deletions, setDeletions] = useState(NONE);

  const note = (id: string, deletion: Deletion | null) => {
    setDeletions((all) => {
      const next = new Map(all);
      if (deletion === null) next.delete(id);
      else next.set(id, deletion);
      return next;
    });
  };

  return {
    of: (id) => deletions.get(id),
    begin: (id) => {
      if (deletions.get(id)?.status === 'pending') return;
      note(id, PENDING);
      perform(id).then(
        () => {
          note(id, null);
          onDeleted(id);
        },
        (e: unknown) => {
          note(id, { status: 'error', error: toSkyDataError(e) });
        },
      );
    },
  };
}

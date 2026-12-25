import { useEffect, useMemo, useState } from 'react';
import type { InstantPosition } from '../astro/service';
import { usePlaybackValue } from '../hooks/usePlayback';
import type { Pointing } from '../astro/pointing';
import { toInstant } from '../lib/format';
import { createLatestOnly } from '../lib/latestOnly';
import type { PlaybackController } from '../lib/playbackController';
import type { Observer, Position } from '../model/types';
import { useSkyData } from '../skyData/context';
import { SkyDome } from './SkyDome';

/** Where the objects were found to be at one instant, for one observer. */
interface Moved {
  observer: Observer;
  byId: ReadonlyMap<string, InstantPosition>;
}

/**
 * `positions` moved to where `moved` found the objects: place and whether that is above the
 * limit; everything else (next transit, rise and set) stays as it was worked out. An object
 * `moved` does not know stays where it was.
 */
function moveTo(positions: readonly Position[], moved: Moved, minAlt: number): Position[] {
  return positions.map((position) => {
    const instant = moved.byId.get(position.object.id);
    if (instant === undefined) return position;
    const { ra_deg, dec_deg, alt_deg, az_deg, hour_angle_deg } = instant;
    return { ...position, ra_deg, dec_deg, alt_deg, az_deg, hour_angle_deg, is_up: alt_deg >= minAlt };
  });
}

interface LiveDomeProps {
  controller: PlaybackController;
  /** The objects to plot, as worked out for the time the tables show; undefined while there are none. */
  positions: readonly Position[] | undefined;
  observer: Observer;
  /** Start of the planned window; the dome shows this instant plus the animated offset. */
  planMs: number;
  minAlt: number;
  beam: Pointing | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The sky dome at the animated time. For every frame the positions of the plotted objects are
 * asked for; one such calculation runs at a time and takes about a millisecond, so the markers
 * are at most a frame behind the read-out. While the animation plays, the labels are placed for
 * the coarser time the controller hands out a few times a second, so that they hold still.
 */
export function LiveDome({
  controller,
  positions,
  observer,
  planMs,
  minAlt,
  beam,
  selectedId,
  onSelect,
}: LiveDomeProps) {
  const skyData = useSkyData();
  const offsetMs = usePlaybackValue(controller, (s) => s.offsetMs);
  const coarseOffsetMs = usePlaybackValue(controller, (s) => s.coarseOffsetMs);
  const playing = usePlaybackValue(controller, (s) => s.playing);
  const timeMs = planMs + offsetMs;

  const [moved, setMoved] = useState<Moved | null>(null);
  const [latest] = useState(() =>
    createLatestOnly<Moved>(setMoved, () => {
      // No positions for this instant (it lies outside the years that are covered, or the
      // calculation failed): the dome shows the objects where the tables have them.
      setMoved(null);
    }),
  );
  const objects = useMemo(() => positions?.map((position) => position.object), [positions]);
  useEffect(() => {
    if (objects === undefined) return;
    latest.run(async (signal) => {
      const found = await skyData.positions(objects, { ...observer, time: new Date(timeMs) }, signal);
      return { observer, byId: new Map(found.map((instant) => [instant.id, instant])) };
    });
  }, [latest, skyData, objects, observer, timeMs]);
  useEffect(
    () => () => {
      latest.cancel();
    },
    [latest],
  );

  const current = useMemo(
    // An answer for another observer is of no use here; the one for this observer is on its way.
    () => (positions && moved?.observer === observer ? moveTo(positions, moved, minAlt) : positions),
    [moved, observer, positions, minAlt],
  );
  const [held, setHeld] = useState({ coarseOffsetMs, positions: current });
  if (held.coarseOffsetMs !== coarseOffsetMs) setHeld({ coarseOffsetMs, positions: current });

  return (
    <SkyDome
      positions={current}
      labelPositions={playing ? held.positions : current}
      minAlt={minAlt}
      timeIso={toInstant(new Date(timeMs))}
      beam={beam}
      selectedId={selectedId}
      onSelect={onSelect}
    />
  );
}

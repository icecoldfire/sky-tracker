import { usePlaybackValue } from '../hooks/usePlayback';
import type { PlaybackController } from '../lib/playbackController';

const PERCENT = 100;

interface TimelineCursorProps {
  controller: PlaybackController;
}

/**
 * The animated time on the pass timeline: a line across all rows that moves with the playback.
 * Not drawn while the animation rests at the start of the window.
 */
export function TimelineCursor({ controller }: TimelineCursorProps) {
  const offsetMs = usePlaybackValue(controller, (s) => s.offsetMs);
  const windowMs = usePlaybackValue(controller, (s) => s.windowMs);
  const playing = usePlaybackValue(controller, (s) => s.playing);
  if ((offsetMs === 0 && !playing) || windowMs <= 0) return null;
  return (
    <span
      className="timeline__cursor"
      data-testid="timeline-cursor"
      style={{ left: `${(offsetMs / windowMs) * PERCENT}%` }}
    />
  );
}

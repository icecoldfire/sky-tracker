/**
 * How many rows the sections get for the built-in catalogue at the station, with the settings the
 * page starts with: the room they are given before the first answer. The days of the schedule are
 * the two calendar days that a window of 24 hours touches.
 */
export const USUAL_ROWS = {
  timeline: 41,
  objects: 49,
  /** The objects with other names, which stand on a second line. */
  aliased: 40,
  schedule: [20, 21],
  scheduleInBeam: [2, 2],
} as const;

// How far ahead events are looked for. A module of its own, so that the user interface can name the
// limits without loading the calculations.

/**
 * Span over which a moving body is classified and its next transit is looked for, days.
 * Two days always contain an upper culmination, even for the Moon (one every 24 h 50 m).
 */
export const MOVING_SEARCH_DAYS = 2;

/**
 * How far ahead the next rise or set of a moving body is searched for when it does not occur
 * within two days (polar latitudes), days. Covers a full lunar month.
 */
export const EXTENDED_SEARCH_DAYS = 30;

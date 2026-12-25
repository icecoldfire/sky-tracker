// How far ahead events are looked for. A module of its own, so that the user interface can name the
// limit without loading the calculations.

/**
 * How far ahead the next rise or set of a moving body is searched for when it does not occur
 * within two days (polar latitudes), days. Covers a full lunar month.
 */
export const EXTENDED_SEARCH_DAYS = 30;

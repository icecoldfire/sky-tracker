// How far what the sky says of an object's `visibility` holds.

import { MOVING_SEARCH_DAYS } from '../astro/limits';
import { HOURS_PER_DAY } from '../astro/time';
import type { SkyObject } from '../model/types';

/** How far ahead the Sun, the Moon and the planets are said to rise and set, always or never. */
export const MOVING_SEARCH_HOURS = MOVING_SEARCH_DAYS * HOURS_PER_DAY;

/** Whether the object stays where it is among the stars, so that "always" and "never" hold for any time. */
export const isFixed = (object: SkyObject): boolean => object.source !== 'solar_system';

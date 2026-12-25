import { searchTerms } from '../i18n/catalogText';
import type { ObjectKind, Pass, Position, SkyObject } from '../model/types';

export interface Filters {
  /** Free text over all names, in every language of the app (case/diacritic/space-insensitive). */
  query: string;
  /** Selected kinds; empty means "all kinds". */
  kinds: ObjectKind[];
  /** Only objects that reach the minimum altitude; see `reachingObjects`. */
  reachableOnly: boolean;
  /** Minimum 1.4 GHz flux in Jy; null = no limit. Objects with unknown flux fail a limit. */
  minFluxJy: number | null;
}

export const DEFAULT_FILTERS: Filters = {
  query: '',
  kinds: [],
  reachableOnly: false,
  minFluxJy: null,
};

export function filtersActive(f: Filters): boolean {
  return f.query.trim() !== '' || f.kinds.length > 0 || f.reachableOnly || f.minFluxJy !== null;
}

/**
 * Lower-cases, strips diacritics and keeps only letters and digits (of any script) and "+", so
 * that "cas a" matches "Cas-A".
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+]/gu, '');
}

/**
 * Whether `query` is part of one of the names. An empty query matches everything; one of nothing
 * but punctuation matches nothing, since no name can contain it.
 */
function matchesQuery(names: readonly string[], query: string): boolean {
  if (query.trim() === '') return true;
  const wanted = normalizeText(query);
  return wanted !== '' && names.some((name) => normalizeText(name).includes(wanted));
}

/**
 * The ids of the objects that reach the minimum altitude: at some moment of the planned window,
 * which is what a pass is, or else according to the sky. That says it of a fixed source for any
 * time, and of a moving body for the days it looks ahead, which may be more or less than the window.
 */
export function reachingObjects(
  positions: readonly Position[] | undefined,
  passes: readonly Pass[] | undefined,
): ReadonlySet<string> {
  const inSky = (positions ?? []).filter((position) => position.visibility !== 'never');
  return new Set([...inSky, ...(passes ?? [])].map(({ object }) => object.id));
}

/** Whether an object is shown. `reaching` are the objects that reach the minimum altitude. */
function matchesObject(object: SkyObject, f: Filters, reaching: ReadonlySet<string>): boolean {
  if (!matchesQuery(searchTerms(object), f.query)) return false;
  if (f.kinds.length > 0 && !f.kinds.includes(object.kind)) return false;
  if (f.reachableOnly && !reaching.has(object.id)) return false;
  if (f.minFluxJy !== null) {
    if (object.flux_jy_1400 === null || object.flux_jy_1400 < f.minFluxJy) return false;
  }
  return true;
}

/**
 * What belongs to the objects that are shown: positions, passes and culminations alike, so that
 * every part of the page shows the same objects.
 */
export function filterByObject<T extends { readonly object: SkyObject }>(
  items: readonly T[],
  f: Filters,
  reaching: ReadonlySet<string>,
): T[] {
  return items.filter(({ object }) => matchesObject(object, f, reaching));
}

export type SortKey =
  'name' | 'kind' | 'alt' | 'az' | 'hour_angle' | 'transit_alt' | 'next_transit' | 'rise_set' | 'flux';

type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

/** Direction a column starts in when first clicked. */
export const DEFAULT_SORT_DIRECTION: Record<SortKey, SortDirection> = {
  name: 'asc',
  kind: 'asc',
  alt: 'desc',
  az: 'asc',
  hour_angle: 'asc',
  transit_alt: 'desc',
  next_transit: 'asc',
  rise_set: 'asc',
  flux: 'desc',
};

/** The instant shown in the rise/set column: next set when up, next rise otherwise. */
export function nextRiseSetEvent(p: Position): { type: 'rise' | 'set'; time: string } | null {
  if (p.visibility !== 'rises_and_sets') return null;
  if (p.is_up) return p.next_set === null ? null : { type: 'set', time: p.next_set };
  return p.next_rise === null ? null : { type: 'rise', time: p.next_rise };
}

type SortValue = number | string | null;

/** How a language names the kinds and orders text. */
export interface SortText {
  locale: string;
  kindLabel: (kind: ObjectKind) => string;
}

function sortValue(p: Position, key: SortKey, { kindLabel }: SortText): SortValue {
  switch (key) {
    case 'name':
      return p.object.name;
    case 'kind':
      return kindLabel(p.object.kind);
    case 'alt':
      return p.alt_deg;
    case 'az':
      return p.az_deg;
    case 'hour_angle':
      return p.hour_angle_deg;
    case 'transit_alt':
      return p.transit_alt_deg;
    case 'next_transit':
      return Date.parse(p.next_transit);
    case 'rise_set': {
      const e = nextRiseSetEvent(p);
      return e ? Date.parse(e.time) : null;
    }
    case 'flux':
      return p.object.flux_jy_1400;
  }
}

/** Stable sort; null/unknown values always go last regardless of direction. */
export function sortPositions(positions: readonly Position[], sort: SortState, text: SortText): Position[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  const collator = new Intl.Collator(text.locale, { numeric: true, sensitivity: 'base' });
  const compare = (a: number | string, b: number | string): number =>
    typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return positions
    .map((p, index) => ({ p, index, v: sortValue(p, sort.key, text) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) {
        if (a.v === null && b.v === null) return a.index - b.index;
        return a.v === null ? 1 : -1;
      }
      const cmp = compare(a.v, b.v);
      return cmp !== 0 ? cmp * factor : a.index - b.index;
    })
    .map((x) => x.p);
}

/** The objects whose next upper transit reaches `minAltDeg`, soonest first. */
export function byNextTransit(positions: readonly Position[], minAltDeg: number): Position[] {
  return positions
    .filter((p) => p.transit_alt_deg >= minAltDeg)
    .sort((a, b) => Date.parse(a.next_transit) - Date.parse(b.next_transit));
}

/** Shortest of name/aliases, for cramped labels ("Cas A" rather than "Cassiopeia A"). */
export function shortName(object: SkyObject): string {
  let best = object.name;
  for (const alias of object.aliases) {
    if (alias.length > 0 && alias.length < best.length) best = alias;
  }
  return best;
}

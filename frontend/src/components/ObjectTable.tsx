import { useMemo, useState } from 'react';
import { EXTENDED_SEARCH_DAYS } from '../astro/limits';
import { isFixed, MOVING_SEARCH_HOURS } from '../lib/visibility';
import type { Position } from '../model/types';
import { useI18n } from '../i18n/context';
import { DEFAULT_SORT_DIRECTION, nextRiseSetEvent, sortPositions } from '../lib/filter';
import type { SortKey, SortState } from '../lib/filter';
import type { TimeZoneMode } from '../lib/format';
import { KindIcon } from './KindGlyph';
import { NoValue } from './NoValue';
import './ObjectTable.css';

interface Column {
  key: SortKey;
  numeric: boolean;
}

const COLUMNS: readonly Column[] = [
  { key: 'name', numeric: false },
  { key: 'kind', numeric: false },
  { key: 'alt', numeric: true },
  { key: 'az', numeric: true },
  { key: 'hour_angle', numeric: false },
  { key: 'transit_alt', numeric: true },
  { key: 'next_transit', numeric: true },
  { key: 'rise_set', numeric: false },
  { key: 'flux', numeric: true },
];

const INITIAL_SORT: SortState = { key: 'alt', direction: 'desc' };
const MAX_ALIASES_SHOWN = 2;
const ARROW = { asc: '\u25B2', desc: '\u25BC', none: '\u2195' } as const;

type ObjectStatus = 'up' | 'low' | 'down';

function statusOf(p: Position): ObjectStatus {
  if (p.is_up) return 'up';
  return p.alt_deg > 0 ? 'low' : 'down';
}

interface RiseSetProps {
  position: Position;
  minAlt: number;
  reference: string;
  tz: TimeZoneMode;
}

/**
 * "always up" / "never above N°" come from `visibility` alone, which looks only so far ahead for a
 * moving body; a missing time is a dash.
 */
function RiseSet({ position, minAlt, reference, tz }: RiseSetProps) {
  const { t, format } = useI18n();
  const limit = format.deg(minAlt, 0);
  const fixed = isFixed(position.object);
  if (position.visibility === 'always')
    return fixed ? t('table.always') : t('table.alwaysFor', { hours: MOVING_SEARCH_HOURS });
  if (position.visibility === 'never') {
    return fixed ? t('table.never', { limit }) : t('table.neverFor', { limit, hours: MOVING_SEARCH_HOURS });
  }
  const event = nextRiseSetEvent(position);
  if (!event)
    return <NoValue label={t(position.is_up ? 'table.noSet' : 'table.noRise', { count: EXTENDED_SEARCH_DAYS })} />;
  const time = format.clockRelative(event.time, reference, tz);
  return t(event.type === 'set' ? 'table.sets' : 'table.rises', { time });
}

interface ObjectTableProps {
  positions: readonly Position[];
  /** Instant of the positions (ISO). */
  timeIso: string;
  minAlt: number;
  tz: TimeZoneMode;
  zoneName: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function ObjectTable({ positions, timeIso, minAlt, tz, zoneName, selectedId, onSelect }: ObjectTableProps) {
  const { t, format, locale } = useI18n();
  const [sort, setSort] = useState<SortState>(INITIAL_SORT);
  const rows = useMemo(
    () => sortPositions(positions, sort, { locale, kindLabel: (kind) => t(`kinds.${kind}`) }),
    [positions, sort, locale, t],
  );

  const toggleSort = (key: SortKey) => {
    setSort((s) =>
      s.key === key
        ? { key, direction: s.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: DEFAULT_SORT_DIRECTION[key] },
    );
  };

  if (rows.length === 0) {
    return <p className="empty">{t('table.empty')}</p>;
  }

  return (
    <div className="table-scroll">
      <table className="objects">
        <caption className="visually-hidden">{t('table.caption', { zone: zoneName })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('table.status')}</th>
            {COLUMNS.map((col) => {
              const active = sort.key === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={col.numeric ? 'is-num' : undefined}
                  aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    className="sort"
                    title={t(`table.columns.${col.key}.hint`)}
                    onClick={() => {
                      toggleSort(col.key);
                    }}
                  >
                    <span>{t(`table.columns.${col.key}.text`)}</span>
                    <span className="sort__arrow" aria-hidden="true">
                      {active ? ARROW[sort.direction] : ARROW.none}
                    </span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const { object } = p;
            const status = statusOf(p);
            const selected = object.id === selectedId;
            return (
              <tr key={object.id} className={`row row--${status}${selected ? ' row--selected' : ''}`}>
                <td>
                  <span className={`status status--${status}`}>{t(`table.statuses.${status}`)}</span>
                </td>
                <th scope="row">
                  <button
                    type="button"
                    className="row__name"
                    aria-pressed={selected}
                    onClick={() => {
                      onSelect(object.id);
                    }}
                  >
                    {object.name}
                  </button>
                  {object.aliases.length > 0 && (
                    <span className="row__aliases">{object.aliases.slice(0, MAX_ALIASES_SHOWN).join(', ')}</span>
                  )}
                </th>
                <td>
                  <span className="kind">
                    <KindIcon kind={object.kind} />
                    <span>{t(`kinds.${object.kind}`)}</span>
                  </span>
                </td>
                <td className="is-num">{format.deg(p.alt_deg)}</td>
                <td className="is-num">
                  {format.deg(p.az_deg)} <span className="unit">{format.compass(p.az_deg)}</span>
                </td>
                <td className="num">{format.transitPhrase(p.hour_angle_deg, timeIso, p.next_transit)}</td>
                <td className="is-num is-key">{format.deg(p.transit_alt_deg)}</td>
                <td className="is-num is-key">{format.clockRelative(p.next_transit, timeIso, tz)}</td>
                <td className="num">
                  <RiseSet position={p} minAlt={minAlt} reference={timeIso} tz={tz} />
                </td>
                <td className="is-num">{format.flux(object.flux_jy_1400)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

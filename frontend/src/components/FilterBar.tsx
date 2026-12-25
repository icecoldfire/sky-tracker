import { useId, useState } from 'react';
import type { ObjectKind } from '../model/types';
import { useI18n } from '../i18n/context';
import { DEFAULT_FILTERS, filtersActive } from '../lib/filter';
import type { Filters } from '../lib/filter';
import { parseFlux } from '../lib/objectForm';
import { KindIcon } from './KindGlyph';
import './FilterBar.css';

const KIND_ICON_SIZE = 13;

interface FilterBarProps {
  filters: Filters;
  onChange: (next: Filters) => void;
  /** Kinds to offer (those present in the catalogue), in the order to show them. */
  kinds: readonly ObjectKind[];
  minAlt: number;
  /** For the "12 of 18 objects" summary; undefined until the sky is known. */
  counts: { shown: number; total: number } | undefined;
}

export function FilterBar({ filters, onChange, kinds, minAlt, counts }: FilterBarProps) {
  const { t, format, problem } = useI18n();
  const id = useId();
  /** The minimum flux as typed; `filters` has the number it stands for. */
  const [fluxText, setFluxText] = useState('');
  const flux = parseFlux(fluxText);
  const fluxProblem = flux?.ok === false ? flux.error : null;

  const toggleKind = (kind: ObjectKind) => {
    const has = filters.kinds.includes(kind);
    onChange({
      ...filters,
      kinds: has ? filters.kinds.filter((k) => k !== kind) : [...filters.kinds, kind],
    });
  };

  return (
    <form
      className="filters"
      role="search"
      aria-label={t('show.filters')}
      onSubmit={(e) => {
        e.preventDefault();
      }}
    >
      <div className="filters__row">
        <div className="field">
          <label htmlFor={`${id}-q`}>{t('show.search')}</label>
          <input
            id={`${id}-q`}
            type="search"
            value={filters.query}
            placeholder={t('show.searchExample')}
            onChange={(e) => {
              onChange({ ...filters, query: e.target.value });
            }}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-flux`}>{t('show.minFlux')}</label>
          <input
            id={`${id}-flux`}
            className="num"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={fluxText}
            placeholder={t('show.anyFlux')}
            aria-invalid={fluxProblem !== null}
            aria-describedby={fluxProblem === null ? undefined : `${id}-flux-error`}
            onChange={(e) => {
              setFluxText(e.target.value);
              const typed = parseFlux(e.target.value);
              onChange({ ...filters, minFluxJy: typed?.ok === true && typed.value > 0 ? typed.value : null });
            }}
          />
          {fluxProblem !== null && (
            <p id={`${id}-flux-error`} className="field__help field__help--error">
              {problem(fluxProblem)}
            </p>
          )}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={filters.reachableOnly}
            onChange={(e) => {
              onChange({ ...filters, reachableOnly: e.target.checked });
            }}
          />
          <span>{t('show.reachable', { limit: format.deg(minAlt, 0) })}</span>
        </label>
      </div>

      <fieldset className="filters__kinds">
        <legend>
          {filters.kinds.length === 0
            ? t('show.kindsAll')
            : t('show.kindsSelected', { selected: filters.kinds.length })}
        </legend>
        {kinds.map((kind) => (
          <label key={kind} className="check filters__kind">
            <input
              type="checkbox"
              checked={filters.kinds.includes(kind)}
              onChange={() => {
                toggleKind(kind);
              }}
            />
            <KindIcon kind={kind} size={KIND_ICON_SIZE} />
            <span>{t(`kinds.${kind}`)}</span>
          </label>
        ))}
      </fieldset>

      <div className="filters__summary">
        <span className="num" aria-live="polite">
          {counts === undefined ? '' : t('show.count', counts)}
        </span>
        {filtersActive(filters) && (
          <button
            type="button"
            className="btn btn--quiet"
            onClick={() => {
              setFluxText('');
              onChange(DEFAULT_FILTERS);
            }}
          >
            {t('show.clear')}
          </button>
        )}
      </div>
    </form>
  );
}

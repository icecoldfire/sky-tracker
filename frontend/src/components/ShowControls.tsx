import { useId } from 'react';
import type { ObjectKind } from '../model/types';
import { useI18n } from '../i18n/context';
import type { Filters } from '../lib/filter';
import { MIN_ALT_MAX, MIN_ALT_MIN } from '../lib/settings';
import { ControlGroup } from './ControlGroup';
import { FilterBar } from './FilterBar';
import './ShowControls.css';

/** The panels the two buttons at the foot of the group open. */
export type ObjectsPanel = 'add' | 'transfer';

interface ShowControlsProps {
  minAlt: number;
  onMinAltChange: (value: number) => void;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
  /** Kinds to offer (those present in the catalogue), in the order to show them. */
  kinds: readonly ObjectKind[];
  /** The altitude limit the shown data was worked out for. */
  dataMinAlt: number;
  /** Objects that pass the filters, and all of them; undefined until the sky is known. */
  counts: { shown: number; total: number } | undefined;
  openPanel: ObjectsPanel | null;
  onPanelToggle: (panel: ObjectsPanel) => void;
}

/** What is shown: the altitude limit, the filters, and the user's own objects. */
export function ShowControls({
  minAlt,
  onMinAltChange,
  filters,
  onFiltersChange,
  kinds,
  dataMinAlt,
  counts,
  openPanel,
  onPanelToggle,
}: ShowControlsProps) {
  const { t, format } = useI18n();
  const id = useId();
  return (
    <ControlGroup title={t('show.title')}>
      <div className="field">
        <div className="show__slider-label">
          <label htmlFor={`${id}-min-alt`}>{t('show.minAltitude')}</label>
          <output className="num" htmlFor={`${id}-min-alt`}>
            {format.deg(minAlt, 0)}
          </output>
        </div>
        <input
          id={`${id}-min-alt`}
          className="show__slider"
          type="range"
          min={MIN_ALT_MIN}
          max={MIN_ALT_MAX}
          step={1}
          value={minAlt}
          onChange={(e) => {
            onMinAltChange(Number(e.target.value));
          }}
        />
      </div>
      <FilterBar filters={filters} onChange={onFiltersChange} kinds={kinds} minAlt={dataMinAlt} counts={counts} />
      <div className="show__objects">
        <button
          type="button"
          className="btn"
          aria-expanded={openPanel === 'add'}
          onClick={() => {
            onPanelToggle('add');
          }}
        >
          {t('show.add')}
        </button>
        <button
          type="button"
          className="btn"
          aria-expanded={openPanel === 'transfer'}
          onClick={() => {
            onPanelToggle('transfer');
          }}
        >
          {t('show.transfer')}
        </button>
      </div>
    </ControlGroup>
  );
}

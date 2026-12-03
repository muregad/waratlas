import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Chip } from '../../components/ui';
import { CONFLICT_TYPES, typeColor } from '../../theme/palette';
import { countActiveFilters, useFilterState, useWB, wb } from '../../store/useWorkbenchStore';
import { formatNumber, humanize } from '../../utils/format';

export const ActiveFilterBar: React.FC = () => {
  const f = useFilterState();
  const uiTheme = useWB((s) => s.uiTheme);
  const count = countActiveFilters(f);

  if (count === 0) return null;

  return (
    <div className="absolute top-3 left-3 right-64 z-20 pointer-events-none flex flex-wrap items-center">
      <div className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-xl bg-surface/94 paper backdrop-blur-md border border-line shadow-float">
        {f.scopedConflict && (
          <Chip tone="accent" onRemove={() => wb().clearScopedConflict()}>
            Scope: {f.scopedConflict.name}
          </Chip>
        )}

        {f.q.trim() && (
          <Chip tone="brass" onRemove={() => wb().setFilterField('q', '')}>
            &ldquo;{f.q.trim()}&rdquo;
          </Chip>
        )}

        {f.drawnPolygon && (
          <Chip tone="spatial" onRemove={() => wb().clearDrawnPolygon()}>
            Spatial Polygon
          </Chip>
        )}

        {f.temporalMode === 'started' && (
          <Chip tone="brass" onRemove={() => wb().setFilterField('temporalMode', 'active')}>
            Started in window
          </Chip>
        )}

        {f.granularities.map((g) => (
          <Chip
            key={`gran-${g}`}
            tone="brass"
            onRemove={() => wb().toggleArrayFilter('granularities', g)}
          >
            {humanize(g)}
          </Chip>
        ))}

        {f.conflictTypes.map((t) => (
          <Chip
            key={`type-${t}`}
            swatch={typeColor(t, uiTheme)}
            onRemove={() => wb().toggleArrayFilter('conflictTypes', t)}
          >
            {CONFLICT_TYPES[t]?.label || humanize(t)}
          </Chip>
        ))}

        {f.polityIds.map((p) => (
          <Chip
            key={`pol-${p}`}
            tone="accent"
            onRemove={() => wb().toggleArrayFilter('polityIds', p)}
          >
            Polity: {humanize(p)}
          </Chip>
        ))}

        {f.regions.map((r) => (
          <Chip
            key={`reg-${r}`}
            onRemove={() => wb().toggleArrayFilter('regions', r)}
          >
            {r}
          </Chip>
        ))}

        {f.drivers.map((d) => (
          <Chip
            key={`drv-${d}`}
            onRemove={() => wb().toggleArrayFilter('drivers', d)}
          >
            Driver: {humanize(d)}
          </Chip>
        ))}

        {f.sources.map((s) => (
          <Chip
            key={`src-${s}`}
            tone="spatial"
            onRemove={() => wb().toggleArrayFilter('sources', s)}
          >
            {s.toUpperCase()}
          </Chip>
        ))}

        {f.outcomeTypes.map((o) => (
          <Chip
            key={`out-${o}`}
            tone="certainty"
            onRemove={() => wb().toggleArrayFilter('outcomeTypes', o)}
          >
            {humanize(o)}
          </Chip>
        ))}

        {f.scopes.map((sc) => (
          <Chip
            key={`sc-${sc}`}
            onRemove={() => wb().toggleArrayFilter('scopes', sc)}
          >
            Scope: {humanize(sc)}
          </Chip>
        ))}

        {f.minCasualties > 0 && (
          <Chip
            tone="casualty"
            onRemove={() => wb().setFilterField('minCasualties', 0)}
          >
            ≥ {formatNumber(f.minCasualties)} deaths ({f.casualtyEstimate})
          </Chip>
        )}

        {f.minCertainty > 0 && (
          <Chip
            tone="certainty"
            onRemove={() => wb().setFilterField('minCertainty', 0)}
          >
            ≥ {Math.round(f.minCertainty * 100)}% certainty
          </Chip>
        )}

        {f.minDurationYears && (
          <Chip
            tone="brass"
            onRemove={() => wb().setFilterField('minDurationYears', null)}
          >
            ≥ {f.minDurationYears}y duration
          </Chip>
        )}

        {count >= 2 && (
          <button
            type="button"
            onClick={() => wb().resetFilters()}
            className="inline-flex items-center gap-1 h-6 px-2 rounded-full bg-surface/92 border border-line hover:border-accent/50 text-[11px] font-medium text-ink-muted hover:text-accent shadow-card"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            Clear all
          </button>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { List, MapPin, Scale, Search, X } from 'lucide-react';
import { EmptyState, IconButton, Segmented } from '../../components/ui';
import { useVirtualList } from '../../hooks/useVirtualList';
import { primaryTypeColor } from '../../theme/palette';
import type { ConflictMapItem } from '../../types/conflict';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { formatNumber, formatYearRange, humanize } from '../../utils/format';

interface IndexPanelProps {
  conflicts: ConflictMapItem[];
  totalMatched: number;
}

type SortKey = 'casualties' | 'oldest' | 'newest' | 'duration' | 'certainty';

const ROW_HEIGHT = 64;

export const IndexPanel: React.FC<IndexPanelProps> = ({ conflicts, totalMatched }) => {
  const [sortBy, setSortBy] = useState<SortKey>('casualties');
  const [localQuery, setLocalQuery] = useState('');

  const { uiTheme, compareIds, hoveredConflictId } = useWB((s) => ({
    uiTheme: s.uiTheme,
    compareIds: s.compareIds,
    hoveredConflictId: s.hoveredConflictId,
  }));

  const sorted = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    const base = q
      ? conflicts.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.location_name || '').toLowerCase().includes(q) ||
            c.region.toLowerCase().includes(q)
        )
      : conflicts;

    const arr = [...base];
    arr.sort((a, b) => {
      if (sortBy === 'casualties') return (b.casualties_best || -1) - (a.casualties_best || -1);
      if (sortBy === 'oldest') return a.start_year - b.start_year;
      if (sortBy === 'newest') return b.start_year - a.start_year;
      if (sortBy === 'duration')
        return b.end_year - b.start_year - (a.end_year - a.start_year);
      return b.certainty_score - a.certainty_score;
    });
    return arr;
  }, [conflicts, sortBy, localQuery]);

  const maxLogCas = useMemo(() => {
    let maxVal = 1000;
    for (const c of sorted) {
      if (c.casualties_best && c.casualties_best > maxVal) maxVal = c.casualties_best;
    }
    return Math.max(3, Math.log10(maxVal + 1));
  }, [sorted]);

  const { containerRef, onScroll, totalHeight, startIndex, endIndex, offsetTop } = useVirtualList({
    count: sorted.length,
    rowHeight: ROW_HEIGHT,
  });

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-line bg-surface-2/45 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <List className="w-4 h-4 text-brass shrink-0" />
            <h2 className="font-display text-sm font-semibold text-ink truncate">
              Matched Conflict Index
            </h2>
            <span className="font-num text-[11px] text-ink-muted">
              ({sorted.length.toLocaleString()})
            </span>
          </div>
          <IconButton
            label="Close index"
            kbd="Esc"
            size="xs"
            onClick={() => wb().closeRight()}
          >
            <X className="w-3.5 h-3.5" />
          </IconButton>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Quick-filter within matched index…"
            aria-label="Filter matched index"
            className="w-full h-7.5 pl-8 pr-7 rounded-lg bg-surface-2 border border-line text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => setLocalQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
              aria-label="Clear index filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <Segmented<SortKey>
          ariaLabel="Sort conflicts by"
          value={sortBy}
          className="w-full justify-between"
          options={[
            { value: 'casualties', label: 'Deadliest' },
            { value: 'oldest', label: 'Oldest' },
            { value: 'newest', label: 'Newest' },
            { value: 'duration', label: 'Longest' },
            { value: 'certainty', label: 'Certainty' },
          ]}
          onChange={(v) => setSortBy(v)}
        />

        {totalMatched > conflicts.length && (
          <div className="text-[10.5px] text-ink-faint">
            Showing top {conflicts.length.toLocaleString()} of{' '}
            {totalMatched.toLocaleString()} matched records. Narrow filters to inspect all.
          </div>
        )}
      </div>

      {/* Virtualized Rows */}
      <div
        ref={containerRef}
        onScroll={onScroll}
        onMouseLeave={() => wb().setHoveredConflict(null)}
        className="flex-1 overflow-y-auto scroll-thin"
      >
        {sorted.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={List}
              title="No Conflicts in Index"
              description="Widen your timeline brush or clear active filters to populate the index."
              compact
            />
          </div>
        ) : (
          <div className="relative" style={{ height: totalHeight }}>
            <div style={{ transform: `translateY(${offsetTop}px)` }}>
              {sorted.slice(startIndex, endIndex).map((c) => {
                const inCompare = compareIds.includes(c.id);
                const isHovered = hoveredConflictId === c.id;
                const swatch = primaryTypeColor(c.conflict_types, uiTheme);
                const barPct = c.casualties_best
                  ? Math.min(100, (Math.log10(c.casualties_best + 1) / maxLogCas) * 100)
                  : 0;

                return (
                  <div
                    key={c.id}
                    style={{ height: ROW_HEIGHT }}
                    onMouseEnter={() => wb().setHoveredConflict(c.id)}
                    onClick={() => wb().selectConflict(c.id)}
                    className={`px-4 border-b border-line/70 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isHovered ? 'bg-surface-3/75' : 'hover:bg-surface-2/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: swatch }}
                        />
                        <span className="text-xs font-medium text-ink truncate">{c.name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-ink-muted">
                        <span className="font-num text-brass font-medium">
                          {formatYearRange(
                            c.start_year,
                            c.end_year,
                            c.start_precision,
                            c.end_precision
                          )}
                        </span>
                        <span>·</span>
                        <span className="capitalize text-ink-faint">{humanize(c.granularity)}</span>
                        <span>·</span>
                        <span className="truncate">{c.region}</span>
                      </div>
                      {c.location_name && (
                        <div className="text-[10px] text-ink-faint flex items-center gap-1 truncate">
                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{c.location_name}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-16 text-right">
                        <div className="font-num text-[11px] font-semibold text-casualty">
                          {c.casualties_best ? formatNumber(c.casualties_best) : '—'}
                        </div>
                        {barPct > 0 && (
                          <div className="mt-0.5 h-1 w-full rounded-full bg-surface-3 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-casualty/75"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <IconButton
                        label={inCompare ? 'Remove from comparison' : 'Add to comparison'}
                        size="xs"
                        variant="subtle"
                        active={inCompare}
                        onClick={(e) => {
                          e.stopPropagation();
                          wb().toggleCompareId(c.id);
                        }}
                      >
                        <Scale className="w-3 h-3" />
                      </IconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

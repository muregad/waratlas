import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pause,
  Play,
  Search,
  Swords,
} from 'lucide-react';
import { Button, EmptyState, IconButton, Kbd, Segmented } from '../../components/ui';
import { useVirtualList } from '../../hooks/useVirtualList';
import type { ConflictRef } from '../../types/conflict';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { formatNumber, formatYearRange, humanize } from '../../utils/format';

interface BattlesViewProps {
  childrenList: ConflictRef[];
  onStepBattle: (delta: -1 | 1) => void;
}

const ROW_HEIGHT = 64;

export const BattlesView: React.FC<BattlesViewProps> = ({ childrenList, onStepBattle }) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'campaigns' | 'battles'>('all');
  const [autoStepping, setAutoStepping] = useState(false);

  const activeBattleIndex = useWB((s) => s.activeBattleIndex);

  const geoChildren = useMemo(
    () => childrenList.filter((c) => c.lon != null && c.lat != null),
    [childrenList]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return childrenList.filter((ch) => {
      if (kindFilter === 'campaigns' && !['campaign', 'theater', 'war'].includes(ch.granularity)) {
        return false;
      }
      if (kindFilter === 'battles' && !['battle', 'siege', 'uprising'].includes(ch.granularity)) {
        return false;
      }
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        (ch.parent_name || '').toLowerCase().includes(q) ||
        (ch.location_name || '').toLowerCase().includes(q)
      );
    });
  }, [childrenList, query, kindFilter]);

  useEffect(() => {
    if (!autoStepping || geoChildren.length === 0) return;
    const t = setInterval(() => onStepBattle(1), 2200);
    return () => clearInterval(t);
  }, [autoStepping, geoChildren.length, onStepBattle]);

  const { containerRef, onScroll, totalHeight, startIndex, endIndex, offsetTop, scrollToIndex } =
    useVirtualList({
      count: filtered.length,
      rowHeight: ROW_HEIGHT,
    });

  // Scroll active stepped battle into view
  useEffect(() => {
    if (activeBattleIndex === null) return;
    const activeItem = geoChildren[activeBattleIndex];
    if (!activeItem) return;
    const idx = filtered.findIndex((f) => f.id === activeItem.id);
    if (idx >= 0) scrollToIndex(idx);
  }, [activeBattleIndex, geoChildren, filtered, scrollToIndex]);

  if (childrenList.length === 0) {
    return (
      <EmptyState
        icon={Swords}
        title="No Sub-Campaigns or Battles Linked"
        description="This entry has no subordinate engagements recorded in the conflict hierarchy."
        compact
      />
    );
  }

  const campaignCount = childrenList.filter((c) =>
    ['campaign', 'theater', 'war'].includes(c.granularity)
  ).length;
  const battleCount = childrenList.filter((c) =>
    ['battle', 'siege', 'uprising'].includes(c.granularity)
  ).length;

  return (
    <div className="flex flex-col gap-3">
      {/* Spatial Battle Stepper Mini-Player */}
      {geoChildren.length > 0 && (
        <div className="rounded-xl bg-brass-soft border border-brass/40 px-3 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] smallcaps font-semibold text-brass">
              Chronological Campaign Stepper
            </div>
            <div className="text-xs font-medium text-ink truncate">
              {activeBattleIndex !== null && geoChildren[activeBattleIndex] ? (
                <>
                  <span className="font-num font-semibold text-accent">
                    {activeBattleIndex + 1}/{geoChildren.length}
                  </span>{' '}
                  · {geoChildren[activeBattleIndex].name}
                </>
              ) : (
                `${geoChildren.length} georeferenced engagements`
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <IconButton
              label="Previous engagement"
              kbd="["
              size="xs"
              variant="subtle"
              onClick={() => onStepBattle(-1)}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton
              label={autoStepping ? 'Pause battle tour' : 'Auto-step through battles'}
              size="xs"
              variant={autoStepping ? 'primary' : 'subtle'}
              onClick={() => {
                if (!autoStepping && activeBattleIndex === null) onStepBattle(1);
                setAutoStepping((a) => !a);
              }}
            >
              {autoStepping ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </IconButton>
            <IconButton
              label="Next engagement"
              kbd="]"
              size="xs"
              variant="subtle"
              onClick={() => onStepBattle(1)}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </IconButton>
          </div>
        </div>
      )}

      {/* Search & Granularity Filter */}
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter campaigns, battles, or places…"
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-surface-2 border border-line text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Segmented
            ariaLabel="Filter child granularity"
            value={kindFilter}
            options={[
              { value: 'all', label: `All (${childrenList.length})` },
              { value: 'campaigns', label: `Theaters (${campaignCount})` },
              { value: 'battles', label: `Battles (${battleCount})` },
            ]}
            onChange={(v) => setKindFilter(v)}
          />
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-ink-faint">
            Step <Kbd>[</Kbd> <Kbd>]</Kbd>
          </span>
        </div>
      </div>

      {/* Virtualized Chronological Timeline List */}
      <div
        ref={containerRef}
        onScroll={onScroll}
        className="h-[380px] overflow-y-auto scroll-thin rounded-xl border border-line bg-surface-2/60 px-2.5 py-2"
      >
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-ink-faint">
            No engagements match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="relative" style={{ height: totalHeight }}>
            {/* Continuous vertical timeline spine */}
            <div className="pointer-events-none absolute left-[11px] top-2 bottom-2 w-px bg-line-strong" />

            <div style={{ transform: `translateY(${offsetTop}px)` }}>
              {filtered.slice(startIndex, endIndex).map((ch) => {
                const geoIdx = geoChildren.findIndex((g) => g.id === ch.id);
                const isActive = geoIdx !== -1 && activeBattleIndex === geoIdx;
                return (
                  <div
                    key={ch.id}
                    style={{ height: ROW_HEIGHT }}
                    onClick={() => {
                      if (geoIdx !== -1) wb().setActiveBattleIndex(geoIdx);
                      if (ch.lon != null && ch.lat != null) {
                        wb().flyTo(ch.lon, ch.lat, 7.2);
                      }
                    }}
                    className="relative pl-6 py-1 flex items-center cursor-pointer group"
                  >
                    {/* Timeline node dot */}
                    <span
                      className={`absolute left-[7px] w-[9px] h-[9px] rounded-full border-2 transition-transform ${
                        isActive
                          ? 'bg-accent border-surface-2 scale-125 ring-2 ring-accent/40'
                          : 'bg-surface-2 border-brass group-hover:border-accent'
                      }`}
                    />

                    <div
                      className={`w-full h-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-accent-soft border-accent/50'
                          : 'bg-surface-2/90 border-line group-hover:border-line-strong'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span className="font-num font-semibold text-brass">
                            {formatYearRange(ch.start_year, ch.end_year)}
                          </span>
                          <span className="smallcaps text-ink-faint">
                            · {humanize(ch.granularity)}
                          </span>
                          {ch.casualties_best ? (
                            <span className="font-num text-casualty">
                              · {formatNumber(ch.casualties_best)}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs font-medium text-ink truncate">{ch.name}</div>
                        {ch.location_name && (
                          <div className="text-[10px] text-ink-faint truncate inline-flex items-center gap-1 max-w-full">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{ch.location_name}</span>
                          </div>
                        )}
                      </div>

                      <Button
                        variant="ghost"
                        size="xs"
                        iconRight={ArrowUpRight}
                        onClick={(e) => {
                          e.stopPropagation();
                          wb().selectConflict(ch.id);
                        }}
                      >
                        Open
                      </Button>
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

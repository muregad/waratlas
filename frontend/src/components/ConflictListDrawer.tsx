import React, { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, List, MapPin, Scale, X } from 'lucide-react';
import type { ConflictMapItem } from '../types/conflict';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { formatNumber, formatYearRange, getTypeColor } from '../utils/format';

interface ConflictListDrawerProps {
  conflicts: ConflictMapItem[];
  onClose: () => void;
}

type SortKey = 'casualties' | 'oldest' | 'newest' | 'duration' | 'certainty';

export const ConflictListDrawer: React.FC<ConflictListDrawerProps> = ({ conflicts, onClose }) => {
  const [sortBy, setSortBy] = useState<SortKey>('casualties');
  const [visibleCount, setVisibleCount] = useState(120);
  const { selectConflict, toggleCompareId, compareIds } = useWorkbenchStore();

  const sorted = useMemo(() => {
    const arr = [...conflicts];
    arr.sort((a, b) => {
      if (sortBy === 'casualties') return (b.casualties_best ?? -1) - (a.casualties_best ?? -1);
      if (sortBy === 'oldest') return a.start_year - b.start_year;
      if (sortBy === 'newest') return b.start_year - a.start_year;
      if (sortBy === 'duration')
        return (b.end_year - b.start_year) - (a.end_year - a.start_year);
      return b.certainty_score - a.certainty_score;
    });
    return arr;
  }, [conflicts, sortBy]);

  return (
    <div className="fixed top-12 bottom-[114px] right-0 w-full sm:w-[430px] z-25 bg-slate-950/96 backdrop-blur-xl border-l border-slate-800/90 shadow-2xl flex flex-col">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <List className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Matched Index ({conflicts.length.toLocaleString()})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px]">
            <ArrowDownWideNarrow className="w-3 h-3 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="casualties" className="bg-slate-950">Deadliest</option>
              <option value="oldest" className="bg-slate-950">Oldest (BCE → CE)</option>
              <option value="newest" className="bg-slate-950">Most Recent</option>
              <option value="duration" className="bg-slate-950">Longest Duration</option>
              <option value="certainty" className="bg-slate-950">Highest Certainty</option>
            </select>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
        {sorted.slice(0, visibleCount).map((c) => {
          const inCompare = compareIds.includes(c.id);
          return (
            <div
              key={c.id}
              onClick={() => selectConflict(c.id)}
              className="px-4 py-2.5 hover:bg-slate-900/80 transition cursor-pointer flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getTypeColor(c.conflict_types).hex }}
                  />
                  <span className="text-xs font-medium text-slate-100 truncate">{c.name}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400 font-mono-num">
                  <span className="text-amber-300/90">
                    {formatYearRange(c.start_year, c.end_year, c.start_precision, c.end_precision)}
                  </span>
                  <span className="capitalize text-slate-500">{c.granularity}</span>
                  <span>{c.region}</span>
                </div>
                {c.location_name && (
                  <div className="mt-0.5 text-[10px] text-slate-500 flex items-center gap-1 truncate">
                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{c.location_name}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-end gap-1 shrink-0">
                <span className="font-mono-num text-[11px] font-semibold text-rose-300">
                  {c.casualties_best ? formatNumber(c.casualties_best) : '—'}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCompareId(c.id);
                  }}
                  className={`p-1 rounded border cursor-pointer ${
                    inCompare
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'border-slate-800 text-slate-500 hover:text-slate-200'
                  }`}
                  title="Add/remove from Compare"
                >
                  <Scale className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}

        {sorted.length > visibleCount && (
          <div className="p-3 text-center">
            <button
              onClick={() => setVisibleCount((v) => v + 150)}
              className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-amber-300 cursor-pointer"
            >
              Load more ({(sorted.length - visibleCount).toLocaleString()} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

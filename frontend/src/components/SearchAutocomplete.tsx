import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flag, Search, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { CONFLICT_TYPE_COLORS, formatNumber, formatYearRange } from '../utils/format';

interface SearchAutocompleteProps {
  placeholder?: string;
  compact?: boolean;
}

export const SearchAutocomplete: React.FC<SearchAutocompleteProps> = ({
  placeholder = 'Search wars, battles, empires...',
  compact = false,
}) => {
  const st = useWorkbenchStore();
  const [inputVal, setInputVal] = useState(st.q);
  const [debounced, setDebounced] = useState(st.q);
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Sync external filter resets into input
  useEffect(() => {
    setInputVal(st.q);
  }, [st.q]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(inputVal.trim()), 140);
    return () => clearTimeout(t);
  }, [inputVal]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const { data: suggestions, isFetching } = useQuery({
    queryKey: ['suggest', debounced],
    queryFn: () => api.suggest(debounced, 8),
    enabled: debounced.length >= 2 && open,
    staleTime: 30_000,
  });

  const conflictItems = suggestions?.conflicts || [];
  const polityItems = suggestions?.polities || [];
  const totalItems = conflictItems.length + polityItems.length;

  const chooseConflict = (c: (typeof conflictItems)[number]) => {
    // Filter the entire map, facets, index, analytics, and borders to this conflict + all related sub-campaigns/battles
    st.setScopedConflict(
      { id: c.id, slug: c.slug, name: c.name },
      [c.start_year, c.end_year]
    );
    setInputVal('');
    setOpen(false);
    setHighlightIdx(-1);
    st.selectConflict(c.id);
    if (c.lon != null && c.lat != null) {
      st.flyTo(c.lon, c.lat, c.granularity === 'war' ? 4.2 : 6.8);
    }
  };

  const choosePolity = (p: (typeof polityItems)[number]) => {
    if (!st.polityIds.includes(p.slug)) {
      st.toggleArrayFilter('polityIds', p.slug);
    }
    st.setFilterField('q', '');
    setInputVal('');
    setOpen(false);
    setHighlightIdx(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) setHighlightIdx((i) => (i + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) setHighlightIdx((i) => (i - 1 + totalItems) % totalItems);
    } else if (e.key === 'Enter') {
      if (open && highlightIdx >= 0 && highlightIdx < totalItems) {
        e.preventDefault();
        if (highlightIdx < conflictItems.length) {
          chooseConflict(conflictItems[highlightIdx]);
        } else {
          choosePolity(polityItems[highlightIdx - conflictItems.length]);
        }
      } else {
        st.setFilterField('q', inputVal.trim());
        setOpen(false);
      }
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full">
      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={inputVal}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          const val = e.target.value;
          setInputVal(val);
          st.setFilterField('q', val);
          setOpen(true);
          setHighlightIdx(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={`w-full pl-8 pr-7 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60 ${
          compact ? 'py-1.5' : 'py-2'
        }`}
      />
      {inputVal && (
        <button
          type="button"
          onClick={() => {
            setInputVal('');
            st.setFilterField('q', '');
            setOpen(false);
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
          title="Clear search"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {open && debounced.length >= 2 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl bg-slate-950 border border-slate-700/90 shadow-2xl overflow-hidden max-h-96 overflow-y-auto">
          {isFetching && totalItems === 0 ? (
            <div className="px-3 py-3 text-[11px] text-slate-400">Searching historical archive...</div>
          ) : totalItems === 0 ? (
            <div className="px-3 py-3 text-[11px] text-slate-400">
              No direct matches for &ldquo;{debounced}&rdquo;. Press Enter to filter full text.
            </div>
          ) : (
            <>
              {conflictItems.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-500 bg-slate-900/80 border-b border-slate-800/80">
                    Conflicts & Battles
                  </div>
                  <div className="divide-y divide-slate-800/60">
                    {conflictItems.map((c, idx) => {
                      const active = idx === highlightIdx;
                      const color = CONFLICT_TYPE_COLORS[c.primary_type]?.hex || '#94A3B8';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onMouseEnter={() => setHighlightIdx(idx)}
                          onClick={() => chooseConflict(c)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                            active ? 'bg-amber-500/15' : 'hover:bg-slate-900/90'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="text-xs font-medium text-slate-100 truncate">
                                {c.name}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono-num">
                              <span className="text-amber-300/90">
                                {formatYearRange(c.start_year, c.end_year)}
                              </span>
                              <span>•</span>
                              <span className="capitalize text-slate-400">{c.granularity}</span>
                              <span>•</span>
                              <span className="truncate">{c.region}</span>
                            </div>
                          </div>
                          {c.casualties_best ? (
                            <span className="font-mono-num text-[10px] text-rose-300 shrink-0">
                              {formatNumber(c.casualties_best)}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {polityItems.length > 0 && (
                <div>
                  <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-semibold text-slate-500 bg-slate-900/80 border-y border-slate-800/80">
                    Filter by Empire / Polity
                  </div>
                  <div className="divide-y divide-slate-800/60">
                    {polityItems.map((p, pIdx) => {
                      const flatIdx = conflictItems.length + pIdx;
                      const active = flatIdx === highlightIdx;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onMouseEnter={() => setHighlightIdx(flatIdx)}
                          onClick={() => choosePolity(p)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                            active ? 'bg-amber-500/15' : 'hover:bg-slate-900/90'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Flag className="w-3 h-3 text-amber-400 shrink-0" />
                            <span className="text-xs text-slate-200 truncate">{p.name}</span>
                          </div>
                          <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                            {p.conflict_count} wars
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

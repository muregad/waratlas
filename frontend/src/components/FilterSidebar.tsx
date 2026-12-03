import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Filter,
  Pentagon,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { FacetsResponse } from '../types/conflict';
import { useWorkbenchStore, type CasualtyEstimateTier } from '../store/useWorkbenchStore';
import { CONFLICT_TYPE_COLORS } from '../utils/format';
import { SearchAutocomplete } from './SearchAutocomplete';

interface FilterSidebarProps {
  facets?: FacetsResponse;
}

const CASUALTY_PRESETS = [
  { label: 'Any', value: 0 },
  { label: '1k+', value: 1_000 },
  { label: '10k+', value: 10_000 },
  { label: '100k+', value: 100_000 },
  { label: '1M+', value: 1_000_000 },
  { label: '10M+', value: 10_000_000 },
];

const Section: React.FC<{
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, count, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-800/80 pb-3">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-between w-full py-1.5 text-left group cursor-pointer"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 group-hover:text-slate-200 flex items-center gap-1.5">
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          {title}
        </span>
        {count !== undefined && count > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono-num">
            {count}
          </span>
        )}
      </button>
      {open && <div className="mt-1.5 space-y-1.5">{children}</div>}
    </div>
  );
};

export const FilterSidebar: React.FC<FilterSidebarProps> = ({ facets }) => {
  const [politySearch, setPolitySearch] = useState('');
  const st = useWorkbenchStore();

  const activeCount =
    st.granularities.length +
    st.conflictTypes.length +
    st.drivers.length +
    st.regions.length +
    st.outcomeTypes.length +
    st.scopes.length +
    st.sources.length +
    st.polityIds.length +
    (st.minCertainty > 0 ? 1 : 0) +
    (st.minCasualties > 0 ? 1 : 0) +
    (st.minDurationYears ? 1 : 0) +
    (st.q.trim() ? 1 : 0) +
    (st.drawnPolygon ? 1 : 0) +
    (st.scopedConflict ? 1 : 0);

  const filteredPolities = (facets?.top_polities || []).filter((p) =>
    !politySearch.trim() ? true : p.name.toLowerCase().includes(politySearch.toLowerCase())
  );

  return (
    <aside className="w-80 shrink-0 h-full bg-slate-950/95 border-r border-slate-800/90 flex flex-col overflow-hidden z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Research Filters
          </span>
          {activeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono-num">
              {activeCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {activeCount > 0 && (
            <button
              onClick={st.resetFilters}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-slate-400 hover:text-amber-300 hover:bg-slate-900 cursor-pointer"
              title="Reset all filters"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
          <button
            onClick={() => st.setSidebarOpen(false)}
            className="p-1 rounded-md text-slate-500 hover:text-slate-200 cursor-pointer"
            title="Collapse sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Facets */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
        {/* Search Box with Live Suggestions */}
        <SearchAutocomplete placeholder="Search wars, battles, polities, places..." />

        {/* Active Scoped War/Campaign Chip */}
        {st.scopedConflict && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-amber-500/15 border border-amber-500/50 text-[11px]">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
                Scoped Conflict Filter
              </div>
              <div className="text-slate-100 font-medium truncate">{st.scopedConflict.name}</div>
            </div>
            <button
              onClick={st.clearScopedConflict}
              className="p-1 rounded hover:bg-slate-800 text-amber-300 cursor-pointer shrink-0"
              title="Clear scope filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Custom Spatial Polygon Tool */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => st.setDrawingPolygon(!st.isDrawingPolygon)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium transition cursor-pointer ${
              st.isDrawingPolygon || st.drawnPolygon
                ? 'bg-sky-500/15 border-sky-500/60 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Pentagon className="w-3.5 h-3.5" />
            {st.isDrawingPolygon
              ? 'Drawing on Map...'
              : st.drawnPolygon
              ? 'Redraw Spatial Region'
              : 'Draw Spatial Region'}
          </button>
          {st.drawnPolygon && (
            <button
              onClick={st.clearDrawnPolygon}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-400 cursor-pointer"
              title="Clear drawn polygon"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Granularity */}
        <Section title="Granularity" count={st.granularities.length}>
          <div className="grid grid-cols-2 gap-1.5">
            {(facets?.granularities || []).map((b) => {
              const active = st.granularities.includes(b.value);
              return (
                <button
                  key={b.value}
                  onClick={() => st.toggleArrayFilter('granularities', b.value)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] transition cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="truncate">{b.label}</span>
                  <span className="font-mono-num text-[10px] text-slate-400 ml-1">
                    {b.count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Conflict Type */}
        <Section title="Conflict Type" count={st.conflictTypes.length}>
          <div className="space-y-1">
            {(facets?.conflict_types || []).map((b) => {
              const active = st.conflictTypes.includes(b.value);
              const color = CONFLICT_TYPE_COLORS[b.value]?.hex || '#94A3B8';
              return (
                <button
                  key={b.value}
                  onClick={() => st.toggleArrayFilter('conflictTypes', b.value)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] transition cursor-pointer ${
                    active
                      ? 'bg-slate-800 border-amber-500/50 text-white'
                      : 'bg-transparent border-transparent hover:bg-slate-900/80 text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span>{b.label}</span>
                  </span>
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {b.count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Scale & Casualties */}
        <Section title="Scale & Fatalities" count={st.minCasualties > 0 ? 1 : 0}>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>Estimate Tier</span>
            <div className="flex rounded-md overflow-hidden border border-slate-800">
              {(['low', 'best', 'high'] as CasualtyEstimateTier[]).map((tier) => (
                <button
                  key={tier}
                  onClick={() => st.setFilterField('casualtyEstimate', tier)}
                  className={`px-2 py-0.5 capitalize text-[10px] cursor-pointer ${
                    st.casualtyEstimate === tier
                      ? 'bg-amber-500/25 text-amber-300 font-semibold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {CASUALTY_PRESETS.map((p) => (
              <button
                key={p.value}
                onClick={() => st.setFilterField('minCasualties', p.value)}
                className={`py-1 rounded-md border text-[11px] font-mono-num cursor-pointer ${
                  st.minCasualties === p.value
                    ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </Section>

        {/* Historical Certainty & Duration */}
        <Section title="Epistemic Certainty & Duration" defaultOpen={false}>
          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Min Historical Certainty
                </span>
                <span className="font-mono-num text-emerald-300">
                  {Math.round(st.minCertainty * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.95}
                step={0.05}
                value={st.minCertainty}
                onChange={(e) => st.setFilterField('minCertainty', Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Min Duration (Years)</span>
                <span className="font-mono-num text-slate-200">
                  {st.minDurationYears ?? 0}y+
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                step={1}
                value={st.minDurationYears ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  st.setFilterField('minDurationYears', v === 0 ? null : v);
                }}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        </Section>

        {/* Belligerent Polities */}
        <Section title="Belligerents / Polities" count={st.polityIds.length}>
          <input
            type="text"
            value={politySearch}
            onChange={(e) => setPolitySearch(e.target.value)}
            placeholder="Filter empires & states..."
            className="w-full px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50"
          />
          <div className="max-h-44 overflow-y-auto space-y-0.5 pr-1">
            {filteredPolities.map((p) => {
              const active = st.polityIds.includes(p.id) || st.polityIds.includes(p.slug);
              return (
                <button
                  key={p.id}
                  onClick={() => st.toggleArrayFilter('polityIds', p.slug)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] transition cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 text-amber-200 font-medium'
                      : 'text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono-num text-[10px] text-slate-500 ml-2">
                    {p.count}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Regions */}
        <Section title="Regions" count={st.regions.length} defaultOpen={false}>
          <div className="space-y-1">
            {(facets?.regions || []).map((b) => {
              const active = st.regions.includes(b.value);
              return (
                <button
                  key={b.value}
                  onClick={() => st.toggleArrayFilter('regions', b.value)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] cursor-pointer ${
                    active ? 'bg-amber-500/20 text-amber-200' : 'text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <span className="truncate">{b.label}</span>
                  <span className="font-mono-num text-[10px] text-slate-500">{b.count.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Drivers / Causes */}
        <Section title="Drivers & Causes" count={st.drivers.length} defaultOpen={false}>
          <div className="flex flex-wrap gap-1.5">
            {(facets?.drivers || []).map((b) => {
              const active = st.drivers.includes(b.value);
              return (
                <button
                  key={b.value}
                  onClick={() => st.toggleArrayFilter('drivers', b.value)}
                  className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer ${
                    active
                      ? 'bg-purple-500/20 border-purple-500/60 text-purple-200'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {b.label} <span className="text-slate-500 font-mono-num">{b.count}</span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Provenance Sources */}
        <Section title="Provenance Datasets" count={st.sources.length} defaultOpen={false}>
          <div className="space-y-1">
            {(facets?.sources || []).map((b) => {
              const active = st.sources.includes(b.value);
              return (
                <button
                  key={b.value}
                  onClick={() => st.toggleArrayFilter('sources', b.value)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                      : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="font-mono-num">{b.label}</span>
                  <span className="font-mono-num text-[10px] text-slate-400">{b.count.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Outcome & Geographic Scope */}
        <Section title="Outcome & Scope" count={st.outcomeTypes.length + st.scopes.length} defaultOpen={false}>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {(facets?.scopes || []).map((b) => {
                const active = st.scopes.includes(b.value);
                return (
                  <button
                    key={b.value}
                    onClick={() => st.toggleArrayFilter('scopes', b.value)}
                    className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {b.label} ({b.count})
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1">
              {(facets?.outcomes || []).map((b) => {
                const active = st.outcomeTypes.includes(b.value);
                return (
                  <button
                    key={b.value}
                    onClick={() => st.toggleArrayFilter('outcomeTypes', b.value)}
                    className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    {b.label} ({b.count})
                  </button>
                );
              })}
            </div>
          </div>
        </Section>
      </div>
    </aside>
  );
};

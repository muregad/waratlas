import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pentagon,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Button, IconButton, Segmented, Slider } from '../../components/ui';
import { CONFLICT_TYPES, typeColor } from '../../theme/palette';
import type { FacetBucket, FacetsResponse } from '../../types/conflict';
import {
  countActiveFilters,
  useFilterState,
  useWB,
  wb,
  type ArrayFilterKey,
  type CasualtyEstimateTier,
} from '../../store/useWorkbenchStore';
import { formatNumber } from '../../utils/format';

interface FilterPanelProps {
  facets?: FacetsResponse;
}

const SECTION_STORAGE_KEY = 'waratlas_filter_sections_v1';

function readSectionPrefs(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(SECTION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

const FacetSection: React.FC<{
  id: string;
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ id, title, count = 0, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(() => {
    const prefs = readSectionPrefs();
    return prefs[id] !== undefined ? prefs[id] : defaultOpen;
  });

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const prefs = readSectionPrefs();
      prefs[id] = next;
      window.localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  };

  return (
    <div className="border-b border-line pb-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full py-1.5 flex items-center justify-between text-left group"
      >
        <span className="flex items-center gap-1.5 text-[10.5px] smallcaps font-semibold text-ink-muted group-hover:text-ink">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-ink-faint" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-ink-faint" />
          )}
          {title}
        </span>
        {count > 0 && (
          <span className="min-w-[18px] h-4 px-1.5 rounded-full bg-accent-soft text-accent font-num text-[10px] font-semibold inline-flex items-center justify-center">
            {count}
          </span>
        )}
      </button>
      {open && <div className="mt-1.5 space-y-1.5">{children}</div>}
    </div>
  );
};

const FacetBarList: React.FC<{
  buckets: FacetBucket[];
  selected: string[];
  filterKey: ArrayFilterKey;
  getSwatch?: (val: string) => string | undefined;
}> = ({ buckets, selected, filterKey, getSwatch }) => {
  const maxCount = useMemo(
    () => Math.max(1, ...buckets.map((b) => b.count)),
    [buckets]
  );

  return (
    <div className="space-y-0.5">
      {buckets.map((b) => {
        const active = selected.includes(b.value);
        const pct = Math.max(2, Math.round((b.count / maxCount) * 100));
        const swatch = getSwatch?.(b.value);
        const zero = b.count === 0 && !active;
        return (
          <button
            key={b.value}
            type="button"
            onClick={() => wb().toggleArrayFilter(filterKey, b.value)}
            className={`relative w-full h-7 px-2 rounded-md overflow-hidden flex items-center justify-between gap-2 text-[11.5px] border transition-colors ${
              active
                ? 'border-accent/55 bg-accent-soft text-ink font-semibold'
                : 'border-transparent hover:bg-surface-3/60 text-ink-muted hover:text-ink'
            } ${zero ? 'opacity-40' : ''}`}
          >
            {/* Proportional distribution bar */}
            <span
              aria-hidden="true"
              style={{ width: `${pct}%` }}
              className={`pointer-events-none absolute inset-y-0.5 left-0.5 rounded ${
                active ? 'bg-accent/15' : 'bg-surface-3/85'
              }`}
            />
            <span className="relative flex items-center gap-2 min-w-0 truncate">
              {swatch && (
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-canvas"
                  style={{ backgroundColor: swatch }}
                />
              )}
              <span className="truncate">{b.label}</span>
            </span>
            <span className="relative font-num text-[10.5px] text-ink-faint shrink-0">
              {b.count.toLocaleString()}
            </span>
          </button>
        );
      })}
    </div>
  );
};

const LOG_CASUALTY_STEPS = [0, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000];

function casualtiesToStep(val: number): number {
  let bestIdx = 0;
  for (let i = 0; i < LOG_CASUALTY_STEPS.length; i++) {
    if (val >= LOG_CASUALTY_STEPS[i]) bestIdx = i;
  }
  return bestIdx;
}

function highlightMatch(text: string, q: string): React.ReactNode {
  const clean = q.trim();
  if (!clean) return text;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-brass/30 text-ink rounded-xs px-0.5">
        {text.slice(idx, idx + clean.length)}
      </mark>
      {text.slice(idx + clean.length)}
    </>
  );
}

export const FilterPanel: React.FC<FilterPanelProps> = ({ facets }) => {
  const [politySearch, setPolitySearch] = useState('');
  const f = useFilterState();
  const { uiTheme, isDrawingPolygon } = useWB((s) => ({
    uiTheme: s.uiTheme,
    isDrawingPolygon: s.isDrawingPolygon,
  }));

  const activeCount = countActiveFilters(f);

  const filteredPolities = useMemo(() => {
    const list = facets?.top_polities || [];
    const q = politySearch.trim().toLowerCase();
    return q ? list.filter((p) => p.name.toLowerCase().includes(q)) : list;
  }, [facets?.top_polities, politySearch]);

  const maxPolityCount = useMemo(
    () => Math.max(1, ...(facets?.top_polities || []).map((p) => p.count)),
    [facets?.top_polities]
  );

  return (
    <aside
      aria-label="Research filters"
      className="w-[304px] shrink-0 h-full bg-surface paper border-r border-line flex flex-col overflow-hidden z-20"
    >
      {/* Sticky Header */}
      <div className="px-3.5 py-2.5 border-b border-line bg-surface-2/50 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-brass" />
          <span className="text-[11px] smallcaps font-semibold text-ink">
            Faceted Filters
          </span>
          {activeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-accent-soft text-accent font-num text-[10px] font-semibold">
              {activeCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {activeCount > 0 && (
            <Button
              variant="ghost"
              size="xs"
              icon={RotateCcw}
              onClick={() => wb().resetFilters()}
              title="Reset all filters"
            >
              Reset
            </Button>
          )}
          <IconButton
            label="Collapse filter panel"
            kbd="F"
            size="xs"
            onClick={() => wb().setFiltersOpen(false)}
          >
            <X className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </div>

      {/* Scrollable Facet Body */}
      <div className="flex-1 overflow-y-auto scroll-thin px-3.5 py-3 space-y-3 text-xs">
        {/* Full-Text Filter Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={f.q}
            onChange={(e) => wb().setFilterField('q', e.target.value)}
            placeholder="Filter by keyword, battle, place…"
            aria-label="Full-text filter"
            className="w-full h-8 pl-8 pr-7 rounded-lg bg-surface-2 border border-line text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
          />
          {f.q && (
            <button
              type="button"
              onClick={() => wb().setFilterField('q', '')}
              aria-label="Clear keyword filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Spatial Polygon Filter */}
        <div className="flex items-center gap-1.5">
          <Button
            variant={isDrawingPolygon || f.drawnPolygon ? 'spatial' : 'subtle'}
            size="sm"
            icon={Pentagon}
            active={isDrawingPolygon || Boolean(f.drawnPolygon)}
            className="flex-1"
            onClick={() => wb().setDrawingPolygon(!isDrawingPolygon)}
          >
            {isDrawingPolygon
              ? 'Drawing on Map…'
              : f.drawnPolygon
              ? 'Redraw Spatial Polygon'
              : 'Draw Spatial Polygon'}
          </Button>
          {f.drawnPolygon && (
            <IconButton
              label="Clear spatial polygon"
              size="sm"
              variant="subtle"
              onClick={() => wb().clearDrawnPolygon()}
            >
              <X className="w-3.5 h-3.5" />
            </IconButton>
          )}
        </div>

        {/* Granularity */}
        <FacetSection id="granularity" title="Conflict Scale / Granularity" count={f.granularities.length}>
          <FacetBarList
            buckets={facets?.granularities || []}
            selected={f.granularities}
            filterKey="granularities"
          />
        </FacetSection>

        {/* Conflict Typology */}
        <FacetSection id="types" title="Typology" count={f.conflictTypes.length}>
          <FacetBarList
            buckets={facets?.conflict_types || []}
            selected={f.conflictTypes}
            filterKey="conflictTypes"
            getSwatch={(v) => (CONFLICT_TYPES[v] ? typeColor(v, uiTheme) : typeColor('other', uiTheme))}
          />
        </FacetSection>

        {/* Scale & Fatalities (Log Slider + Estimate Tier) */}
        <FacetSection id="casualties" title="Fatalities Threshold" count={f.minCasualties > 0 ? 1 : 0}>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-muted">Estimate Tier</span>
              <Segmented<CasualtyEstimateTier>
                ariaLabel="Fatality estimate tier"
                value={f.casualtyEstimate}
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'best', label: 'Best' },
                  { value: 'high', label: 'High' },
                ]}
                onChange={(v) => wb().setFilterField('casualtyEstimate', v)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-ink-muted">Min Fatalities</span>
                <span className="font-num font-semibold text-casualty">
                  {f.minCasualties === 0 ? 'Any' : `≥ ${formatNumber(f.minCasualties)}`}
                </span>
              </div>
              <Slider
                ariaLabel="Minimum fatalities threshold"
                value={casualtiesToStep(f.minCasualties)}
                min={0}
                max={LOG_CASUALTY_STEPS.length - 1}
                step={1}
                tone="accent"
                onChange={(idx) => wb().setFilterField('minCasualties', LOG_CASUALTY_STEPS[idx])}
              />
              <div className="flex justify-between text-[9.5px] font-num text-ink-faint mt-0.5">
                <span>Any</span>
                <span>1k</span>
                <span>100k</span>
                <span>10M+</span>
              </div>
            </div>
          </div>
        </FacetSection>

        {/* Epistemic Certainty & Duration */}
        <FacetSection
          id="certainty"
          title="Certainty & Duration"
          count={(f.minCertainty > 0 ? 1 : 0) + (f.minDurationYears ? 1 : 0)}
          defaultOpen={false}
        >
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="flex items-center gap-1 text-ink-muted">
                  <ShieldCheck className="w-3.5 h-3.5 text-certainty" />
                  Min Certainty
                </span>
                <span className="font-num font-semibold text-certainty">
                  {Math.round(f.minCertainty * 100)}%
                </span>
              </div>
              <Slider
                ariaLabel="Minimum historical certainty"
                value={f.minCertainty}
                min={0}
                max={0.95}
                step={0.05}
                tone="certainty"
                onChange={(v) => wb().setFilterField('minCertainty', v)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-ink-muted">Min Duration</span>
                <span className="font-num font-semibold text-brass">
                  {f.minDurationYears ? `≥ ${f.minDurationYears} yrs` : 'Any'}
                </span>
              </div>
              <Slider
                ariaLabel="Minimum conflict duration in years"
                value={f.minDurationYears ?? 0}
                min={0}
                max={50}
                step={1}
                tone="brass"
                onChange={(v) => wb().setFilterField('minDurationYears', v === 0 ? null : v)}
              />
            </div>
          </div>
        </FacetSection>

        {/* Belligerent Polities */}
        <FacetSection id="polities" title="Belligerent Polities" count={f.polityIds.length}>
          <input
            type="text"
            value={politySearch}
            onChange={(e) => setPolitySearch(e.target.value)}
            placeholder="Filter empires, kingdoms, states…"
            aria-label="Filter polities"
            className="w-full h-7 px-2.5 rounded-md bg-surface-2 border border-line text-[11px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
          />
          <div className="max-h-44 overflow-y-auto scroll-thin space-y-0.5 pr-0.5">
            {filteredPolities.map((p) => {
              const active = f.polityIds.includes(p.id) || f.polityIds.includes(p.slug);
              const pct = Math.max(2, Math.round((p.count / maxPolityCount) * 100));
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => wb().toggleArrayFilter('polityIds', p.slug)}
                  className={`relative w-full h-6.5 px-2 rounded overflow-hidden flex items-center justify-between gap-2 text-[11px] transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent font-semibold'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-3/60'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    style={{ width: `${pct}%` }}
                    className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded bg-surface-3/80"
                  />
                  <span className="relative truncate">
                    {highlightMatch(p.name, politySearch)}
                  </span>
                  <span className="relative font-num text-[10px] text-ink-faint shrink-0">
                    {p.count}
                  </span>
                </button>
              );
            })}
          </div>
        </FacetSection>

        {/* World Regions */}
        <FacetSection id="regions" title="World Regions" count={f.regions.length} defaultOpen={false}>
          <FacetBarList
            buckets={facets?.regions || []}
            selected={f.regions}
            filterKey="regions"
          />
        </FacetSection>

        {/* Drivers */}
        <FacetSection id="drivers" title="Causal Drivers" count={f.drivers.length} defaultOpen={false}>
          <FacetBarList
            buckets={facets?.drivers || []}
            selected={f.drivers}
            filterKey="drivers"
          />
        </FacetSection>

        {/* Provenance Datasets */}
        <FacetSection id="sources" title="Provenance Datasets" count={f.sources.length} defaultOpen={false}>
          <FacetBarList
            buckets={facets?.sources || []}
            selected={f.sources}
            filterKey="sources"
          />
        </FacetSection>

        {/* Outcome & Geographic Scope */}
        <FacetSection
          id="outcomes"
          title="Outcome & Geographic Scope"
          count={f.outcomeTypes.length + f.scopes.length}
          defaultOpen={false}
        >
          <div className="space-y-2">
            <FacetBarList
              buckets={facets?.scopes || []}
              selected={f.scopes}
              filterKey="scopes"
            />
            <div className="border-t border-line/60 pt-1.5">
              <FacetBarList
                buckets={facets?.outcomes || []}
                selected={f.outcomeTypes}
                filterKey="outcomeTypes"
              />
            </div>
          </div>
        </FacetSection>
      </div>
    </aside>
  );
};

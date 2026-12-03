import React, { useDeferredValue, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Compass,
  Download,
  List,
  Moon,
  PanelLeft,
  Scale,
  Sparkles,
  Sun,
} from 'lucide-react';
import { api } from './api/client';
import { useWorkbenchStore, type FilterState } from './store/useWorkbenchStore';
import { FilterSidebar } from './components/FilterSidebar';
import { MapCanvas } from './components/MapCanvas';
import { TimelineDock } from './components/TimelineDock';
import { ConflictDrawer } from './components/ConflictDrawer';
import { ConflictListDrawer } from './components/ConflictListDrawer';
import { AnalyticsDrawer } from './components/AnalyticsDrawer';
import { CompareModal } from './components/CompareModal';
import { ExportModal } from './components/ExportModal';
import { SearchAutocomplete } from './components/SearchAutocomplete';

export const App: React.FC = () => {
  const st = useWorkbenchStore();
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', st.uiTheme === 'dark');
    root.classList.toggle('light', st.uiTheme === 'light');
  }, [st.uiTheme]);

  const rawFilters: FilterState = {
    startYear: st.startYear,
    endYear: st.endYear,
    temporalMode: st.temporalMode,
    granularities: st.granularities,
    conflictTypes: st.conflictTypes,
    drivers: st.drivers,
    regions: st.regions,
    eras: st.eras,
    outcomeTypes: st.outcomeTypes,
    scopes: st.scopes,
    sources: st.sources,
    polityIds: st.polityIds,
    minCertainty: st.minCertainty,
    minCasualties: st.minCasualties,
    casualtyEstimate: st.casualtyEstimate,
    minDurationYears: st.minDurationYears,
    q: st.q,
    drawnPolygon: st.drawnPolygon,
    scopedConflict: st.scopedConflict,
  };

  // Defer filter object slightly during rapid scrubbing/typing for 60fps UI responsiveness
  const filters = useDeferredValue(rawFilters);
  const filterKey = JSON.stringify(filters);

  const { data: mapData, isFetching: mapFetching } = useQuery({
    queryKey: ['map-conflicts', filterKey],
    queryFn: () => api.getMapConflicts(filters, 20000),
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const { data: facets } = useQuery({
    queryKey: ['facets', filterKey],
    queryFn: () => api.getFacets(filters),
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const { data: histogram } = useQuery({
    queryKey: ['histogram', filterKey, st.timelineDomainStart, st.timelineDomainEnd],
    queryFn: () => api.getHistogram(filters, st.timelineDomainStart, st.timelineDomainEnd, 110),
    placeholderData: (prev) => prev,
    staleTime: 20_000,
  });

  const { data: borderData } = useQuery({
    queryKey: ['border-snapshots'],
    queryFn: api.getBorderSnapshots,
    staleTime: 5 * 60_000,
  });

  const { data: selectedDossier } = useQuery({
    queryKey: ['dossier', st.selectedConflictId],
    queryFn: () => api.getDossier(st.selectedConflictId!),
    enabled: Boolean(st.selectedConflictId),
  });

  const { data: analyticsData, isLoading: analyticsLoading } = useQuery({
    queryKey: [
      'analytics',
      filterKey,
      st.syncAnalyticsToViewport ? st.viewportBbox : null,
    ],
    queryFn: () =>
      api.getAnalyticsSummary(filters, st.syncAnalyticsToViewport ? st.viewportBbox : null),
    enabled: st.analyticsOpen,
  });

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090d16] text-slate-100 overflow-hidden">
      {/* Top Research Command Bar */}
      <header className="h-12 shrink-0 px-4 bg-slate-950/95 border-b border-slate-800/90 flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-3">
          {!st.sidebarOpen && (
            <button
              onClick={() => st.setSidebarOpen(true)}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Open Filter Sidebar"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-rose-600 flex items-center justify-center shadow-lg">
              <Compass className="w-4 h-4 text-slate-950" />
            </div>
            <div>
              <h1 className="font-serif-display text-base font-semibold tracking-tight text-white leading-none">
                WarAtlas
              </h1>
              <p className="text-[10px] text-slate-400 hidden sm:block">
                Geohistorical Conflict Research Workbench (3000 BCE – Present)
              </p>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-2 ml-2 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                mapFetching ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <span className="font-mono-num text-slate-200 font-medium">
              {(mapData?.total ?? 0).toLocaleString()}
            </span>
            <span className="text-slate-400">conflicts</span>
          </div>
        </div>

        {/* Center Quick Search with Live Autocomplete Suggestions */}
        <div className="hidden md:block flex-1 max-w-sm">
          <SearchAutocomplete compact placeholder="Quick jump: World War, El Alamein, Punic..." />
        </div>

        {/* Right Workbench Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={st.toggleUiTheme}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 hover:bg-slate-800 text-xs font-medium transition cursor-pointer"
            title={st.uiTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {st.uiTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span className="hidden xl:inline">
              {st.uiTheme === 'dark' ? 'Light' : 'Dark'}
            </span>
          </button>
          <button
            onClick={() => {
              setListOpen((o) => !o);
              if (st.analyticsOpen) st.setAnalyticsOpen(false);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              listOpen
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Index</span>
          </button>

          <button
            onClick={() => {
              st.setAnalyticsOpen(!st.analyticsOpen);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              st.analyticsOpen
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Analytics</span>
          </button>

          <button
            onClick={() => st.setCompareOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              st.compareIds.length > 0
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Compare</span>
            {st.compareIds.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-sky-500 text-slate-950 font-mono-num text-[10px] font-bold">
                {st.compareIds.length}
              </span>
            )}
          </button>

          <button
            onClick={() => st.setExportOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export Data</span>
          </button>
        </div>
      </header>

      {/* Main Workspace (Sidebar + WebGL Map Canvas) */}
      <div className="flex-1 flex min-h-0 relative">
        {st.sidebarOpen && <FilterSidebar facets={facets} />}

        <main className="flex-1 relative min-w-0">
          <MapCanvas
            conflicts={mapData?.items || []}
            selectedDossier={selectedDossier}
            borderSnapshots={borderData?.snapshots || []}
            martinTileTemplate={borderData?.martin_tile_template}
          />

          {/* Quick Landmark Jump Pill when nothing selected */}
          {!st.selectedConflictId && !st.analyticsOpen && (
            <div className="absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800 text-[11px]">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-slate-400">Landmark Dossiers:</span>
              {[
                { slug: 'greco-persian-wars', label: 'Greco-Persian' },
                { slug: 'second-punic-war', label: '2nd Punic' },
                { slug: 'mongol-conquests', label: 'Mongols' },
                { slug: 'thirty-years-war', label: '30 Years' },
                { slug: 'napoleonic-wars', label: 'Napoleonic' },
                { slug: 'second-world-war', label: 'WWII' },
              ].map((l) => (
                <button
                  key={l.slug}
                  onClick={() => st.selectConflict(l.slug)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-amber-300 border border-slate-800 cursor-pointer"
                >
                  {l.label}
                </button>
              ))}
            </div>
          )}
        </main>

        {/* Sortable Matched Index Drawer */}
        {listOpen && !selectedDossier && !st.analyticsOpen && (
          <ConflictListDrawer conflicts={mapData?.items || []} onClose={() => setListOpen(false)} />
        )}

        {/* Expandable Conflict Dossier Drawer */}
        {selectedDossier && <ConflictDrawer dossier={selectedDossier} />}

        {/* Synchronized Analytics Overlay */}
        {st.analyticsOpen && (
          <AnalyticsDrawer analytics={analyticsData} isLoading={analyticsLoading} />
        )}
      </div>

      {/* Bottom Temporal Control Deck */}
      <TimelineDock
        bins={histogram?.bins || []}
        totalMatched={mapData?.total ?? facets?.total_conflicts ?? 0}
      />

      {/* Modals */}
      {st.compareOpen && <CompareModal />}
      {st.exportOpen && <ExportModal totalMatched={mapData?.total ?? 0} />}
    </div>
  );
};

export default App;

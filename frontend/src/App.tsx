import React, { Suspense, useCallback, useState } from 'react';
import { Toaster } from 'sonner';
import { TooltipProvider } from './components/ui';
import { CommandPalette } from './features/command/CommandPalette';
import { ShortcutsDialog } from './features/command/ShortcutsDialog';
import { CompareModal, CompareTray } from './features/compare/CompareModal';
import { FilterPanel } from './features/filters/FilterPanel';
import { MapCanvas } from './features/map/MapCanvas';
import { TimelineDock } from './features/timeline/TimelineDock';
import { useHotkeys } from './hooks/useHotkeys';
import { useWorkbenchQueries } from './hooks/useWorkbenchQueries';
import { NavRail } from './layout/NavRail';
import { RightPanel } from './layout/RightPanel';
import { TopBar } from './layout/TopBar';
import { useWB, wb } from './store/useWorkbenchStore';

const LazyExportModal = React.lazy(() => import('./features/export/ExportModal'));

export const App: React.FC = () => {
  const [layersPopoverOpen, setLayersPopoverOpen] = useState(false);

  const { filtersOpen, exportOpen } = useWB((s) => ({
    filtersOpen: s.filtersOpen,
    exportOpen: s.exportOpen,
  }));

  const {
    scale,
    mapQuery,
    facetsQuery,
    histogramQuery,
    bordersQuery,
    dossierQuery,
    analyticsQuery,
    apiOffline,
    refetchAll,
  } = useWorkbenchQueries();

  const stepBattle = useCallback(
    (delta: -1 | 1) => {
      const geoChildren = (dossierQuery.data?.children || []).filter(
        (c) => c.lon != null && c.lat != null
      );
      if (geoChildren.length === 0) return;
      const cur = wb().activeBattleIndex;
      const nextIdx =
        cur === null ? 0 : (cur + delta + geoChildren.length) % geoChildren.length;
      wb().setActiveBattleIndex(nextIdx);
      const b = geoChildren[nextIdx];
      if (b.lon != null && b.lat != null) {
        wb().flyTo(b.lon, b.lat, 6.8);
      }
    },
    [dossierQuery.data]
  );

  useHotkeys({
    onToggleLayersPopover: useCallback(() => setLayersPopoverOpen((o) => !o), []),
    onStepBattle: stepBattle,
  });

  const totalMatched =
    mapQuery.data?.total ?? facetsQuery.data?.total_conflicts ?? 0;

  return (
    <TooltipProvider>
      <div className="h-screen w-screen flex flex-col bg-canvas text-ink overflow-hidden">
        <TopBar
          totalMatched={totalMatched}
          isFetching={mapQuery.isFetching}
          apiOffline={apiOffline}
          onRetry={refetchAll}
        />

        {/* Main Workbench Stage: NavRail + Optional Filter Column + Resizing Map + Optional Right Column */}
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          <NavRail />

          {filtersOpen && <FilterPanel facets={facetsQuery.data} />}

          <main className="flex-1 relative min-w-0 h-full">
            <MapCanvas
              conflicts={mapQuery.data?.items || []}
              isFetching={mapQuery.isFetching}
              apiOffline={apiOffline}
              onRetry={refetchAll}
              selectedDossier={dossierQuery.data}
              borderSnapshots={bordersQuery.data?.snapshots || []}
              martinTileTemplate={bordersQuery.data?.martin_tile_template}
              layersOpen={layersPopoverOpen}
              onLayersOpenChange={setLayersPopoverOpen}
            />
            <CompareTray />
          </main>

          <RightPanel
            conflicts={mapQuery.data?.items || []}
            totalMatched={totalMatched}
            selectedDossier={dossierQuery.data}
            dossierLoading={dossierQuery.isLoading}
            analytics={analyticsQuery.data}
            analyticsLoading={analyticsQuery.isLoading}
            onStepBattle={stepBattle}
          />
        </div>

        <TimelineDock
          bins={histogramQuery.data?.bins || []}
          scale={scale}
        />

        <CompareModal />
        {exportOpen && (
          <Suspense fallback={null}>
            <LazyExportModal totalMatched={totalMatched} />
          </Suspense>
        )}
        <CommandPalette />
        <ShortcutsDialog />
        <Toaster position="bottom-left" closeButton />
      </div>
    </TooltipProvider>
  );
};

export default App;

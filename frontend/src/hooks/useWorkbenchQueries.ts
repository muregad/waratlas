import { useDeferredValue, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { makeEdges, type TimeScale } from '../features/timeline/timeScale';
import { useFilterState, useWB } from '../store/useWorkbenchStore';

export const HISTOGRAM_BIN_COUNT = 110;

export function useWorkbenchQueries() {
  const rawFilters = useFilterState();
  const deferredFilters = useDeferredValue(rawFilters);
  const filterKey = useMemo(() => JSON.stringify(deferredFilters), [deferredFilters]);

  // Histogram ignores startYear/endYear on the server — avoid refetching it during playback!
  const nonTimeFilterKey = useMemo(() => {
    const { startYear: _s, endYear: _e, temporalMode: _m, ...rest } = deferredFilters;
    return JSON.stringify(rest);
  }, [deferredFilters]);

  const {
    timelineDomainStart,
    timelineDomainEnd,
    timelineScale,
    selectedConflictId,
    rightTopKind,
    syncAnalyticsToViewport,
    viewportBbox,
  } = useWB((s) => ({
    timelineDomainStart: s.timelineDomainStart,
    timelineDomainEnd: s.timelineDomainEnd,
    timelineScale: s.timelineScale,
    selectedConflictId: s.selectedConflictId,
    rightTopKind: s.rightStack[s.rightStack.length - 1]?.kind ?? null,
    syncAnalyticsToViewport: s.syncAnalyticsToViewport,
    viewportBbox: s.viewportBbox,
  }));

  const scale: TimeScale = useMemo(
    () => ({
      domain: [timelineDomainStart, timelineDomainEnd],
      weighted: timelineScale === 'era_weighted',
    }),
    [timelineDomainStart, timelineDomainEnd, timelineScale]
  );

  const histogramEdges = useMemo(() => makeEdges(scale, HISTOGRAM_BIN_COUNT), [scale]);

  const mapQuery = useQuery({
    queryKey: ['map-conflicts', filterKey],
    queryFn: ({ signal }) => api.getMapConflicts(deferredFilters, 20000, signal),
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const facetsQuery = useQuery({
    queryKey: ['facets', filterKey],
    queryFn: ({ signal }) => api.getFacets(deferredFilters, signal),
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const histogramQuery = useQuery({
    queryKey: [
      'histogram',
      nonTimeFilterKey,
      timelineDomainStart,
      timelineDomainEnd,
      timelineScale,
    ],
    queryFn: ({ signal }) =>
      api.getHistogram(
        deferredFilters,
        timelineDomainStart,
        timelineDomainEnd,
        { edges: histogramEdges },
        signal
      ),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });

  const bordersQuery = useQuery({
    queryKey: ['border-snapshots'],
    queryFn: () => api.getBorderSnapshots(),
    staleTime: 5 * 60_000,
  });

  const dossierQuery = useQuery({
    queryKey: ['dossier', selectedConflictId],
    queryFn: ({ signal }) => api.getDossier(selectedConflictId!, signal),
    enabled: Boolean(selectedConflictId),
    staleTime: 60_000,
  });

  const analyticsEnabled = rightTopKind === 'analytics';
  const analyticsQuery = useQuery({
    queryKey: [
      'analytics',
      filterKey,
      syncAnalyticsToViewport ? viewportBbox : null,
    ],
    queryFn: ({ signal }) =>
      api.getAnalyticsSummary(
        deferredFilters,
        syncAnalyticsToViewport ? viewportBbox : null,
        signal
      ),
    enabled: analyticsEnabled,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });

  const apiOffline = mapQuery.isError && !mapQuery.isFetching;

  return {
    filters: deferredFilters,
    scale,
    mapQuery,
    facetsQuery,
    histogramQuery,
    bordersQuery,
    dossierQuery,
    analyticsQuery,
    apiOffline,
    refetchAll: () => {
      mapQuery.refetch();
      facetsQuery.refetch();
      histogramQuery.refetch();
      bordersQuery.refetch();
    },
  };
}

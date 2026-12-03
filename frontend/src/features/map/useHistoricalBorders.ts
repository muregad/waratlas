import { useEffect, useMemo, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import type { ThemeTokens } from '../../theme/useThemeTokens';

export function findClosestSnapshot(targetYear: number, snapshots: number[]): number {
  if (!snapshots.length) return 1914;
  let chosen = snapshots[0];
  for (const s of snapshots) {
    if (s <= targetYear) chosen = s;
    else break;
  }
  return chosen;
}

interface HistoricalBordersParams {
  mapRef: React.RefObject<maplibregl.Map | null>;
  styleVersion: number;
  showHistoricalBorders: boolean;
  borderOpacity: number;
  startYear: number;
  endYear: number;
  borderSnapshots: number[];
  martinTileTemplate?: string;
  tokens: ThemeTokens;
}

export function useHistoricalBorders({
  mapRef,
  styleVersion,
  showHistoricalBorders,
  borderOpacity,
  startYear,
  endYear,
  borderSnapshots,
  martinTileTemplate,
  tokens,
}: HistoricalBordersParams) {
  const [hoveredPolity, setHoveredPolity] = useState<string | null>(null);

  const targetBorderYear = useMemo(() => {
    const mid = endYear - startYear <= 200 ? Math.round((startYear + endYear) / 2) : endYear;
    return findClosestSnapshot(mid, borderSnapshots);
  }, [startYear, endYear, borderSnapshots]);

  // Mount/update MVT source & layers whenever style or snapshot year changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;

    const sourceId = 'historical-borders-mvt';
    const fillId = 'historical-borders-fill';
    const lineId = 'historical-borders-line';
    const labelId = 'historical-borders-label';

    const removeExisting = () => {
      for (const lid of [labelId, lineId, fillId]) {
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };

    if (!showHistoricalBorders || !borderSnapshots.length) {
      removeExisting();
      setHoveredPolity(null);
      return;
    }

    const template =
      martinTileTemplate ||
      'http://localhost:3001/mvt_historical_borders/{z}/{x}/{y}?year={year}';
    const tileUrl = template.replace('{year}', String(targetBorderYear));

    removeExisting();
    try {
      map.addSource(sourceId, {
        type: 'vector',
        tiles: [tileUrl],
        minzoom: 0,
        maxzoom: 12,
      });

      map.addLayer({
        id: fillId,
        type: 'fill',
        source: sourceId,
        'source-layer': 'historical_borders',
        paint: {
          'fill-color': ['coalesce', ['get', 'color_hex'], tokens.brass],
          'fill-opacity': borderOpacity,
        },
      });

      map.addLayer({
        id: lineId,
        type: 'line',
        source: sourceId,
        'source-layer': 'historical_borders',
        paint: {
          'line-color': tokens.theme === 'light' ? '#5c5242' : '#9aa4b4',
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 6, 1.25],
          'line-dasharray': [2.5, 1.5],
          'line-opacity': Math.min(0.85, borderOpacity + 0.28),
        },
      });

      map.addLayer({
        id: labelId,
        type: 'symbol',
        source: sourceId,
        'source-layer': 'historical_borders',
        minzoom: 2.3,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 2, 9.5, 6, 12],
          'text-letter-spacing': 0.08,
          'text-max-width': 8,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': tokens.ink,
          'text-halo-color': tokens.canvas,
          'text-halo-width': 1.4,
          'text-opacity': 0.78,
        },
      });
    } catch {
      // Transient style race; next styleVersion tick will reconcile.
    }
  }, [
    mapRef,
    styleVersion,
    showHistoricalBorders,
    targetBorderYear,
    borderOpacity,
    borderSnapshots,
    martinTileTemplate,
    tokens,
  ]);

  // Fast paint-only opacity update when user drags opacity slider
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    if (map.getLayer('historical-borders-fill')) {
      map.setPaintProperty('historical-borders-fill', 'fill-opacity', borderOpacity);
    }
    if (map.getLayer('historical-borders-line')) {
      map.setPaintProperty(
        'historical-borders-line',
        'line-opacity',
        Math.min(0.85, borderOpacity + 0.28)
      );
    }
  }, [mapRef, styleVersion, borderOpacity]);

  // Hover query on historical borders
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;

    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (!showHistoricalBorders || !map.getLayer('historical-borders-fill')) {
        setHoveredPolity(null);
        return;
      }
      const feats = map.queryRenderedFeatures(e.point, { layers: ['historical-borders-fill'] });
      const name = feats[0]?.properties?.name;
      setHoveredPolity(name ? String(name) : null);
    };

    map.on('mousemove', onMove);
    return () => {
      map.off('mousemove', onMove);
    };
  }, [mapRef, styleVersion, showHistoricalBorders]);

  return { targetBorderYear, hoveredPolity };
}

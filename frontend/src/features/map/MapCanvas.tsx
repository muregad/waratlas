import React, { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import type { ConflictDossier, ConflictMapItem } from '../../types/conflict';
import { useThemeTokens } from '../../theme/useThemeTokens';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { ActiveFilterBar } from './ActiveFilterBar';
import { HoverCard } from './HoverCard';
import { MapControls } from './MapControls';
import { MapLegend } from './MapLegend';
import {
  DrawPolygonBanner,
  MapEmptyState,
  PlaybackYearOverlay,
  WelcomeCard,
} from './MapOverlays';
import { buildBasemapStyle, useBasemap } from './useBasemap';
import { useDeckLayers, type HoverState } from './useDeckLayers';
import { useHistoricalBorders } from './useHistoricalBorders';

interface MapCanvasProps {
  conflicts: ConflictMapItem[];
  isFetching: boolean;
  apiOffline: boolean;
  onRetry: () => void;
  selectedDossier?: ConflictDossier | null;
  borderSnapshots: number[];
  martinTileTemplate?: string;
  layersOpen: boolean;
  onLayersOpenChange: (open: boolean) => void;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  conflicts,
  isFetching,
  apiOffline,
  onRetry,
  selectedDossier,
  borderSnapshots,
  martinTileTemplate,
  layersOpen,
  onLayersOpenChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const [cursorLngLat, setCursorLngLat] = useState<[number, number] | null>(null);

  const tokens = useThemeTokens();

  const {
    uiTheme,
    basemapTheme,
    globeProjection,
    startYear,
    endYear,
    showPoints,
    showHeatmap,
    showTheaters,
    showHistoricalBorders,
    showBattlePaths,
    borderOpacity,
    isDrawingPolygon,
    draftPolygonPoints,
    drawnPolygon,
    scopedConflict,
    selectedConflictId,
    hoveredConflictId,
    activeBattleIndex,
    flyToTarget,
    fitResultsTs,
  } = useWB((s) => ({
    uiTheme: s.uiTheme,
    basemapTheme: s.basemapTheme,
    globeProjection: s.globeProjection,
    startYear: s.startYear,
    endYear: s.endYear,
    showPoints: s.showPoints,
    showHeatmap: s.showHeatmap,
    showTheaters: s.showTheaters,
    showHistoricalBorders: s.showHistoricalBorders,
    showBattlePaths: s.showBattlePaths,
    borderOpacity: s.borderOpacity,
    isDrawingPolygon: s.isDrawingPolygon,
    draftPolygonPoints: s.draftPolygonPoints,
    drawnPolygon: s.drawnPolygon,
    scopedConflict: s.scopedConflict,
    selectedConflictId: s.selectedConflictId,
    hoveredConflictId: s.hoveredConflictId,
    activeBattleIndex: s.activeBattleIndex,
    flyToTarget: s.flyToTarget,
    fitResultsTs: s.fitResultsTs,
  }));

  // 1. Mount MapLibre + deck.gl overlay + ResizeObserver (keeps canvas sharp when panels toggle)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
      container: el,
      style: buildBasemapStyle(basemapTheme, uiTheme),
      center: [18, 30],
      zoom: 2.15,
      minZoom: 1.2,
      maxZoom: 14,
      attributionControl: { compact: true },
    });

    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
    map.addControl(overlay as unknown as maplibregl.IControl);

    map.on('load', () => setMapReady(true));
    map.on('moveend', () => {
      const b = map.getBounds();
      wb().setViewportBbox(
        `${b.getWest().toFixed(3)},${b.getSouth().toFixed(3)},${b.getEast().toFixed(3)},${b.getNorth().toFixed(3)}`
      );
    });

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Sync basemap style & projection
  const styleVersion = useBasemap(mapRef, mapReady, basemapTheme, uiTheme);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return;
    try {
      map.setProjection({ type: globeProjection ? 'globe' : 'mercator' });
    } catch {
      // Fallback on older WebGL contexts
    }
  }, [globeProjection, styleVersion]);

  // 3. Sync historical MVT borders
  const { targetBorderYear, hoveredPolity } = useHistoricalBorders({
    mapRef,
    styleVersion,
    showHistoricalBorders,
    borderOpacity,
    startYear,
    endYear,
    borderSnapshots,
    martinTileTemplate,
    tokens,
  });

  // 4. Polygon drawing pointer handlers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!isDrawingPolygon) {
      setCursorLngLat(null);
      map.getCanvas().style.cursor = '';
      return;
    }

    map.getCanvas().style.cursor = 'crosshair';

    const onClick = (e: maplibregl.MapMouseEvent) => {
      wb().addDraftPoint([Number(e.lngLat.lng.toFixed(4)), Number(e.lngLat.lat.toFixed(4))]);
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      setCursorLngLat([Number(e.lngLat.lng.toFixed(4)), Number(e.lngLat.lat.toFixed(4))]);
    };
    const onDblClick = (e: maplibregl.MapMouseEvent) => {
      if (wb().draftPolygonPoints.length >= 3) {
        e.preventDefault();
        wb().finishDraftPolygon();
      }
    };

    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('dblclick', onDblClick);

    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
      map.off('dblclick', onDblClick);
      if (map.getCanvas()) map.getCanvas().style.cursor = '';
    };
  }, [isDrawingPolygon]);

  // 5. Camera helpers: flyTo, auto-fly on dossier selection, fitResults
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lon, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? 5.5,
      duration: 950,
      essential: true,
    });
  }, [flyToTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedDossier) return;
    if (selectedDossier.lon != null && selectedDossier.lat != null) {
      const targetZoom =
        selectedDossier.geographic_scope === 'global'
          ? 2.6
          : selectedDossier.geographic_scope === 'continental'
          ? 3.8
          : selectedDossier.granularity === 'battle' || selectedDossier.granularity === 'siege'
          ? 7.0
          : 5.0;
      map.flyTo({
        center: [selectedDossier.lon, selectedDossier.lat],
        zoom: targetZoom,
        duration: 900,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDossier?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitResultsTs) return;
    const pts = conflicts.filter((c) => c.lon != null && c.lat != null);
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.flyTo({ center: [pts[0].lon!, pts[0].lat!], zoom: 6, duration: 850 });
      return;
    }
    let minLon = 180,
      maxLon = -180,
      minLat = 85,
      maxLat = -85;
    for (const p of pts) {
      if (p.lon! < minLon) minLon = p.lon!;
      if (p.lon! > maxLon) maxLon = p.lon!;
      if (p.lat! < minLat) minLat = p.lat!;
      if (p.lat! > maxLat) maxLat = p.lat!;
    }
    map.fitBounds(
      [
        [minLon, minLat],
        [maxLon, maxLat],
      ],
      { padding: 56, maxZoom: 8, duration: 900 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitResultsTs]);

  // 6. GPU deck.gl layers
  useDeckLayers({
    overlayRef,
    conflicts,
    selectedDossier,
    selectedConflictId,
    hoveredConflictId,
    activeBattleIndex,
    showPoints,
    showHeatmap,
    showTheaters,
    showBattlePaths,
    drawnPolygon,
    draftPolygonPoints,
    cursorLngLat,
    isDrawingPolygon,
    scopedConflict,
    tokens,
    onHoverCard: setHovered,
  });

  const handleZoom = useCallback((delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: map.getZoom() + delta, duration: 240 });
  }, []);

  const handleResetCamera = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: [18, 30], zoom: 2.15, bearing: 0, pitch: 0, duration: 850 });
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-canvas">
      <div ref={containerRef} className="w-full h-full" />

      <ActiveFilterBar />
      <PlaybackYearOverlay />
      <DrawPolygonBanner />

      <MapControls
        onZoom={handleZoom}
        onResetCamera={handleResetCamera}
        layersOpen={layersOpen}
        onLayersOpenChange={onLayersOpenChange}
      />

      <MapLegend
        targetBorderYear={targetBorderYear}
        hoveredPolity={hoveredPolity}
        hasBorders={borderSnapshots.length > 0}
      />

      <WelcomeCard />

      <MapEmptyState
        isEmpty={conflicts.length === 0}
        isFetching={isFetching}
        apiOffline={apiOffline}
        onRetry={onRetry}
      />

      <HoverCard hovered={hovered} />
    </div>
  );
};

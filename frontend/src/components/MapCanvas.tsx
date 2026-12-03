import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { ArcLayer, GeoJsonLayer, ScatterplotLayer } from '@deck.gl/layers';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import {
  Check,
  Compass,
  Flame,
  Globe,
  Layers,
  Map as MapIcon,
  Pentagon,
  Shield,
  X,
} from 'lucide-react';
import type { ConflictDossier, ConflictMapItem } from '../types/conflict';
import { useWorkbenchStore, type BasemapTheme } from '../store/useWorkbenchStore';
import { formatNumber, formatYear, formatYearRange, getTypeColor } from '../utils/format';

interface MapCanvasProps {
  conflicts: ConflictMapItem[];
  selectedDossier?: ConflictDossier | null;
  borderSnapshots: number[];
  martinTileTemplate?: string;
}

const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY || '';
const CARTO_QS = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : '';

function getBasemapStyle(theme: BasemapTheme): maplibregl.StyleSpecification {
  const tilesByTheme: Record<BasemapTheme, { url: string; attribution: string; bg: string }> = {
    dark: {
      url: `https://basemaps.cartocdn.com/rastertiles/dark_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`,
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      bg: '#090d16',
    },
    terrain: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri — US National Park Service Physical Relief',
      bg: '#102030',
    },
    archival: {
      url: `https://basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`,
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      bg: '#e8e2d5',
    },
  };
  const cfg = tilesByTheme[theme];
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'raster',
        tiles: [cfg.url],
        tileSize: 256,
        attribution: cfg.attribution,
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': cfg.bg } },
      {
        id: 'basemap-tiles',
        type: 'raster',
        source: 'basemap',
        paint: {
          'raster-opacity': theme === 'archival' ? 0.85 : 0.92,
          'raster-saturation': theme === 'archival' ? -0.35 : -0.15,
        },
      },
    ],
  };
}

function findClosestSnapshot(targetYear: number, snapshots: number[]): number {
  if (!snapshots.length) return 1914;
  let chosen = snapshots[0];
  for (const s of snapshots) {
    if (s <= targetYear) chosen = s;
    else break;
  }
  return chosen;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  conflicts,
  selectedDossier,
  borderSnapshots,
  martinTileTemplate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [hovered, setHovered] = useState<{ item: ConflictMapItem; x: number; y: number } | null>(null);
  const [hoveredBorder, setHoveredBorder] = useState<string | null>(null);

  const {
    startYear,
    endYear,
    showPoints,
    showHeatmap,
    showTheaters,
    showHistoricalBorders,
    showBattlePaths,
    basemapTheme,
    globeProjection,
    borderOpacity,
    isDrawingPolygon,
    draftPolygonPoints,
    drawnPolygon,
    scopedConflict,
    selectedConflictId,
    activeBattleIndex,
    flyToTarget,
    setLayerField,
    selectConflict,
    clearScopedConflict,
    addDraftPoint,
    finishDraftPolygon,
    setDrawingPolygon,
    clearDrawnPolygon,
    setViewportBbox,
  } = useWorkbenchStore();

  const targetBorderYear = useMemo(() => {
    const mid = endYear - startYear <= 200 ? Math.round((startYear + endYear) / 2) : endYear;
    return findClosestSnapshot(mid, borderSnapshots);
  }, [startYear, endYear, borderSnapshots]);

  // Initialize MapLibre + deck.gl overlay
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getBasemapStyle(basemapTheme),
      center: [18, 30],
      zoom: 2.1,
      minZoom: 1.2,
      maxZoom: 14,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
    map.addControl(overlay as unknown as maplibregl.IControl);

    map.on('load', () => {
      setMapReady(true);
    });

    map.on('moveend', () => {
      const b = map.getBounds();
      setViewportBbox(
        `${b.getWest().toFixed(3)},${b.getSouth().toFixed(3)},${b.getEast().toFixed(3)},${b.getNorth().toFixed(3)}`
      );
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap theme
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setMapReady(false);
    map.setStyle(getBasemapStyle(basemapTheme));
    map.once('styledata', () => setMapReady(true));
  }, [basemapTheme]);

  // Switch projection (Globe vs Mercator)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      map.setProjection({ type: globeProjection ? 'globe' : 'mercator' });
    } catch {
      // Fallback if unsupported in older WebGL context
    }
  }, [globeProjection, mapReady]);

  // Sync Martin MVT Historical Borders Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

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
          'fill-color': ['coalesce', ['get', 'color_hex'], '#475569'],
          'fill-opacity': borderOpacity,
        },
      });

      map.addLayer({
        id: lineId,
        type: 'line',
        source: sourceId,
        'source-layer': 'historical_borders',
        paint: {
          'line-color': basemapTheme === 'archival' ? '#334155' : '#94a3b8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 6, 1.3],
          'line-opacity': Math.min(0.85, borderOpacity + 0.3),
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
          'text-size': ['interpolate', ['linear'], ['zoom'], 2, 9, 6, 12],
          'text-max-width': 8,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': basemapTheme === 'archival' ? '#1e293b' : '#cbd5e1',
          'text-halo-color': basemapTheme === 'archival' ? '#f8fafc' : '#090d16',
          'text-halo-width': 1.2,
          'text-opacity': 0.78,
        },
      });
    } catch {
      // Ignore transient style load race
    }
  }, [mapReady, showHistoricalBorders, targetBorderYear, borderOpacity, basemapTheme, borderSnapshots, martinTileTemplate]);

  // Handle polygon drawing click events & border hover
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      if (isDrawingPolygon) {
        addDraftPoint([Number(e.lngLat.lng.toFixed(4)), Number(e.lngLat.lat.toFixed(4))]);
      }
    };

    const handleMouseMove = (e: maplibregl.MapMouseEvent) => {
      if (!showHistoricalBorders || !map.getLayer('historical-borders-fill')) {
        setHoveredBorder(null);
        return;
      }
      const feats = map.queryRenderedFeatures(e.point, { layers: ['historical-borders-fill'] });
      if (feats.length > 0) {
        const name = feats[0].properties?.name;
        setHoveredBorder(name ? String(name) : null);
      } else {
        setHoveredBorder(null);
      }
    };

    map.on('click', handleClick);
    map.on('mousemove', handleMouseMove);
    map.getCanvas().style.cursor = isDrawingPolygon ? 'crosshair' : '';

    return () => {
      map.off('click', handleClick);
      map.off('mousemove', handleMouseMove);
      if (map.getCanvas()) map.getCanvas().style.cursor = '';
    };
  }, [isDrawingPolygon, addDraftPoint, showHistoricalBorders]);

  // Fly-to camera helper
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lon, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? 5.5,
      duration: 1100,
      essential: true,
    });
  }, [flyToTarget]);

  // Auto-fly to selected conflict when dossier loads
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
        duration: 1000,
      });
    }
  }, [selectedDossier?.id]);

  // Build GPU deck.gl layers
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const layers: any[] = [];

    // 1. Custom Drawn Spatial Filter Polygon (or Draft Polygon)
    const polyFeature = drawnPolygon
      ? { type: 'Feature', geometry: drawnPolygon, properties: {} }
      : draftPolygonPoints.length >= 2
      ? {
          type: 'Feature',
          geometry:
            draftPolygonPoints.length >= 3
              ? { type: 'Polygon', coordinates: [[...draftPolygonPoints, draftPolygonPoints[0]]] }
              : { type: 'LineString', coordinates: draftPolygonPoints },
          properties: {},
        }
      : null;

    if (polyFeature) {
      layers.push(
        new GeoJsonLayer({
          id: 'spatial-filter-polygon',
          data: polyFeature as any,
          filled: true,
          stroked: true,
          getFillColor: [56, 189, 248, 38],
          getLineColor: [56, 189, 248, 230],
          getLineWidth: 2,
          lineWidthMinPixels: 2,
        })
      );
    }

    // 2. Selected Conflict Theater Polygon
    if (showTheaters && selectedDossier?.theater_geojson) {
      layers.push(
        new GeoJsonLayer({
          id: 'selected-theater-polygon',
          data: {
            type: 'Feature',
            geometry: selectedDossier.theater_geojson,
            properties: { name: selectedDossier.name },
          } as any,
          filled: true,
          stroked: true,
          getFillColor: [245, 158, 11, 48],
          getLineColor: [245, 158, 11, 220],
          getLineWidth: 2,
          lineWidthMinPixels: 2,
        })
      );
    }

    // 3. Conflict Density Heatmap
    if (showHeatmap && conflicts.length > 0) {
      layers.push(
        new HeatmapLayer<ConflictMapItem>({
          id: 'conflicts-heatmap',
          data: conflicts,
          getPosition: (d) => [d.lon ?? 0, d.lat ?? 0],
          getWeight: (d) => Math.max(1, Math.log10((d.casualties_best || 500) + 10)),
          radiusPixels: 42,
          intensity: 1.4,
          threshold: 0.05,
        })
      );
    }

    // 4. Main Conflict Scatterplot Layer
    if (showPoints && conflicts.length > 0) {
      layers.push(
        new ScatterplotLayer<ConflictMapItem>({
          id: 'conflicts-scatter',
          data: conflicts,
          pickable: !isDrawingPolygon,
          opacity: 0.9,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 3.5,
          radiusMaxPixels: 24,
          lineWidthMinPixels: 1,
          getPosition: (d) => [d.lon ?? 0, d.lat ?? 0],
          getRadius: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            if (isSel) return 15;
            const cas = d.casualties_best || 0;
            const base = d.granularity === 'war' ? 6.5 : d.granularity === 'campaign' ? 5.2 : 3.8;
            return cas > 0 ? Math.min(20, base + Math.log10(cas + 10) * 1.9) : base;
          },
          getFillColor: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            if (isSel) return [251, 191, 36, 255];
            const rgba = getTypeColor(d.conflict_types).rgba;
            if (selectedConflictId && !scopedConflict) {
              return [rgba[0], rgba[1], rgba[2], 70];
            }
            return rgba;
          },
          getLineColor: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            return isSel ? [255, 255, 255, 255] : [15, 23, 42, 200];
          },
          updateTriggers: {
            getFillColor: [selectedConflictId, scopedConflict?.id],
            getRadius: [selectedConflictId],
            getLineColor: [selectedConflictId],
          },
          onHover: (info) => {
            if (info.object) {
              setHovered({ item: info.object as ConflictMapItem, x: info.x, y: info.y });
            } else {
              setHovered(null);
            }
          },
          onClick: (info) => {
            if (info.object && !isDrawingPolygon) {
              const obj = info.object as ConflictMapItem;
              selectConflict(obj.id);
            }
          },
        })
      );
    }

    // 5. Child Battle Markers for Selected War (and focused step arcs only while stepping)
    const geoChildren = (selectedDossier?.children || []).filter(
      (c) => c.lon != null && c.lat != null
    );
    if (geoChildren.length > 0) {
      if (showBattlePaths && activeBattleIndex !== null && geoChildren.length >= 2) {
        const focusedArcs: {
          source: [number, number];
          target: [number, number];
          kind: 'incoming' | 'outgoing';
        }[] = [];

        if (activeBattleIndex > 0 && activeBattleIndex < geoChildren.length) {
          const prev = geoChildren[activeBattleIndex - 1];
          const curr = geoChildren[activeBattleIndex];
          focusedArcs.push({
            source: [prev.lon!, prev.lat!],
            target: [curr.lon!, curr.lat!],
            kind: 'incoming',
          });
        }
        if (activeBattleIndex >= 0 && activeBattleIndex < geoChildren.length - 1) {
          const curr = geoChildren[activeBattleIndex];
          const next = geoChildren[activeBattleIndex + 1];
          focusedArcs.push({
            source: [curr.lon!, curr.lat!],
            target: [next.lon!, next.lat!],
            kind: 'outgoing',
          });
        }

        if (focusedArcs.length > 0) {
          layers.push(
            new ArcLayer({
              id: 'battle-sequence-arcs',
              data: focusedArcs,
              getSourcePosition: (d: any) => d.source,
              getTargetPosition: (d: any) => d.target,
              getSourceColor: (d: any) =>
                d.kind === 'incoming' ? [251, 191, 36, 235] : [251, 191, 36, 110],
              getTargetColor: (d: any) =>
                d.kind === 'incoming' ? [239, 68, 68, 245] : [148, 163, 184, 110],
              getWidth: (d: any) => (d.kind === 'incoming' ? 3 : 1.75),
            })
          );
        }
      }

      layers.push(
        new ScatterplotLayer({
          id: 'selected-war-battles',
          data: geoChildren,
          pickable: true,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          getPosition: (d: any) => [d.lon, d.lat],
          getRadius: (_d: any, { index }: { index: number }) =>
            activeBattleIndex === index ? 12 : 6.5,
          getFillColor: (_d: any, { index }: { index: number }) =>
            activeBattleIndex === index ? [255, 255, 255, 255] : [251, 191, 36, 240],
          getLineColor: [239, 68, 68, 255],
          lineWidthMinPixels: 2,
          updateTriggers: {
            getRadius: [activeBattleIndex],
            getFillColor: [activeBattleIndex],
          },
          onHover: (info: any) => {
            if (info.object) {
              const ch = info.object;
              setHovered({
                item: {
                  id: ch.id,
                  slug: ch.slug,
                  name: ch.name,
                  granularity: ch.granularity,
                  start_year: ch.start_year,
                  end_year: ch.end_year,
                  start_precision: 'year',
                  end_precision: 'year',
                  era: selectedDossier?.era || '',
                  region: selectedDossier?.region || '',
                  conflict_types: selectedDossier?.conflict_types || [],
                  drivers: [],
                  geographic_scope: 'local',
                  outcome_type: ch.outcome_type || 'unknown',
                  certainty_score: selectedDossier?.certainty_score ?? 0.85,
                  casualties_best: ch.casualties_best ?? null,
                  lon: ch.lon,
                  lat: ch.lat,
                  has_theater: false,
                  source_codes: [],
                  location_name: ch.location_name,
                  belligerents_preview: [],
                },
                x: info.x,
                y: info.y,
              });
            } else {
              setHovered(null);
            }
          },
          onClick: (info: any) => {
            if (info.object) selectConflict(info.object.id);
          },
        })
      );
    }

    overlay.setProps({ layers });
  }, [
    conflicts,
    selectedDossier,
    selectedConflictId,
    activeBattleIndex,
    showPoints,
    showHeatmap,
    showTheaters,
    showBattlePaths,
    drawnPolygon,
    draftPolygonPoints,
    isDrawingPolygon,
    scopedConflict,
    selectConflict,
  ]);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Historical Borders Status Pill */}
      {showHistoricalBorders && borderSnapshots.length > 0 && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-950/80 backdrop-blur-md border border-slate-700/70 shadow-lg text-xs">
          <Compass className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-slate-400">Historical Borders:</span>
          <span className="font-mono-num font-semibold text-amber-300">
            {formatYear(targetBorderYear)}
          </span>
          {hoveredBorder && (
            <>
              <span className="text-slate-600">•</span>
              <span className="text-slate-100 font-medium max-w-[220px] truncate">
                {hoveredBorder}
              </span>
            </>
          )}
        </div>
      )}

      {/* Active Polygon Draw Mode Banner */}
      {isDrawingPolygon && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-xl bg-sky-950/90 backdrop-blur-md border border-sky-500/60 shadow-2xl text-xs">
          <Pentagon className="w-4 h-4 text-sky-400" />
          <span className="text-sky-100">
            Click map to place region vertices ({draftPolygonPoints.length} placed, min 3)
          </span>
          <button
            onClick={finishDraftPolygon}
            disabled={draftPolygonPoints.length < 3}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" /> Apply Region
          </button>
          <button
            onClick={() => setDrawingPolygon(false)}
            className="p-1 rounded-md hover:bg-sky-900 text-sky-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Scoped War/Campaign Filter Banner */}
      {scopedConflict && !isDrawingPolygon && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-slate-950/90 backdrop-blur-md border border-amber-500/60 text-xs shadow-xl">
          <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-slate-300">Filtered to:</span>
          <span className="font-semibold text-amber-300 max-w-[240px] truncate">
            {scopedConflict.name}
          </span>
          <span className="font-mono-num text-[11px] text-slate-400">
            ({conflicts.length.toLocaleString()} nodes)
          </span>
          <button
            onClick={clearScopedConflict}
            className="ml-1 flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
            title="Clear filter and show all conflicts"
          >
            <X className="w-3 h-3" /> Show all
          </button>
        </div>
      )}

      {/* Active Drawn Polygon Indicator */}
      {drawnPolygon && !isDrawingPolygon && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-sky-950/85 border border-sky-500/50 text-xs text-sky-200 shadow-lg">
          <Pentagon className="w-3.5 h-3.5 text-sky-400" />
          <span>Custom Spatial Polygon Active</span>
          <button
            onClick={clearDrawnPolygon}
            className="ml-1 text-sky-400 hover:text-white cursor-pointer"
            title="Clear Spatial Filter"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top-Right Map Layer Controls */}
      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 bg-slate-950/85 backdrop-blur-md border border-slate-700/70 rounded-xl p-1 shadow-xl">
          <button
            onClick={() => setLayerField('globeProjection', !globeProjection)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              globeProjection
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
            title="Toggle 3D Globe / Mercator Projection"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{globeProjection ? 'Globe' : 'Flat'}</span>
          </button>

          <button
            onClick={() => setLayerField('showHeatmap', !showHeatmap)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              showHeatmap
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
            title="Toggle Conflict Density Heatmap"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Heatmap</span>
          </button>

          <button
            onClick={() => setLayerMenuOpen((o) => !o)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              layerMenuOpen
                ? 'bg-slate-700 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Layers</span>
          </button>
        </div>

        {layerMenuOpen && (
          <div className="w-64 rounded-xl bg-slate-950/95 backdrop-blur-md border border-slate-700/80 shadow-2xl p-3.5 text-xs space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                Basemap Style
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['dark', 'terrain', 'archival'] as BasemapTheme[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => setLayerField('basemapTheme', t)}
                    className={`px-2 py-1.5 rounded-lg capitalize font-medium border transition cursor-pointer ${
                      basemapTheme === t
                        ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-2.5 space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Data Layers
              </div>
              {[
                { key: 'showPoints' as const, label: 'Conflict Markers', icon: MapIcon },
                { key: 'showHistoricalBorders' as const, label: 'Historical Political Borders', icon: Compass },
                { key: 'showTheaters' as const, label: 'War Theater Polygons', icon: Shield },
                { key: 'showBattlePaths' as const, label: 'Campaign Battle Arcs', icon: Layers },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between cursor-pointer text-slate-300">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={useWorkbenchStore.getState()[key]}
                    onChange={(e) => setLayerField(key, e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                </label>
              ))}
            </div>

            {showHistoricalBorders && (
              <div className="border-t border-slate-800 pt-2.5">
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Border Opacity</span>
                  <span className="font-mono-num">{Math.round(borderOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.05}
                  value={borderOpacity}
                  onChange={(e) => setLayerField('borderOpacity', Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="pointer-events-none fixed z-50 max-w-xs rounded-xl bg-slate-950/95 border border-slate-700/80 shadow-2xl px-3.5 py-2.5 text-xs backdrop-blur-md"
          style={{
            left: Math.min(hovered.x + 16, window.innerWidth - 300),
            top: Math.max(16, hovered.y - 12),
          }}
        >
          <div className="flex items-center gap-2 mb-1">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: getTypeColor(hovered.item.conflict_types).hex }}
            />
            <span className="font-semibold text-slate-100 leading-snug">{hovered.item.name}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-400 font-mono-num text-[11px] mb-1.5">
            <span>
              {formatYearRange(
                hovered.item.start_year,
                hovered.item.end_year,
                hovered.item.start_precision,
                hovered.item.end_precision
              )}
            </span>
            <span>•</span>
            <span className="capitalize text-slate-300">{hovered.item.granularity}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
            <div>
              <span className="text-slate-500">Fatalities: </span>
              <span className="font-mono-num text-amber-300">
                {formatNumber(hovered.item.casualties_best)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Certainty: </span>
              <span className="font-mono-num">{Math.round(hovered.item.certainty_score * 100)}%</span>
            </div>
          </div>
          {hovered.item.belligerents_preview.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-slate-800 text-[11px] text-slate-400 truncate">
              {hovered.item.belligerents_preview.join(' • ')}
            </div>
          )}
          <div className="mt-1 text-[10px] text-amber-400/80">Click to open research dossier →</div>
        </div>
      )}
    </div>
  );
};

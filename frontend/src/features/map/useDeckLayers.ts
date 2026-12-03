import { useEffect, useMemo, useState } from 'react';
import type { MapboxOverlay } from '@deck.gl/mapbox';
import { ArcLayer, GeoJsonLayer, PathLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { HeatmapLayer } from '@deck.gl/aggregation-layers';
import type { ConflictDossier, ConflictMapItem } from '../../types/conflict';
import { hexToRgba, primaryTypeColor, type RGBA } from '../../theme/palette';
import type { ThemeTokens } from '../../theme/useThemeTokens';
import { wb, type ScopedConflict } from '../../store/useWorkbenchStore';

export interface HoverState {
  item: ConflictMapItem;
  x: number;
  y: number;
}

export function markerRadius(d: ConflictMapItem): number {
  const cas = d.casualties_best || 0;
  const base = d.granularity === 'war' ? 5.8 : d.granularity === 'campaign' ? 4.8 : 3.6;
  if (cas <= 0) return base;
  return Math.min(20, base + Math.log10(cas + 10) * 1.85);
}

interface DeckLayersParams {
  overlayRef: React.RefObject<MapboxOverlay | null>;
  conflicts: ConflictMapItem[];
  selectedDossier?: ConflictDossier | null;
  selectedConflictId: string | null;
  hoveredConflictId: string | null;
  activeBattleIndex: number | null;
  showPoints: boolean;
  showHeatmap: boolean;
  showTheaters: boolean;
  showBattlePaths: boolean;
  drawnPolygon: GeoJSON.Polygon | null;
  draftPolygonPoints: [number, number][];
  cursorLngLat: [number, number] | null;
  isDrawingPolygon: boolean;
  scopedConflict: ScopedConflict | null;
  tokens: ThemeTokens;
  onHoverCard: (h: HoverState | null) => void;
}

export function useDeckLayers({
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
  onHoverCard,
}: DeckLayersParams) {
  // Animated pulse phase [0..1] ONLY when a conflict is selected & motion allowed
  const [pulsePhase, setPulsePhase] = useState(0);

  const selectedItem = useMemo(() => {
    if (!selectedConflictId) return null;
    const fromMap = conflicts.find(
      (c) => c.id === selectedConflictId || c.slug === selectedConflictId
    );
    if (fromMap && fromMap.lon != null && fromMap.lat != null) {
      return { lon: fromMap.lon, lat: fromMap.lat };
    }
    if (selectedDossier?.lon != null && selectedDossier?.lat != null) {
      return { lon: selectedDossier.lon, lat: selectedDossier.lat };
    }
    return null;
  }, [selectedConflictId, conflicts, selectedDossier]);

  useEffect(() => {
    if (!selectedItem) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      setPulsePhase(((now - start) % 1800) / 1800);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [selectedItem]);

  // Related IDs (selected + parent + children) stay bright when a dossier is open
  const relatedIds = useMemo(() => {
    const s = new Set<string>();
    if (selectedConflictId) s.add(selectedConflictId);
    if (selectedDossier) {
      s.add(selectedDossier.id);
      s.add(selectedDossier.slug);
      if (selectedDossier.parent) s.add(selectedDossier.parent.id);
      for (const ch of selectedDossier.children) s.add(ch.id);
    }
    return s;
  }, [selectedConflictId, selectedDossier]);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const layers: unknown[] = [];
    const spatialRgb = hexToRgba(tokens.spatial, 255);
    const accentRgb = hexToRgba(tokens.accent, 255);
    const brassRgb = hexToRgba(tokens.brass, 255);
    const canvasStroke = hexToRgba(tokens.canvas, 225);
    const inkStroke = hexToRgba(tokens.ink, 255);

    // 1. Spatial Filter Polygon (committed or draft + rubber-band cursor preview)
    const previewRing =
      isDrawingPolygon && cursorLngLat && draftPolygonPoints.length >= 1
        ? [...draftPolygonPoints, cursorLngLat]
        : draftPolygonPoints;

    const polyFeature = drawnPolygon
      ? { type: 'Feature', geometry: drawnPolygon, properties: {} }
      : previewRing.length >= 2
      ? {
          type: 'Feature',
          geometry:
            previewRing.length >= 3
              ? { type: 'Polygon', coordinates: [[...previewRing, previewRing[0]]] }
              : { type: 'LineString', coordinates: previewRing },
          properties: {},
        }
      : null;

    if (polyFeature) {
      layers.push(
        new GeoJsonLayer({
          id: 'spatial-filter-polygon',
          data: polyFeature as never,
          filled: true,
          stroked: true,
          getFillColor: [spatialRgb[0], spatialRgb[1], spatialRgb[2], 36],
          getLineColor: [spatialRgb[0], spatialRgb[1], spatialRgb[2], 220],
          getLineWidth: 2,
          lineWidthMinPixels: 2,
        })
      );
    }

    if (isDrawingPolygon && draftPolygonPoints.length > 0) {
      layers.push(
        new ScatterplotLayer<[number, number]>({
          id: 'spatial-filter-vertices',
          data: draftPolygonPoints,
          getPosition: (d) => d,
          radiusUnits: 'pixels',
          getRadius: 4.5,
          filled: true,
          stroked: true,
          getFillColor: hexToRgba(tokens.surface2, 255),
          getLineColor: spatialRgb,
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
          } as never,
          filled: true,
          stroked: true,
          getFillColor: [accentRgb[0], accentRgb[1], accentRgb[2], 42],
          getLineColor: [accentRgb[0], accentRgb[1], accentRgb[2], 215],
          getLineWidth: 2,
          lineWidthMinPixels: 1.75,
        })
      );
    }

    // 3. Theme-Aware Conflict Density Heatmap
    if (showHeatmap && conflicts.length > 0) {
      const colorRange: RGBA[] =
        tokens.theme === 'light'
          ? [
              [220, 200, 165, 30],
              [205, 155, 95, 110],
              [190, 110, 68, 165],
              [168, 65, 52, 210],
              [139, 46, 46, 240],
              [92, 22, 22, 255],
            ]
          : [
              [40, 52, 72, 30],
              [110, 92, 58, 110],
              [180, 130, 72, 165],
              [212, 101, 93, 210],
              [228, 78, 72, 240],
              [255, 214, 165, 255],
            ];
      layers.push(
        new HeatmapLayer<ConflictMapItem>({
          id: 'conflicts-heatmap',
          data: conflicts,
          getPosition: (d) => [d.lon ?? 0, d.lat ?? 0],
          getWeight: (d) => Math.max(1, Math.log10((d.casualties_best || 500) + 10)),
          radiusPixels: 42,
          intensity: 1.35,
          threshold: 0.05,
          colorRange,
        })
      );
    }

    // 4. Animated Pulse Ring around Selected Conflict
    if (selectedItem && showPoints) {
      const alpha = Math.round((1 - pulsePhase) * 190);
      layers.push(
        new ScatterplotLayer<{ lon: number; lat: number }>({
          id: 'selected-pulse-ring',
          data: [selectedItem],
          pickable: false,
          filled: false,
          stroked: true,
          radiusUnits: 'pixels',
          getPosition: (d) => [d.lon, d.lat],
          getRadius: 12 + pulsePhase * 18,
          getLineColor: [accentRgb[0], accentRgb[1], accentRgb[2], alpha],
          lineWidthMinPixels: 2,
          updateTriggers: {
            getRadius: [pulsePhase],
            getLineColor: [pulsePhase, tokens.accent],
          },
        })
      );
    }

    // 5. Main Conflict Scatterplot Layer
    if (showPoints && conflicts.length > 0) {
      layers.push(
        new ScatterplotLayer<ConflictMapItem>({
          id: 'conflicts-scatter',
          data: conflicts,
          pickable: !isDrawingPolygon,
          autoHighlight: true,
          highlightColor: [brassRgb[0], brassRgb[1], brassRgb[2], 95],
          opacity: 0.94,
          stroked: true,
          filled: true,
          radiusUnits: 'pixels',
          radiusMinPixels: 3.2,
          radiusMaxPixels: 24,
          lineWidthMinPixels: 1,
          getPosition: (d) => [d.lon ?? 0, d.lat ?? 0],
          getRadius: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            if (isSel) return 12.5;
            if (d.id === hoveredConflictId) return Math.max(9.5, markerRadius(d) + 2.5);
            return markerRadius(d);
          },
          getFillColor: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            if (isSel) return accentRgb;
            if (d.id === hoveredConflictId) return brassRgb;
            const hex = primaryTypeColor(d.conflict_types, tokens.theme);
            const dim =
              Boolean(selectedConflictId) &&
              !scopedConflict &&
              !relatedIds.has(d.id) &&
              (!d.parent_conflict_id || !relatedIds.has(d.parent_conflict_id));
            return hexToRgba(hex, dim ? 68 : 225);
          },
          getLineColor: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            if (isSel || d.id === hoveredConflictId) return inkStroke;
            return canvasStroke;
          },
          getLineWidth: (d) => {
            const isSel = d.id === selectedConflictId || d.slug === selectedConflictId;
            return isSel || d.id === hoveredConflictId ? 2 : 1;
          },
          updateTriggers: {
            getFillColor: [
              selectedConflictId,
              hoveredConflictId,
              scopedConflict?.id,
              tokens.theme,
              relatedIds,
            ],
            getRadius: [selectedConflictId, hoveredConflictId],
            getLineColor: [selectedConflictId, hoveredConflictId, tokens.theme],
            getLineWidth: [selectedConflictId, hoveredConflictId],
          },
          onHover: (info) => {
            if (info.object) {
              const obj = info.object as ConflictMapItem;
              wb().setHoveredConflict(obj.id);
              onHoverCard({ item: obj, x: info.x, y: info.y });
            } else {
              wb().setHoveredConflict(null);
              onHoverCard(null);
            }
          },
          onClick: (info) => {
            if (info.object && !isDrawingPolygon) {
              const obj = info.object as ConflictMapItem;
              wb().selectConflict(obj.id);
            }
          },
        })
      );
    }

    // 6. Child Battle Markers, Trajectory Path & Focused Stepper Arcs
    const geoChildren = (selectedDossier?.children || []).filter(
      (c) => c.lon != null && c.lat != null
    );
    if (geoChildren.length > 0) {
      if (showBattlePaths && geoChildren.length >= 2) {
        // Subtle chronological campaign thread connecting engagements
        if (activeBattleIndex !== null) {
          layers.push(
            new PathLayer({
              id: 'battle-full-thread',
              data: [{ path: geoChildren.map((c) => [c.lon!, c.lat!]) }],
              getPath: (d: { path: [number, number][] }) => d.path,
              getColor: [brassRgb[0], brassRgb[1], brassRgb[2], 70],
              widthUnits: 'pixels',
              getWidth: 1.4,
            })
          );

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
                getSourcePosition: (d) => d.source,
                getTargetPosition: (d) => d.target,
                getSourceColor: (d) =>
                  d.kind === 'incoming'
                    ? [brassRgb[0], brassRgb[1], brassRgb[2], 240]
                    : [brassRgb[0], brassRgb[1], brassRgb[2], 120],
                getTargetColor: (d) =>
                  d.kind === 'incoming'
                    ? [accentRgb[0], accentRgb[1], accentRgb[2], 250]
                    : [accentRgb[0], accentRgb[1], accentRgb[2], 110],
                getWidth: (d) => (d.kind === 'incoming' ? 3 : 1.75),
              })
            );
          }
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
          getPosition: (d) => [d.lon!, d.lat!],
          getRadius: (_d, { index }) => (activeBattleIndex === index ? 11 : 6.2),
          getFillColor: (_d, { index }) =>
            activeBattleIndex === index ? hexToRgba(tokens.surface2, 255) : brassRgb,
          getLineColor: accentRgb,
          lineWidthMinPixels: 2,
          updateTriggers: {
            getRadius: [activeBattleIndex],
            getFillColor: [activeBattleIndex, tokens.theme],
            getLineColor: [tokens.accent],
          },
          onHover: (info) => {
            if (info.object) {
              const ch = info.object;
              onHoverCard({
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
              onHoverCard(null);
            }
          },
          onClick: (info) => {
            if (info.object) wb().selectConflict(info.object.id);
          },
        })
      );

      // Sequence numbers when battle count is manageable or stepping is active
      if (activeBattleIndex !== null && geoChildren.length <= 80) {
        layers.push(
          new TextLayer({
            id: 'selected-war-battle-numbers',
            data: geoChildren,
            pickable: false,
            getPosition: (d) => [d.lon!, d.lat!],
            getText: (_d, { index }) => String(index + 1),
            getSize: (_d, { index }) => (activeBattleIndex === index ? 11 : 9),
            getColor: (_d, { index }) =>
              activeBattleIndex === index ? accentRgb : hexToRgba(tokens.surface2, 245),
            fontFamily: 'JetBrains Mono, monospace',
            fontWeight: 700,
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'center',
            updateTriggers: {
              getSize: [activeBattleIndex],
              getColor: [activeBattleIndex, tokens.theme],
            },
          })
        );
      }
    }

    overlay.setProps({ layers: layers as never });
  }, [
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
    pulsePhase,
    selectedItem,
    relatedIds,
    onHoverCard,
  ]);
}

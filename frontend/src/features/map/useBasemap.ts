import { useEffect, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import type { BasemapTheme, UiTheme } from '../../store/useWorkbenchStore';

const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY || '';
const CARTO_QS = CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : '';

export function buildBasemapStyle(
  basemap: BasemapTheme,
  uiTheme: UiTheme
): maplibregl.StyleSpecification {
  const isLight = uiTheme === 'light';

  let url: string;
  let attribution: string;
  let bg: string;
  let paint: maplibregl.RasterLayerSpecification['paint'];

  if (basemap === 'terrain') {
    url =
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}';
    attribution = 'Tiles &copy; Esri &mdash; US National Park Service Physical Relief';
    bg = isLight ? '#cad9de' : '#101d28';
    paint = {
      'raster-opacity': isLight ? 0.88 : 0.72,
      'raster-saturation': isLight ? -0.25 : -0.4,
      'raster-brightness-max': isLight ? 0.98 : 0.68,
      'raster-contrast': 0.08,
    };
  } else if (basemap === 'plain') {
    url = isLight
      ? `https://basemaps.cartocdn.com/rastertiles/light_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`
      : `https://basemaps.cartocdn.com/rastertiles/dark_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`;
    attribution = '&copy; OpenStreetMap contributors &copy; CARTO';
    bg = isLight ? '#e9e4da' : '#0b0f15';
    paint = {
      'raster-opacity': 0.92,
      'raster-saturation': -0.75,
      'raster-contrast': 0.04,
    };
  } else {
    // 'atlas' — warm parchment sepia in light, deep night-ink in dark
    url = isLight
      ? `https://basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`
      : `https://basemaps.cartocdn.com/rastertiles/dark_nolabels/{z}/{x}/{y}@2x.png${CARTO_QS}`;
    attribution = '&copy; OpenStreetMap contributors &copy; CARTO';
    bg = isLight ? '#dfd5c0' : '#0b0f15';
    paint = isLight
      ? {
          'raster-opacity': 0.88,
          'raster-saturation': -0.45,
          'raster-hue-rotate': -10,
          'raster-brightness-max': 0.96,
          'raster-contrast': 0.05,
        }
      : {
          'raster-opacity': 0.94,
          'raster-saturation': -0.2,
          'raster-contrast': 0.06,
        };
  }

  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'raster',
        tiles: [url],
        tileSize: 256,
        attribution,
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': bg } },
      { id: 'basemap-tiles', type: 'raster', source: 'basemap', paint },
    ],
  };
}

/**
 * Keeps the MapLibre basemap synchronized with `basemapTheme` + `uiTheme` and
 * increments `styleVersion` once the new style finishes loading so custom MVT
 * sources/layers re-mount cleanly.
 */
export function useBasemap(
  mapRef: React.RefObject<maplibregl.Map | null>,
  mapReady: boolean,
  basemapTheme: BasemapTheme,
  uiTheme: UiTheme
): number {
  const [styleVersion, setStyleVersion] = useState(0);
  const firstRun = useState(() => ({ done: false }))[0];

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!firstRun.done) {
      firstRun.done = true;
      setStyleVersion((v) => v + 1);
      return;
    }

    let cancelled = false;
    const onStyleLoad = () => {
      if (!cancelled) setStyleVersion((v) => v + 1);
    };
    map.once('style.load', onStyleLoad);
    map.setStyle(buildBasemapStyle(basemapTheme, uiTheme));

    return () => {
      cancelled = true;
      map.off('style.load', onStyleLoad);
    };
  }, [mapRef, mapReady, basemapTheme, uiTheme, firstRun]);

  return styleVersion;
}

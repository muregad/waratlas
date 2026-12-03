import { create } from 'zustand';

export type BasemapTheme = 'dark' | 'terrain' | 'archival';
export type UiTheme = 'dark' | 'light';
export type TimelineScale = 'era_weighted' | 'linear';
export type CasualtyEstimateTier = 'low' | 'best' | 'high';

export interface ScopedConflict {
  id: string;
  slug: string;
  name: string;
}

export interface FilterState {
  startYear: number;
  endYear: number;
  temporalMode: 'active' | 'started';
  granularities: string[];
  conflictTypes: string[];
  drivers: string[];
  regions: string[];
  eras: string[];
  outcomeTypes: string[];
  scopes: string[];
  sources: string[];
  polityIds: string[];
  minCertainty: number;
  minCasualties: number;
  casualtyEstimate: CasualtyEstimateTier;
  minDurationYears: number | null;
  q: string;
  drawnPolygon: GeoJSON.Polygon | null;
  scopedConflict: ScopedConflict | null;
}

export interface LayerState {
  showPoints: boolean;
  showHeatmap: boolean;
  showTheaters: boolean;
  showHistoricalBorders: boolean;
  showBattlePaths: boolean;
  basemapTheme: BasemapTheme;
  globeProjection: boolean;
  borderOpacity: number;
}

export interface WorkbenchState extends FilterState, LayerState {
  // Timeline & playback
  timelineDomainStart: number;
  timelineDomainEnd: number;
  timelineScale: TimelineScale;
  isPlaying: boolean;
  playbackSpeedYearsPerSec: number;
  borderYearOverride: number | null;

  // Spatial drawing & selection
  isDrawingPolygon: boolean;
  draftPolygonPoints: [number, number][];
  selectedConflictId: string | null;
  dossierExpanded: boolean;
  activeBattleIndex: number | null;
  flyToTarget: { lon: number; lat: number; zoom?: number; ts: number } | null;

  // Panels & modals
  uiTheme: UiTheme;
  sidebarOpen: boolean;
  analyticsOpen: boolean;
  exportOpen: boolean;
  compareIds: string[];
  compareOpen: boolean;
  viewportBbox: string | null;
  syncAnalyticsToViewport: boolean;

  // Actions
  setTimeRange: (start: number, end: number) => void;
  setTimelineDomain: (start: number, end: number) => void;
  setTimelineScale: (scale: TimelineScale) => void;
  setPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleArrayFilter: (
    key: 'granularities' | 'conflictTypes' | 'drivers' | 'regions' | 'eras' | 'outcomeTypes' | 'scopes' | 'sources' | 'polityIds',
    value: string
  ) => void;
  setFilterField: <K extends keyof FilterState>(key: K, value: FilterState[K]) => void;
  setScopedConflict: (scope: ScopedConflict | null, timeWindow?: [number, number]) => void;
  clearScopedConflict: () => void;
  setLayerField: <K extends keyof LayerState>(key: K, value: LayerState[K]) => void;
  resetFilters: () => void;

  setDrawingPolygon: (drawing: boolean) => void;
  addDraftPoint: (pt: [number, number]) => void;
  finishDraftPolygon: () => void;
  clearDrawnPolygon: () => void;

  selectConflict: (id: string | null, expand?: boolean) => void;
  setDossierExpanded: (expanded: boolean) => void;
  setActiveBattleIndex: (idx: number | null) => void;
  flyTo: (lon: number, lat: number, zoom?: number) => void;

  setUiTheme: (theme: UiTheme) => void;
  toggleUiTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  setAnalyticsOpen: (open: boolean) => void;
  setExportOpen: (open: boolean) => void;
  toggleCompareId: (id: string) => void;
  setCompareOpen: (open: boolean) => void;
  setViewportBbox: (bbox: string | null) => void;
  setSyncAnalyticsToViewport: (sync: boolean) => void;
  syncToUrl: () => void;
}

const DEFAULT_FILTERS: FilterState = {
  startYear: -3000,
  endYear: 2026,
  temporalMode: 'active',
  granularities: [],
  conflictTypes: [],
  drivers: [],
  regions: [],
  eras: [],
  outcomeTypes: [],
  scopes: [],
  sources: [],
  polityIds: [],
  minCertainty: 0,
  minCasualties: 0,
  casualtyEstimate: 'best',
  minDurationYears: null,
  q: '',
  drawnPolygon: null,
  scopedConflict: null,
};

function readInitialFromUrl(): Partial<FilterState> & { selectedConflictId?: string | null } {
  if (typeof window === 'undefined') return {};
  const sp = new URLSearchParams(window.location.search);
  const parseArr = (k: string) => (sp.get(k) ? sp.get(k)!.split(',').filter(Boolean) : []);
  return {
    startYear: sp.get('start') ? Number(sp.get('start')) : DEFAULT_FILTERS.startYear,
    endYear: sp.get('end') ? Number(sp.get('end')) : DEFAULT_FILTERS.endYear,
    granularities: parseArr('granularity'),
    conflictTypes: parseArr('type'),
    drivers: parseArr('driver'),
    regions: parseArr('region'),
    eras: parseArr('era'),
    sources: parseArr('source'),
    polityIds: parseArr('polity'),
    minCertainty: sp.get('cert') ? Number(sp.get('cert')) : 0,
    minCasualties: sp.get('cas') ? Number(sp.get('cas')) : 0,
    q: sp.get('q') || '',
    scopedConflict: sp.get('scope')
      ? { id: sp.get('scope')!, slug: sp.get('scope')!, name: sp.get('scope')! }
      : null,
    selectedConflictId: sp.get('conflict') || null,
  };
}

const initUrl = readInitialFromUrl();

function readInitialUiTheme(): UiTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem('waratlas_ui_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

const initUiTheme = readInitialUiTheme();

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  ...DEFAULT_FILTERS,
  ...initUrl,

  showPoints: true,
  showHeatmap: false,
  showTheaters: true,
  showHistoricalBorders: true,
  showBattlePaths: true,
  basemapTheme: initUiTheme === 'light' ? 'archival' : 'dark',
  globeProjection: false,
  borderOpacity: 0.36,

  timelineDomainStart: -3000,
  timelineDomainEnd: 2026,
  timelineScale: 'era_weighted',
  isPlaying: false,
  playbackSpeedYearsPerSec: 15,
  borderYearOverride: null,

  isDrawingPolygon: false,
  draftPolygonPoints: [],
  selectedConflictId: initUrl.selectedConflictId ?? null,
  dossierExpanded: false,
  activeBattleIndex: null,
  flyToTarget: null,

  uiTheme: initUiTheme,
  sidebarOpen: true,
  analyticsOpen: false,
  exportOpen: false,
  compareIds: [],
  compareOpen: false,
  viewportBbox: null,
  syncAnalyticsToViewport: false,

  setTimeRange: (start, end) => {
    const s = Math.min(start, end);
    const e = Math.max(start, end);
    set({ startYear: Math.round(s), endYear: Math.round(e) });
    get().syncToUrl();
  },
  setTimelineDomain: (start, end) => set({ timelineDomainStart: start, timelineDomainEnd: end }),
  setTimelineScale: (timelineScale) => set({ timelineScale }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setPlaybackSpeed: (playbackSpeedYearsPerSec) => set({ playbackSpeedYearsPerSec }),

  toggleArrayFilter: (key, value) => {
    const cur = get()[key];
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    set({ [key]: next } as Partial<WorkbenchState>);
    get().syncToUrl();
  },

  setFilterField: (key, value) => {
    set({ [key]: value } as Partial<WorkbenchState>);
    get().syncToUrl();
  },

  setScopedConflict: (scopedConflict, timeWindow) => {
    if (scopedConflict) {
      const patch: Partial<WorkbenchState> = {
        scopedConflict,
        q: '',
      };
      if (timeWindow) {
        patch.startYear = Math.min(timeWindow[0], timeWindow[1]);
        patch.endYear = Math.max(timeWindow[0], timeWindow[1]);
      }
      set(patch);
    } else {
      set({ scopedConflict: null });
    }
    get().syncToUrl();
  },

  clearScopedConflict: () => {
    set({
      scopedConflict: null,
      startYear: DEFAULT_FILTERS.startYear,
      endYear: DEFAULT_FILTERS.endYear,
    });
    get().syncToUrl();
  },

  setLayerField: (key, value) => set({ [key]: value } as Partial<WorkbenchState>),

  resetFilters: () => {
    set({
      ...DEFAULT_FILTERS,
      timelineDomainStart: -3000,
      timelineDomainEnd: 2026,
      isDrawingPolygon: false,
      draftPolygonPoints: [],
    });
    get().syncToUrl();
  },

  setDrawingPolygon: (isDrawingPolygon) =>
    set({ isDrawingPolygon, draftPolygonPoints: isDrawingPolygon ? [] : get().draftPolygonPoints }),

  addDraftPoint: (pt) => set({ draftPolygonPoints: [...get().draftPolygonPoints, pt] }),

  finishDraftPolygon: () => {
    const pts = get().draftPolygonPoints;
    if (pts.length >= 3) {
      const ring = [...pts, pts[0]];
      set({
        drawnPolygon: { type: 'Polygon', coordinates: [ring] },
        isDrawingPolygon: false,
        draftPolygonPoints: [],
      });
    } else {
      set({ isDrawingPolygon: false, draftPolygonPoints: [] });
    }
  },

  clearDrawnPolygon: () => set({ drawnPolygon: null, isDrawingPolygon: false, draftPolygonPoints: [] }),

  selectConflict: (selectedConflictId, expand = false) => {
    set({ selectedConflictId, dossierExpanded: expand, activeBattleIndex: null });
    get().syncToUrl();
  },
  setDossierExpanded: (dossierExpanded) => set({ dossierExpanded }),
  setActiveBattleIndex: (activeBattleIndex) => set({ activeBattleIndex }),
  flyTo: (lon, lat, zoom = 6) => set({ flyToTarget: { lon, lat, zoom, ts: Date.now() } }),

  setUiTheme: (uiTheme) => {
    try {
      window.localStorage.setItem('waratlas_ui_theme', uiTheme);
    } catch {
      // ignore
    }
    const curBasemap = get().basemapTheme;
    const nextBasemap: BasemapTheme =
      curBasemap === 'terrain' ? 'terrain' : uiTheme === 'light' ? 'archival' : 'dark';
    set({ uiTheme, basemapTheme: nextBasemap });
  },
  toggleUiTheme: () => {
    const next: UiTheme = get().uiTheme === 'dark' ? 'light' : 'dark';
    get().setUiTheme(next);
  },
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setAnalyticsOpen: (analyticsOpen) => set({ analyticsOpen }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  toggleCompareId: (id) => {
    const cur = get().compareIds;
    if (cur.includes(id)) {
      set({ compareIds: cur.filter((x) => x !== id) });
    } else if (cur.length < 4) {
      set({ compareIds: [...cur, id] });
    }
  },
  setCompareOpen: (compareOpen) => set({ compareOpen }),
  setViewportBbox: (viewportBbox) => set({ viewportBbox }),
  setSyncAnalyticsToViewport: (syncAnalyticsToViewport) => set({ syncAnalyticsToViewport }),

  syncToUrl: () => {
    if (typeof window === 'undefined') return;
    const s = get();
    const sp = new URLSearchParams();
    if (s.startYear !== -3000) sp.set('start', String(s.startYear));
    if (s.endYear !== 2026) sp.set('end', String(s.endYear));
    if (s.granularities.length) sp.set('granularity', s.granularities.join(','));
    if (s.conflictTypes.length) sp.set('type', s.conflictTypes.join(','));
    if (s.drivers.length) sp.set('driver', s.drivers.join(','));
    if (s.regions.length) sp.set('region', s.regions.join(','));
    if (s.eras.length) sp.set('era', s.eras.join(','));
    if (s.sources.length) sp.set('source', s.sources.join(','));
    if (s.polityIds.length) sp.set('polity', s.polityIds.join(','));
    if (s.minCertainty > 0) sp.set('cert', String(s.minCertainty));
    if (s.minCasualties > 0) sp.set('cas', String(s.minCasualties));
    if (s.q) sp.set('q', s.q);
    if (s.scopedConflict) sp.set('scope', s.scopedConflict.slug);
    if (s.selectedConflictId) sp.set('conflict', s.selectedConflictId);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  },
}));

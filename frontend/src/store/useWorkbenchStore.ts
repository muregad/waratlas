import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

export type BasemapTheme = 'atlas' | 'terrain' | 'plain';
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

export type ArrayFilterKey =
  | 'granularities'
  | 'conflictTypes'
  | 'drivers'
  | 'regions'
  | 'eras'
  | 'outcomeTypes'
  | 'scopes'
  | 'sources'
  | 'polityIds';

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

export type RightView = { kind: 'dossier'; id: string } | { kind: 'index' } | { kind: 'analytics' };

export interface WorkbenchState extends FilterState, LayerState {
  // Timeline & playback
  timelineDomainStart: number;
  timelineDomainEnd: number;
  timelineScale: TimelineScale;
  isPlaying: boolean;
  playbackLoop: boolean;
  playbackSpeedYearsPerSec: number;

  // Spatial drawing & selection
  isDrawingPolygon: boolean;
  draftPolygonPoints: [number, number][];
  selectedConflictId: string | null;
  hoveredConflictId: string | null;
  dossierExpanded: boolean;
  activeBattleIndex: number | null;
  flyToTarget: { lon: number; lat: number; zoom?: number; ts: number } | null;
  fitResultsTs: number;

  // Panels & dialogs
  uiTheme: UiTheme;
  filtersOpen: boolean;
  rightStack: RightView[];
  exportOpen: boolean;
  compareIds: string[];
  compareOpen: boolean;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  viewportBbox: string | null;
  syncAnalyticsToViewport: boolean;

  // Timeline actions
  setTimeRange: (start: number, end: number) => void;
  setTimelineDomain: (start: number, end: number) => void;
  setTimelineScale: (scale: TimelineScale) => void;
  setPlaying: (playing: boolean) => void;
  setPlaybackLoop: (loop: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;

  // Filter actions
  toggleArrayFilter: (key: ArrayFilterKey, value: string) => void;
  setFilterField: <K extends keyof FilterState>(key: K, value: FilterState[K]) => void;
  setScopedConflict: (scope: ScopedConflict | null, timeWindow?: [number, number]) => void;
  clearScopedConflict: () => void;
  setLayerField: <K extends keyof LayerState>(key: K, value: LayerState[K]) => void;
  resetFilters: () => void;

  // Drawing
  setDrawingPolygon: (drawing: boolean) => void;
  addDraftPoint: (pt: [number, number]) => void;
  undoDraftPoint: () => void;
  finishDraftPolygon: () => void;
  clearDrawnPolygon: () => void;

  // Selection & camera
  selectConflict: (id: string | null) => void;
  setHoveredConflict: (id: string | null) => void;
  setDossierExpanded: (expanded: boolean) => void;
  setActiveBattleIndex: (idx: number | null) => void;
  flyTo: (lon: number, lat: number, zoom?: number) => void;
  fitResults: () => void;

  // Panels
  setUiTheme: (theme: UiTheme) => void;
  toggleUiTheme: () => void;
  setFiltersOpen: (open: boolean) => void;
  openRight: (view: RightView) => void;
  toggleRight: (kind: 'index' | 'analytics') => void;
  popRight: () => void;
  closeRight: () => void;
  setExportOpen: (open: boolean) => void;
  toggleCompareId: (id: string) => void;
  clearCompare: () => void;
  setCompareOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setViewportBbox: (bbox: string | null) => void;
  setSyncAnalyticsToViewport: (sync: boolean) => void;
  syncToUrl: () => void;
}

export const DOMAIN_START = -3000;
export const DOMAIN_END = 2026;

export const DEFAULT_FILTERS: FilterState = {
  startYear: DOMAIN_START,
  endYear: DOMAIN_END,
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

const FILTER_KEYS = Object.keys(DEFAULT_FILTERS) as (keyof FilterState)[];

export function pickFilters(s: FilterState): FilterState {
  const out = {} as Record<string, unknown>;
  for (const k of FILTER_KEYS) out[k] = s[k];
  return out as unknown as FilterState;
}

export function countActiveFilters(s: FilterState): number {
  return (
    s.granularities.length +
    s.conflictTypes.length +
    s.drivers.length +
    s.regions.length +
    s.eras.length +
    s.outcomeTypes.length +
    s.scopes.length +
    s.sources.length +
    s.polityIds.length +
    (s.minCertainty > 0 ? 1 : 0) +
    (s.minCasualties > 0 ? 1 : 0) +
    (s.minDurationYears ? 1 : 0) +
    (s.q.trim() ? 1 : 0) +
    (s.drawnPolygon ? 1 : 0) +
    (s.scopedConflict ? 1 : 0) +
    (s.temporalMode !== 'active' ? 1 : 0)
  );
}

// ---------------------------------------------------------------------------
// URL <-> state
// ---------------------------------------------------------------------------

function readInitialFromUrl(): Partial<FilterState> & { selectedConflictId?: string | null } {
  if (typeof window === 'undefined') return {};
  const sp = new URLSearchParams(window.location.search);
  const parseArr = (k: string) => (sp.get(k) ? sp.get(k)!.split(',').filter(Boolean) : []);
  const num = (k: string, d: number) => {
    const v = sp.get(k);
    return v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d;
  };
  const est = sp.get('est');
  return {
    startYear: num('start', DEFAULT_FILTERS.startYear),
    endYear: num('end', DEFAULT_FILTERS.endYear),
    temporalMode: sp.get('mode') === 'started' ? 'started' : 'active',
    granularities: parseArr('granularity'),
    conflictTypes: parseArr('type'),
    drivers: parseArr('driver'),
    regions: parseArr('region'),
    eras: parseArr('era'),
    outcomeTypes: parseArr('outcome'),
    scopes: parseArr('gscope'),
    sources: parseArr('source'),
    polityIds: parseArr('polity'),
    minCertainty: num('cert', 0),
    minCasualties: num('cas', 0),
    casualtyEstimate: est === 'low' || est === 'high' ? est : 'best',
    minDurationYears: sp.get('dur') ? num('dur', 0) || null : null,
    q: sp.get('q') || '',
    scopedConflict: sp.get('scope')
      ? { id: sp.get('scope')!, slug: sp.get('scope')!, name: sp.get('scopeName') || sp.get('scope')! }
      : null,
    selectedConflictId: sp.get('conflict') || null,
  };
}

function readInitialUiTheme(): UiTheme {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return 'dark';
}

let urlTimer: ReturnType<typeof setTimeout> | null = null;

function writeUrl(s: WorkbenchState) {
  const sp = new URLSearchParams();
  if (s.startYear !== DOMAIN_START) sp.set('start', String(s.startYear));
  if (s.endYear !== DOMAIN_END) sp.set('end', String(s.endYear));
  if (s.temporalMode !== 'active') sp.set('mode', s.temporalMode);
  if (s.granularities.length) sp.set('granularity', s.granularities.join(','));
  if (s.conflictTypes.length) sp.set('type', s.conflictTypes.join(','));
  if (s.drivers.length) sp.set('driver', s.drivers.join(','));
  if (s.regions.length) sp.set('region', s.regions.join(','));
  if (s.eras.length) sp.set('era', s.eras.join(','));
  if (s.outcomeTypes.length) sp.set('outcome', s.outcomeTypes.join(','));
  if (s.scopes.length) sp.set('gscope', s.scopes.join(','));
  if (s.sources.length) sp.set('source', s.sources.join(','));
  if (s.polityIds.length) sp.set('polity', s.polityIds.join(','));
  if (s.minCertainty > 0) sp.set('cert', String(s.minCertainty));
  if (s.minCasualties > 0) sp.set('cas', String(s.minCasualties));
  if (s.casualtyEstimate !== 'best') sp.set('est', s.casualtyEstimate);
  if (s.minDurationYears) sp.set('dur', String(s.minDurationYears));
  if (s.q) sp.set('q', s.q);
  if (s.scopedConflict) {
    sp.set('scope', s.scopedConflict.slug);
    if (s.scopedConflict.name !== s.scopedConflict.slug) sp.set('scopeName', s.scopedConflict.name);
  }
  if (s.selectedConflictId) sp.set('conflict', s.selectedConflictId);
  const qs = sp.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

// ---------------------------------------------------------------------------

const initUrl = readInitialFromUrl();
const { selectedConflictId: initSelected, ...initFilters } = initUrl;
const initUiTheme = readInitialUiTheme();
const MAX_STACK = 24;

function topDossierId(stack: RightView[]): string | null {
  const top = stack[stack.length - 1];
  return top?.kind === 'dossier' ? top.id : null;
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  /** Apply a right-stack change and keep derived selection in sync. */
  const setStack = (rightStack: RightView[], extra: Partial<WorkbenchState> = {}) => {
    const nextSel = topDossierId(rightStack);
    const prevSel = get().selectedConflictId;
    set({
      rightStack,
      selectedConflictId: nextSel,
      ...(nextSel !== prevSel ? { activeBattleIndex: null } : {}),
      ...(nextSel ? {} : { dossierExpanded: false }),
      ...extra,
    });
    get().syncToUrl();
  };

  return {
    ...DEFAULT_FILTERS,
    ...initFilters,

    showPoints: true,
    showHeatmap: false,
    showTheaters: true,
    showHistoricalBorders: true,
    showBattlePaths: true,
    basemapTheme: 'atlas',
    globeProjection: false,
    borderOpacity: 0.32,

    timelineDomainStart: DOMAIN_START,
    timelineDomainEnd: DOMAIN_END,
    timelineScale: 'era_weighted',
    isPlaying: false,
    playbackLoop: true,
    playbackSpeedYearsPerSec: 15,

    isDrawingPolygon: false,
    draftPolygonPoints: [],
    selectedConflictId: initSelected ?? null,
    hoveredConflictId: null,
    dossierExpanded: false,
    activeBattleIndex: null,
    flyToTarget: null,
    fitResultsTs: 0,

    uiTheme: initUiTheme,
    filtersOpen: true,
    rightStack: initSelected ? [{ kind: 'dossier', id: initSelected }] : [],
    exportOpen: false,
    compareIds: [],
    compareOpen: false,
    paletteOpen: false,
    shortcutsOpen: false,
    viewportBbox: null,
    syncAnalyticsToViewport: false,

    // ---- timeline -------------------------------------------------------
    setTimeRange: (start, end) => {
      const s = Math.round(Math.min(start, end));
      const e = Math.round(Math.max(start, end));
      if (s === get().startYear && e === get().endYear) return;
      set({ startYear: s, endYear: e });
      get().syncToUrl();
    },
    setTimelineDomain: (start, end) =>
      set({ timelineDomainStart: Math.min(start, end), timelineDomainEnd: Math.max(start, end) }),
    setTimelineScale: (timelineScale) => set({ timelineScale }),
    setPlaying: (isPlaying) => set({ isPlaying }),
    setPlaybackLoop: (playbackLoop) => set({ playbackLoop }),
    setPlaybackSpeed: (playbackSpeedYearsPerSec) => set({ playbackSpeedYearsPerSec }),

    // ---- filters ----------------------------------------------------------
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
        const patch: Partial<WorkbenchState> = { scopedConflict, q: '' };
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
      set({ scopedConflict: null, startYear: DEFAULT_FILTERS.startYear, endYear: DEFAULT_FILTERS.endYear });
      get().syncToUrl();
    },
    setLayerField: (key, value) => set({ [key]: value } as Partial<WorkbenchState>),
    resetFilters: () => {
      set({
        ...DEFAULT_FILTERS,
        timelineDomainStart: DOMAIN_START,
        timelineDomainEnd: DOMAIN_END,
        isDrawingPolygon: false,
        draftPolygonPoints: [],
      });
      get().syncToUrl();
    },

    // ---- drawing ----------------------------------------------------------
    setDrawingPolygon: (isDrawingPolygon) => set({ isDrawingPolygon, draftPolygonPoints: [] }),
    addDraftPoint: (pt) => set({ draftPolygonPoints: [...get().draftPolygonPoints, pt] }),
    undoDraftPoint: () => set({ draftPolygonPoints: get().draftPolygonPoints.slice(0, -1) }),
    finishDraftPolygon: () => {
      const pts = get().draftPolygonPoints;
      if (pts.length >= 3) {
        set({
          drawnPolygon: { type: 'Polygon', coordinates: [[...pts, pts[0]]] },
          isDrawingPolygon: false,
          draftPolygonPoints: [],
        });
      } else {
        set({ isDrawingPolygon: false, draftPolygonPoints: [] });
      }
    },
    clearDrawnPolygon: () => set({ drawnPolygon: null, isDrawingPolygon: false, draftPolygonPoints: [] }),

    // ---- selection ----------------------------------------------------------
    selectConflict: (id) => {
      const stack = get().rightStack;
      if (!id) {
        // Drop dossier views from the top, revealing any list/analytics underneath.
        const next = [...stack];
        while (next.length && next[next.length - 1].kind === 'dossier') next.pop();
        setStack(next);
        return;
      }
      if (topDossierId(stack) === id) return;
      setStack([...stack, { kind: 'dossier' as const, id }].slice(-MAX_STACK));
    },
    setHoveredConflict: (hoveredConflictId) => {
      if (get().hoveredConflictId !== hoveredConflictId) set({ hoveredConflictId });
    },
    setDossierExpanded: (dossierExpanded) => set({ dossierExpanded }),
    setActiveBattleIndex: (activeBattleIndex) => set({ activeBattleIndex }),
    flyTo: (lon, lat, zoom = 6) => set({ flyToTarget: { lon, lat, zoom, ts: Date.now() } }),
    fitResults: () => set({ fitResultsTs: Date.now() }),

    // ---- panels -------------------------------------------------------------
    setUiTheme: (uiTheme) => {
      try {
        window.localStorage.setItem('waratlas_ui_theme', uiTheme);
      } catch {
        // ignore storage errors (private mode)
      }
      document.documentElement.setAttribute('data-theme', uiTheme);
      set({ uiTheme });
    },
    toggleUiTheme: () => get().setUiTheme(get().uiTheme === 'dark' ? 'light' : 'dark'),
    setFiltersOpen: (filtersOpen) => set({ filtersOpen }),
    openRight: (view) => {
      if (view.kind === 'dossier') return get().selectConflict(view.id);
      setStack([view]);
    },
    toggleRight: (kind) => {
      const stack = get().rightStack;
      const top = stack[stack.length - 1];
      if (top?.kind === kind) setStack([]);
      else setStack([{ kind }]);
    },
    popRight: () => setStack(get().rightStack.slice(0, -1)),
    closeRight: () => setStack([]),
    setExportOpen: (exportOpen) => set({ exportOpen }),
    toggleCompareId: (id) => {
      const cur = get().compareIds;
      if (cur.includes(id)) set({ compareIds: cur.filter((x) => x !== id) });
      else if (cur.length < 4) set({ compareIds: [...cur, id] });
    },
    clearCompare: () => set({ compareIds: [], compareOpen: false }),
    setCompareOpen: (compareOpen) => set({ compareOpen }),
    setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
    setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
    setViewportBbox: (viewportBbox) => set({ viewportBbox }),
    setSyncAnalyticsToViewport: (syncAnalyticsToViewport) => set({ syncAnalyticsToViewport }),

    syncToUrl: () => {
      if (typeof window === 'undefined') return;
      // Debounced so 60fps playback doesn't spam history.replaceState
      if (urlTimer) clearTimeout(urlTimer);
      urlTimer = setTimeout(() => writeUrl(get()), 150);
    },
  };
});

// ---------------------------------------------------------------------------
// Narrow selector hooks — subscribe only to what a component needs.
// ---------------------------------------------------------------------------

export function useFilterState(): FilterState {
  return useWorkbenchStore(useShallow((s) => pickFilters(s)));
}

export function useWB<T>(selector: (s: WorkbenchState) => T): T {
  return useWorkbenchStore(useShallow(selector));
}

export const wb = () => useWorkbenchStore.getState();

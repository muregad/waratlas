import type {
  AnalyticsSummaryResponse,
  BorderSnapshotsResponse,
  CausalGraphResponse,
  ConflictDossier,
  ConflictMapResponse,
  FacetsResponse,
  SearchSuggestResponse,
  SourceRecord,
  TimelineHistogramResponse,
} from '../types/conflict';
import type { FilterState } from '../store/useWorkbenchStore';

const API_BASE = import.meta.env.VITE_API_BASE || '';

export function buildFilterQueryParams(
  f: FilterState,
  extra?: Record<string, string | number | boolean | null | undefined>
): string {
  const sp = new URLSearchParams();
  sp.set('start_year', String(f.startYear));
  sp.set('end_year', String(f.endYear));
  sp.set('temporal_mode', f.temporalMode);
  if (f.granularities.length) sp.set('granularity', f.granularities.join(','));
  if (f.conflictTypes.length) sp.set('conflict_types', f.conflictTypes.join(','));
  if (f.drivers.length) sp.set('drivers', f.drivers.join(','));
  if (f.regions.length) sp.set('regions', f.regions.join(','));
  if (f.eras.length) sp.set('eras', f.eras.join(','));
  if (f.outcomeTypes.length) sp.set('outcome_types', f.outcomeTypes.join(','));
  if (f.scopes.length) sp.set('scopes', f.scopes.join(','));
  if (f.sources.length) sp.set('sources', f.sources.join(','));
  if (f.polityIds.length) sp.set('polity_ids', f.polityIds.join(','));
  if (f.minCertainty > 0) sp.set('min_certainty', String(f.minCertainty));
  if (f.minCasualties > 0) sp.set('min_casualties', String(f.minCasualties));
  sp.set('casualty_estimate', f.casualtyEstimate);
  if (f.minDurationYears !== null && f.minDurationYears > 0) {
    sp.set('min_duration_years', String(f.minDurationYears));
  }
  if (f.q.trim()) sp.set('q', f.q.trim());
  if (f.scopedConflict) sp.set('conflict_subtree_id', f.scopedConflict.id);
  if (f.drawnPolygon) {
    sp.set('polygon_geojson', JSON.stringify(f.drawnPolygon));
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null && v !== '') {
        sp.set(k, String(v));
      }
    }
  }
  return sp.toString();
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { signal });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError(0, 'Cannot reach the WarAtlas API');
  }
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new ApiError(res.status, `API ${res.status}: ${msg}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: (signal?: AbortSignal) => fetchJson<{ status: string }>('/api/health', signal),

  suggest: (q: string, limit = 10, signal?: AbortSignal) =>
    fetchJson<SearchSuggestResponse>(
      `/api/v1/conflicts/suggest?q=${encodeURIComponent(q)}&limit=${limit}`,
      signal
    ),

  getMapConflicts: (f: FilterState, limit = 20000, signal?: AbortSignal) =>
    fetchJson<ConflictMapResponse>(
      `/api/v1/conflicts/map?${buildFilterQueryParams(f, { limit })}`,
      signal
    ),

  getFacets: (f: FilterState, signal?: AbortSignal) =>
    fetchJson<FacetsResponse>(`/api/v1/conflicts/facets?${buildFilterQueryParams(f)}`, signal),

  /** `edges` (ascending years) requests explicit, e.g. era-weighted, bins. */
  getHistogram: (
    f: FilterState,
    domainStart: number,
    domainEnd: number,
    opts: { bins?: number; edges?: number[] } = {},
    signal?: AbortSignal
  ) =>
    fetchJson<TimelineHistogramResponse>(
      `/api/v1/conflicts/histogram?${buildFilterQueryParams(f, {
        domain_start: domainStart,
        domain_end: domainEnd,
        bins: opts.bins ?? 120,
        edges: opts.edges?.length ? opts.edges.join(',') : undefined,
      })}`,
      signal
    ),

  getDossier: (id: string, signal?: AbortSignal) =>
    fetchJson<ConflictDossier>(`/api/v1/conflicts/${encodeURIComponent(id)}`, signal),

  getCausalGraph: (id: string, depth = 2) =>
    fetchJson<CausalGraphResponse>(
      `/api/v1/conflicts/${encodeURIComponent(id)}/causal-graph?depth=${depth}`
    ),

  compareConflicts: (ids: string[]) =>
    fetchJson<ConflictDossier[]>(
      `/api/v1/conflicts/compare?ids=${encodeURIComponent(ids.join(','))}`
    ),

  getAnalyticsSummary: (f: FilterState, bbox?: string | null, signal?: AbortSignal) =>
    fetchJson<AnalyticsSummaryResponse>(
      `/api/v1/analytics/summary?${buildFilterQueryParams(f, bbox ? { bbox } : undefined)}`,
      signal
    ),

  getBorderSnapshots: () => fetchJson<BorderSnapshotsResponse>('/api/v1/borders/snapshots'),

  getSources: () => fetchJson<SourceRecord[]>('/api/v1/sources'),

  getExportUrl: (f: FilterState, format: 'csv' | 'geojson' | 'json' | 'parquet') =>
    `${API_BASE}/api/v1/exports?${buildFilterQueryParams(f, { format })}`,
};

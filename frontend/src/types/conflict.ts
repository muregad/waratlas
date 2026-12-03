export interface SourceRecord {
  id: string;
  code: string;
  name: string;
  url?: string | null;
  citation_bibtex?: string | null;
  license?: string | null;
  description?: string | null;
}

export interface ConflictMapItem {
  id: string;
  slug: string;
  name: string;
  granularity: 'war' | 'campaign' | 'theater' | 'battle' | 'siege' | 'uprising' | string;
  parent_conflict_id?: string | null;
  start_year: number;
  end_year: number;
  start_precision: string;
  end_precision: string;
  era: string;
  region: string;
  conflict_types: string[];
  drivers: string[];
  geographic_scope: string;
  outcome_type: string;
  certainty_score: number;
  casualties_low?: number | null;
  casualties_best?: number | null;
  casualties_high?: number | null;
  lon?: number | null;
  lat?: number | null;
  has_theater: boolean;
  source_codes: string[];
  location_name?: string | null;
  belligerents_preview: string[];
}

export interface ConflictSuggestion {
  id: string;
  slug: string;
  name: string;
  granularity: string;
  start_year: number;
  end_year: number;
  region: string;
  primary_type: string;
  casualties_best?: number | null;
  lon?: number | null;
  lat?: number | null;
}

export interface PolitySuggestion {
  id: string;
  slug: string;
  name: string;
  polity_type: string;
  conflict_count: number;
}

export interface SearchSuggestResponse {
  query: string;
  conflicts: ConflictSuggestion[];
  polities: PolitySuggestion[];
}

export interface ConflictMapResponse {
  total: number;
  returned: number;
  items: ConflictMapItem[];
}

export interface BelligerentInfo {
  polity_id: string;
  polity_slug: string;
  polity_name: string;
  polity_type: string;
  side: string;
  role: string;
  joined_year?: number | null;
  left_year?: number | null;
  side_outcome: string;
  color_hex?: string | null;
  notes?: string | null;
}

export interface CommanderInfo {
  person_id: string;
  name: string;
  side: string;
  role: string;
  polity_name?: string | null;
  wikidata_qid?: string | null;
}

export interface EstimateClaimInfo {
  metric: string;
  value_low?: number | null;
  value_best?: number | null;
  value_high?: number | null;
  source_code: string;
  source_name: string;
  source_url?: string | null;
  citation_note?: string | null;
}

export interface ConflictRef {
  id: string;
  slug: string;
  name: string;
  granularity: string;
  start_year: number;
  end_year: number;
  relation_type?: string | null;
  notes?: string | null;
  lon?: number | null;
  lat?: number | null;
  casualties_best?: number | null;
  outcome_type?: string | null;
  location_name?: string | null;
  parent_name?: string | null;
  depth?: number;
}

export interface ConflictDossier {
  id: string;
  slug: string;
  name: string;
  alt_names: string[];
  granularity: string;
  parent?: ConflictRef | null;
  start_year: number;
  start_month?: number | null;
  start_day?: number | null;
  start_precision: string;
  end_year: number;
  end_month?: number | null;
  end_day?: number | null;
  end_precision: string;
  duration_days?: number | null;
  era: string;
  region: string;
  modern_countries: string[];
  conflict_types: string[];
  drivers: string[];
  geographic_scope: string;
  outcome_type: string;
  outcome_summary?: string | null;
  certainty_score: number;
  casualties_low?: number | null;
  casualties_best?: number | null;
  casualties_high?: number | null;
  military_deaths_best?: number | null;
  civilian_deaths_best?: number | null;
  wikidata_qid?: string | null;
  cow_war_num?: string | null;
  ucdp_conflict_id?: string | null;
  brecke_id?: string | null;
  wikipedia_url?: string | null;
  source_codes: string[];
  location_name?: string | null;
  lon?: number | null;
  lat?: number | null;
  theater_geojson?: GeoJSON.MultiPolygon | GeoJSON.Polygon | null;
  summary_md?: string | null;
  casus_belli_md?: string | null;
  aftermath_md?: string | null;
  belligerents: BelligerentInfo[];
  commanders: CommanderInfo[];
  estimates: EstimateClaimInfo[];
  children: ConflictRef[];
  incoming_relations: ConflictRef[];
  outgoing_relations: ConflictRef[];
  sources: SourceRecord[];
}

export interface CausalGraphNode {
  id: string;
  slug: string;
  name: string;
  granularity: string;
  start_year: number;
  end_year: number;
  era: string;
  region: string;
  casualties_best?: number | null;
  primary_type: string;
  is_center: boolean;
}

export interface CausalGraphEdge {
  source: string;
  target: string;
  relation_type: string;
  notes?: string | null;
}

export interface CausalGraphResponse {
  center_id: string;
  nodes: CausalGraphNode[];
  edges: CausalGraphEdge[];
}

export interface FacetBucket {
  value: string;
  label: string;
  count: number;
}

export interface PolityFacetBucket {
  id: string;
  slug: string;
  name: string;
  polity_type: string;
  count: number;
}

export interface FacetsResponse {
  total_conflicts: number;
  min_year: number;
  max_year: number;
  granularities: FacetBucket[];
  eras: FacetBucket[];
  regions: FacetBucket[];
  conflict_types: FacetBucket[];
  drivers: FacetBucket[];
  outcomes: FacetBucket[];
  scopes: FacetBucket[];
  sources: FacetBucket[];
  top_polities: PolityFacetBucket[];
}

export interface HistogramBin {
  start_year: number;
  end_year: number;
  conflict_count: number;
  war_count: number;
  battle_count: number;
  casualties_sum: number;
}

export interface TimelineHistogramResponse {
  bins: HistogramBin[];
  min_year: number;
  max_year: number;
}

export interface AnalyticsSummaryResponse {
  total_conflicts: number;
  top_level_wars: number;
  battles_and_campaigns: number;
  total_casualties_low: number;
  total_casualties_best: number;
  total_casualties_high: number;
  avg_duration_years: number;
  avg_certainty: number;
  by_era: { era: string; count: number; casualties: number }[];
  by_region: { region: string; count: number; casualties: number }[];
  by_conflict_type: { conflict_type: string; count: number; casualties: number }[];
  by_century: { century_start: number; count: number; casualties: number }[];
  top_belligerents: { id: string; slug: string; name: string; polity_type: string; count: number; casualties: number }[];
  deadliest_conflicts: ConflictMapItem[];
}

export interface BorderSnapshotsResponse {
  snapshots: number[];
  martin_tile_template: string;
}

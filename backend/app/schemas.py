from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class SourceRecord(BaseModel):
    id: str
    code: str
    name: str
    url: str | None = None
    citation_bibtex: str | None = None
    license: str | None = None
    description: str | None = None


class ConflictMapItem(BaseModel):
    id: str
    slug: str
    name: str
    granularity: str
    parent_conflict_id: str | None = None
    start_year: int
    end_year: int
    start_precision: str
    end_precision: str
    era: str
    region: str
    conflict_types: list[str] = Field(default_factory=list)
    drivers: list[str] = Field(default_factory=list)
    geographic_scope: str
    outcome_type: str
    certainty_score: float
    casualties_low: int | None = None
    casualties_best: int | None = None
    casualties_high: int | None = None
    lon: float | None = None
    lat: float | None = None
    has_theater: bool = False
    source_codes: list[str] = Field(default_factory=list)
    location_name: str | None = None
    belligerents_preview: list[str] = Field(default_factory=list)


class ConflictSuggestion(BaseModel):
    id: str
    slug: str
    name: str
    granularity: str
    start_year: int
    end_year: int
    region: str
    primary_type: str
    casualties_best: int | None = None
    lon: float | None = None
    lat: float | None = None


class PolitySuggestion(BaseModel):
    id: str
    slug: str
    name: str
    polity_type: str
    conflict_count: int


class SearchSuggestResponse(BaseModel):
    query: str
    conflicts: list[ConflictSuggestion] = Field(default_factory=list)
    polities: list[PolitySuggestion] = Field(default_factory=list)


class ConflictMapResponse(BaseModel):
    total: int
    returned: int
    items: list[ConflictMapItem]


class ConflictListResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[ConflictMapItem]


class BelligerentInfo(BaseModel):
    polity_id: str
    polity_slug: str
    polity_name: str
    polity_type: str
    side: str
    role: str
    joined_year: int | None = None
    left_year: int | None = None
    side_outcome: str
    color_hex: str | None = None
    notes: str | None = None


class CommanderInfo(BaseModel):
    person_id: str
    name: str
    side: str
    role: str
    polity_name: str | None = None
    wikidata_qid: str | None = None


class EstimateClaimInfo(BaseModel):
    metric: str
    value_low: int | None = None
    value_best: int | None = None
    value_high: int | None = None
    source_code: str
    source_name: str
    source_url: str | None = None
    citation_note: str | None = None


class ConflictRef(BaseModel):
    id: str
    slug: str
    name: str
    granularity: str
    start_year: int
    end_year: int
    relation_type: str | None = None
    notes: str | None = None
    lon: float | None = None
    lat: float | None = None
    casualties_best: int | None = None
    outcome_type: str | None = None
    location_name: str | None = None
    parent_name: str | None = None
    depth: int = 1


class ConflictDossier(BaseModel):
    id: str
    slug: str
    name: str
    alt_names: list[str] = Field(default_factory=list)
    granularity: str
    parent: ConflictRef | None = None
    start_year: int
    start_month: int | None = None
    start_day: int | None = None
    start_precision: str
    end_year: int
    end_month: int | None = None
    end_day: int | None = None
    end_precision: str
    duration_days: int | None = None
    era: str
    region: str
    modern_countries: list[str] = Field(default_factory=list)
    conflict_types: list[str] = Field(default_factory=list)
    drivers: list[str] = Field(default_factory=list)
    geographic_scope: str
    outcome_type: str
    outcome_summary: str | None = None
    certainty_score: float
    casualties_low: int | None = None
    casualties_best: int | None = None
    casualties_high: int | None = None
    military_deaths_best: int | None = None
    civilian_deaths_best: int | None = None
    wikidata_qid: str | None = None
    cow_war_num: str | None = None
    ucdp_conflict_id: str | None = None
    brecke_id: str | None = None
    wikipedia_url: str | None = None
    source_codes: list[str] = Field(default_factory=list)
    location_name: str | None = None
    lon: float | None = None
    lat: float | None = None
    theater_geojson: dict[str, Any] | None = None
    summary_md: str | None = None
    casus_belli_md: str | None = None
    aftermath_md: str | None = None
    belligerents: list[BelligerentInfo] = Field(default_factory=list)
    commanders: list[CommanderInfo] = Field(default_factory=list)
    estimates: list[EstimateClaimInfo] = Field(default_factory=list)
    children: list[ConflictRef] = Field(default_factory=list)
    incoming_relations: list[ConflictRef] = Field(default_factory=list)
    outgoing_relations: list[ConflictRef] = Field(default_factory=list)
    sources: list[SourceRecord] = Field(default_factory=list)


class CausalGraphNode(BaseModel):
    id: str
    slug: str
    name: str
    granularity: str
    start_year: int
    end_year: int
    era: str
    region: str
    casualties_best: int | None = None
    primary_type: str
    is_center: bool = False


class CausalGraphEdge(BaseModel):
    source: str
    target: str
    relation_type: str
    notes: str | None = None


class CausalGraphResponse(BaseModel):
    center_id: str
    nodes: list[CausalGraphNode]
    edges: list[CausalGraphEdge]


class FacetBucket(BaseModel):
    value: str
    label: str
    count: int


class PolityFacetBucket(BaseModel):
    id: str
    slug: str
    name: str
    polity_type: str
    count: int


class FacetsResponse(BaseModel):
    total_conflicts: int
    min_year: int
    max_year: int
    granularities: list[FacetBucket]
    eras: list[FacetBucket]
    regions: list[FacetBucket]
    conflict_types: list[FacetBucket]
    drivers: list[FacetBucket]
    outcomes: list[FacetBucket]
    scopes: list[FacetBucket]
    sources: list[FacetBucket]
    top_polities: list[PolityFacetBucket]


class HistogramBin(BaseModel):
    start_year: int
    end_year: int
    conflict_count: int
    war_count: int
    battle_count: int
    casualties_sum: int


class TimelineHistogramResponse(BaseModel):
    bins: list[HistogramBin]
    min_year: int
    max_year: int


class PolityListItem(BaseModel):
    id: str
    slug: str
    name: str
    polity_type: str
    start_year: int | None = None
    end_year: int | None = None
    cow_code: int | None = None
    wikidata_qid: str | None = None
    color_hex: str | None = None
    conflict_count: int
    total_casualties: int


class PolityDossier(BaseModel):
    id: str
    slug: str
    name: str
    alt_names: list[str] = Field(default_factory=list)
    polity_type: str
    start_year: int | None = None
    end_year: int | None = None
    cow_code: int | None = None
    wikidata_qid: str | None = None
    modern_iso_regions: list[str] = Field(default_factory=list)
    color_hex: str | None = None
    summary: str | None = None
    conflict_count: int
    victories: int
    defeats: int
    conflicts: list[ConflictMapItem] = Field(default_factory=list)
    top_allies: list[PolityFacetBucket] = Field(default_factory=list)
    top_adversaries: list[PolityFacetBucket] = Field(default_factory=list)


class AnalyticsSummaryResponse(BaseModel):
    total_conflicts: int
    top_level_wars: int
    battles_and_campaigns: int
    total_casualties_low: int
    total_casualties_best: int
    total_casualties_high: int
    avg_duration_years: float
    avg_certainty: float
    by_era: list[dict[str, Any]]
    by_region: list[dict[str, Any]]
    by_conflict_type: list[dict[str, Any]]
    by_century: list[dict[str, Any]]
    top_belligerents: list[dict[str, Any]]
    deadliest_conflicts: list[ConflictMapItem]


class BorderSnapshotsResponse(BaseModel):
    snapshots: list[int]
    martin_tile_template: str


ExportFormat = Literal["csv", "geojson", "json", "parquet"]

from __future__ import annotations

from dataclasses import dataclass, field
import json
from typing import Any
from fastapi import Query


def _split_csv(values: list[str] | None) -> list[str]:
    if not values:
        return []
    out: list[str] = []
    for v in values:
        for part in v.split(","):
            s = part.strip()
            if s:
                out.append(s)
    return out


@dataclass
class ConflictFilters:
    start_year: int | None = None
    end_year: int | None = None
    temporal_mode: str = "active"  # 'active' | 'started'
    min_duration_years: int | None = None
    max_duration_years: int | None = None
    granularity: list[str] = field(default_factory=list)
    conflict_types: list[str] = field(default_factory=list)
    drivers: list[str] = field(default_factory=list)
    regions: list[str] = field(default_factory=list)
    eras: list[str] = field(default_factory=list)
    outcome_types: list[str] = field(default_factory=list)
    scopes: list[str] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)
    polity_ids: list[str] = field(default_factory=list)
    min_certainty: float | None = None
    min_casualties: int | None = None
    max_casualties: int | None = None
    casualty_estimate: str = "best"  # 'low' | 'best' | 'high'
    q: str | None = None
    bbox: str | None = None  # "min_lon,min_lat,max_lon,max_lat"
    polygon_geojson: str | None = None
    parent_conflict_id: str | None = None
    conflict_subtree_id: str | None = None
    top_level_only: bool = False


def get_conflict_filters(
    start_year: int | None = Query(default=None),
    end_year: int | None = Query(default=None),
    temporal_mode: str = Query(default="active", pattern="^(active|started)$"),
    min_duration_years: int | None = Query(default=None, ge=0),
    max_duration_years: int | None = Query(default=None, ge=0),
    granularity: list[str] | None = Query(default=None),
    conflict_types: list[str] | None = Query(default=None),
    drivers: list[str] | None = Query(default=None),
    regions: list[str] | None = Query(default=None),
    eras: list[str] | None = Query(default=None),
    outcome_types: list[str] | None = Query(default=None),
    scopes: list[str] | None = Query(default=None),
    sources: list[str] | None = Query(default=None),
    polity_ids: list[str] | None = Query(default=None),
    min_certainty: float | None = Query(default=None, ge=0.0, le=1.0),
    min_casualties: int | None = Query(default=None, ge=0),
    max_casualties: int | None = Query(default=None, ge=0),
    casualty_estimate: str = Query(default="best", pattern="^(low|best|high)$"),
    q: str | None = Query(default=None),
    bbox: str | None = Query(default=None),
    polygon_geojson: str | None = Query(default=None),
    parent_conflict_id: str | None = Query(default=None),
    conflict_subtree_id: str | None = Query(default=None),
    top_level_only: bool = Query(default=False),
) -> ConflictFilters:
    return ConflictFilters(
        start_year=start_year,
        end_year=end_year,
        temporal_mode=temporal_mode,
        min_duration_years=min_duration_years,
        max_duration_years=max_duration_years,
        granularity=_split_csv(granularity),
        conflict_types=_split_csv(conflict_types),
        drivers=_split_csv(drivers),
        regions=_split_csv(regions),
        eras=_split_csv(eras),
        outcome_types=_split_csv(outcome_types),
        scopes=_split_csv(scopes),
        sources=_split_csv(sources),
        polity_ids=_split_csv(polity_ids),
        min_certainty=min_certainty,
        min_casualties=min_casualties,
        max_casualties=max_casualties,
        casualty_estimate=casualty_estimate,
        q=q.strip() if q and q.strip() else None,
        bbox=bbox.strip() if bbox and bbox.strip() else None,
        polygon_geojson=polygon_geojson.strip() if polygon_geojson and polygon_geojson.strip() else None,
        parent_conflict_id=parent_conflict_id.strip() if parent_conflict_id and parent_conflict_id.strip() else None,
        conflict_subtree_id=conflict_subtree_id.strip() if conflict_subtree_id and conflict_subtree_id.strip() else None,
        top_level_only=top_level_only,
    )


def build_where_clause(
    filters: ConflictFilters,
    alias: str = "c",
    ignore_time: bool = False,
) -> tuple[str, list[Any]]:
    clauses: list[str] = ["TRUE"]
    params: list[Any] = []

    def add_param(val: Any) -> str:
        params.append(val)
        return f"${len(params)}"

    # Temporal filter
    if not ignore_time and (filters.start_year is not None or filters.end_year is not None):
        s_yr = filters.start_year if filters.start_year is not None else -4000
        e_yr = filters.end_year if filters.end_year is not None else 2100
        if s_yr > e_yr:
            s_yr, e_yr = e_yr, s_yr
        p_s = add_param(s_yr)
        p_e = add_param(e_yr)
        if filters.temporal_mode == "started":
            clauses.append(f"{alias}.start_year BETWEEN {p_s} AND {p_e}")
        else:
            clauses.append(f"{alias}.year_span && int4range({p_s}, {p_e} + 1)")

    # Duration filter (in years)
    if filters.min_duration_years is not None:
        p = add_param(filters.min_duration_years)
        clauses.append(f"GREATEST({alias}.end_year - {alias}.start_year, 0) >= {p}")
    if filters.max_duration_years is not None:
        p = add_param(filters.max_duration_years)
        clauses.append(f"GREATEST({alias}.end_year - {alias}.start_year, 0) <= {p}")

    # Granularity
    if filters.granularity:
        p = add_param(filters.granularity)
        clauses.append(f"{alias}.granularity = ANY({p}::text[])")

    if filters.top_level_only:
        clauses.append(f"{alias}.parent_conflict_id IS NULL")

    if filters.parent_conflict_id:
        p = add_param(filters.parent_conflict_id)
        clauses.append(f"{alias}.parent_conflict_id = {p}::uuid")

    if filters.conflict_subtree_id:
        p = add_param(filters.conflict_subtree_id)
        clauses.append(
            f"""{alias}.id IN (
                WITH RECURSIVE scope_tree(id, depth, path) AS (
                    SELECT root.id, 0, ARRAY[root.id]
                    FROM conflicts root
                    WHERE root.id::text = {p} OR root.slug = {p}
                    UNION ALL
                    SELECT ch.id, st.depth + 1, st.path || ch.id
                    FROM scope_tree st
                    JOIN conflicts ch ON ch.parent_conflict_id = st.id
                    WHERE st.depth < 6 AND NOT (ch.id = ANY(st.path))
                )
                SELECT id FROM scope_tree
            )"""
        )

    # Array overlaps
    if filters.conflict_types:
        p = add_param(filters.conflict_types)
        clauses.append(f"{alias}.conflict_types && {p}::text[]")

    if filters.drivers:
        p = add_param(filters.drivers)
        clauses.append(f"{alias}.drivers && {p}::text[]")

    if filters.sources:
        p = add_param(filters.sources)
        clauses.append(f"{alias}.source_codes && {p}::text[]")

    # Categorical filters
    if filters.regions:
        p = add_param(filters.regions)
        clauses.append(f"{alias}.region = ANY({p}::text[])")

    if filters.eras:
        p = add_param(filters.eras)
        clauses.append(f"{alias}.era = ANY({p}::text[])")

    if filters.outcome_types:
        p = add_param(filters.outcome_types)
        clauses.append(f"{alias}.outcome_type = ANY({p}::text[])")

    if filters.scopes:
        p = add_param(filters.scopes)
        clauses.append(f"{alias}.geographic_scope = ANY({p}::text[])")

    # Certainty
    if filters.min_certainty is not None and filters.min_certainty > 0:
        p = add_param(filters.min_certainty)
        clauses.append(f"{alias}.certainty_score >= {p}")

    # Casualties
    cas_col = {
        "low": f"{alias}.casualties_low",
        "best": f"{alias}.casualties_best",
        "high": f"{alias}.casualties_high",
    }.get(filters.casualty_estimate, f"{alias}.casualties_best")

    if filters.min_casualties is not None and filters.min_casualties > 0:
        p = add_param(filters.min_casualties)
        clauses.append(f"COALESCE({cas_col}, {alias}.casualties_best, 0) >= {p}")

    if filters.max_casualties is not None:
        p = add_param(filters.max_casualties)
        clauses.append(f"COALESCE({cas_col}, {alias}.casualties_best, 0) <= {p}")

    # Polity filter (accepts UUIDs or slugs)
    if filters.polity_ids:
        p = add_param(filters.polity_ids)
        clauses.append(
            f"""EXISTS (
                SELECT 1 FROM conflict_belligerents cb
                JOIN polities pol ON pol.id = cb.polity_id
                WHERE cb.conflict_id = {alias}.id
                  AND (pol.id::text = ANY({p}::text[]) OR pol.slug = ANY({p}::text[]))
            )"""
        )

    # Full-text + trigram + belligerent/location search
    if filters.q:
        p_ts = add_param(filters.q)
        p_like = add_param(f"%{filters.q}%")
        clauses.append(
            f"""(
                {alias}.search_vector @@ websearch_to_tsquery('english', {p_ts})
                OR {alias}.name ILIKE {p_like}
                OR COALESCE({alias}.location_name, '') ILIKE {p_like}
                OR EXISTS (
                    SELECT 1 FROM conflict_belligerents cb2
                    JOIN polities pol2 ON pol2.id = cb2.polity_id
                    WHERE cb2.conflict_id = {alias}.id
                      AND pol2.name ILIKE {p_like}
                )
            )"""
        )

    # Viewport BBOX spatial filter
    if filters.bbox:
        parts = filters.bbox.split(",")
        if len(parts) == 4:
            try:
                min_lon, min_lat, max_lon, max_lat = [float(x) for x in parts]
                p1 = add_param(min_lon)
                p2 = add_param(min_lat)
                p3 = add_param(max_lon)
                p4 = add_param(max_lat)
                clauses.append(
                    f"""(
                        ({alias}.geom_point IS NOT NULL AND {alias}.geom_point && ST_MakeEnvelope({p1}, {p2}, {p3}, {p4}, 4326))
                        OR ({alias}.geom_theater IS NOT NULL AND {alias}.geom_theater && ST_MakeEnvelope({p1}, {p2}, {p3}, {p4}, 4326))
                    )"""
                )
            except ValueError:
                pass

    # Custom drawn GeoJSON Polygon spatial filter
    if filters.polygon_geojson:
        try:
            parsed = json.loads(filters.polygon_geojson)
            geom_obj = parsed.get("geometry", parsed) if isinstance(parsed, dict) else None
            if geom_obj and geom_obj.get("type") in ("Polygon", "MultiPolygon"):
                p_poly = add_param(json.dumps(geom_obj))
                clauses.append(
                    f"""(
                        ({alias}.geom_point IS NOT NULL AND ST_Intersects({alias}.geom_point, ST_SetSRID(ST_GeomFromGeoJSON({p_poly}), 4326)))
                        OR ({alias}.geom_theater IS NOT NULL AND ST_Intersects({alias}.geom_theater, ST_SetSRID(ST_GeomFromGeoJSON({p_poly}), 4326)))
                    )"""
                )
        except Exception:
            pass

    return " AND ".join(clauses), params

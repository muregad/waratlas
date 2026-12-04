from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.db import get_pool
from app.schemas import (
    BelligerentInfo,
    CausalGraphEdge,
    CausalGraphNode,
    CausalGraphResponse,
    CommanderInfo,
    ConflictDossier,
    ConflictListResponse,
    ConflictMapItem,
    ConflictMapResponse,
    ConflictRef,
    ConflictSuggestion,
    EstimateClaimInfo,
    FacetBucket,
    FacetsResponse,
    HistogramBin,
    PolityFacetBucket,
    PolitySuggestion,
    SearchSuggestResponse,
    SourceRecord,
    TimelineHistogramResponse,
)
from app.services.filters import ConflictFilters, build_where_clause, get_conflict_filters

router = APIRouter(prefix="/api/v1/conflicts", tags=["conflicts"])


def _row_to_map_item(r: Any) -> ConflictMapItem:
    return ConflictMapItem(
        id=str(r["id"]),
        slug=r["slug"],
        name=r["name"],
        granularity=r["granularity"],
        parent_conflict_id=str(r["parent_conflict_id"]) if r["parent_conflict_id"] else None,
        start_year=r["start_year"],
        end_year=r["end_year"],
        start_precision=r["start_precision"],
        end_precision=r["end_precision"],
        era=r["era"],
        region=r["region"],
        conflict_types=list(r["conflict_types"] or []),
        drivers=list(r["drivers"] or []),
        geographic_scope=r["geographic_scope"],
        outcome_type=r["outcome_type"],
        certainty_score=float(r["certainty_score"]),
        casualties_low=r["casualties_low"],
        casualties_best=r["casualties_best"],
        casualties_high=r["casualties_high"],
        lon=float(r["lon"]) if r["lon"] is not None else None,
        lat=float(r["lat"]) if r["lat"] is not None else None,
        has_theater=bool(r["has_theater"]),
        source_codes=list(r["source_codes"] or []),
        location_name=r["location_name"],
        belligerents_preview=list(r["belligerents_preview"] or []),
    )


MAP_SELECT_SQL = """
    SELECT
        c.id,
        c.slug,
        c.name,
        c.granularity,
        c.parent_conflict_id,
        c.start_year,
        c.end_year,
        c.start_precision,
        c.end_precision,
        c.era,
        c.region,
        c.conflict_types,
        c.drivers,
        c.geographic_scope,
        c.outcome_type,
        c.certainty_score,
        c.casualties_low,
        c.casualties_best,
        c.casualties_high,
        ST_X(c.geom_point) AS lon,
        ST_Y(c.geom_point) AS lat,
        (c.geom_theater IS NOT NULL) AS has_theater,
        c.source_codes,
        c.location_name,
        COALESCE(
            (
                SELECT array_agg(p.name ORDER BY cb.side, p.name)
                FROM (
                    SELECT cb.polity_id, cb.side
                    FROM conflict_belligerents cb
                    WHERE cb.conflict_id = c.id
                    LIMIT 4
                ) cb
                JOIN polities p ON p.id = cb.polity_id
            ),
            '{}'::text[]
        ) AS belligerents_preview
    FROM conflicts c
"""


@router.get("/suggest", response_model=SearchSuggestResponse)
async def suggest_conflicts(
    q: str = Query(..., min_length=1, max_length=120),
    limit: int = Query(default=10, ge=1, le=25),
) -> SearchSuggestResponse:
    """Fast ranked autocomplete suggestions for conflicts (wars, battles, campaigns) and polities."""
    term = q.strip()
    if not term:
        return SearchSuggestResponse(query="")

    pool = get_pool()
    like_any = f"%{term}%"
    like_prefix = f"{term}%"

    async with pool.acquire() as conn:
        c_rows = await conn.fetch(
            """
            SELECT
                c.id::text AS id,
                c.slug,
                c.name,
                c.granularity,
                c.start_year,
                c.end_year,
                c.region,
                COALESCE(c.conflict_types[1], 'other') AS primary_type,
                c.casualties_best,
                ST_X(c.geom_point) AS lon,
                ST_Y(c.geom_point) AS lat
            FROM conflicts c
            WHERE c.name ILIKE $1
               OR EXISTS (SELECT 1 FROM unnest(c.alt_names) a WHERE a ILIKE $1)
               OR COALESCE(c.location_name, '') ILIKE $1
               OR (LENGTH($2) >= 3 AND similarity(c.name, $2) > 0.28)
            ORDER BY
                CASE
                    WHEN lower(c.name) = lower($2) THEN 0
                    WHEN c.name ILIKE $3 THEN 1
                    WHEN EXISTS (SELECT 1 FROM unnest(c.alt_names) a WHERE a ILIKE $3) THEN 2
                    WHEN c.name ILIKE $1 THEN 3
                    ELSE 4
                END,
                CASE c.granularity
                    WHEN 'war' THEN 0
                    WHEN 'theater' THEN 1
                    WHEN 'campaign' THEN 2
                    WHEN 'uprising' THEN 3
                    ELSE 4
                END,
                c.casualties_best DESC NULLS LAST,
                similarity(c.name, $2) DESC
            LIMIT $4
            """,
            like_any,
            term,
            like_prefix,
            limit,
        )

        p_rows = await conn.fetch(
            """
            SELECT
                p.id::text AS id,
                p.slug,
                p.name,
                p.polity_type,
                COUNT(DISTINCT cb.conflict_id) AS conflict_count
            FROM polities p
            JOIN conflict_belligerents cb ON cb.polity_id = p.id
            WHERE p.name ILIKE $1
            GROUP BY p.id, p.slug, p.name, p.polity_type
            ORDER BY
                CASE WHEN p.name ILIKE $2 THEN 0 ELSE 1 END,
                conflict_count DESC
            LIMIT 4
            """,
            like_any,
            like_prefix,
        )

    return SearchSuggestResponse(
        query=term,
        conflicts=[
            ConflictSuggestion(
                id=r["id"],
                slug=r["slug"],
                name=r["name"],
                granularity=r["granularity"],
                start_year=r["start_year"],
                end_year=r["end_year"],
                region=r["region"],
                primary_type=r["primary_type"],
                casualties_best=r["casualties_best"],
                lon=float(r["lon"]) if r["lon"] is not None else None,
                lat=float(r["lat"]) if r["lat"] is not None else None,
            )
            for r in c_rows
        ],
        polities=[PolitySuggestion(**dict(r)) for r in p_rows],
    )


@router.get("/map", response_model=ConflictMapResponse)
async def get_map_conflicts(
    filters: ConflictFilters = Depends(get_conflict_filters),
    limit: int = Query(default=15000, ge=1, le=50000),
) -> ConflictMapResponse:
    """Fast georeferenced conflict payload optimized for deck.gl layers."""
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c")

    async with pool.acquire() as conn:
        total = await conn.fetchval(
            f"SELECT COUNT(*) FROM conflicts c WHERE {where_sql} AND c.geom_point IS NOT NULL",
            *params,
        )
        p_lim = f"${len(params) + 1}"
        rows = await conn.fetch(
            f"""
            {MAP_SELECT_SQL}
            WHERE {where_sql} AND c.geom_point IS NOT NULL
            ORDER BY
                CASE c.granularity WHEN 'war' THEN 0 WHEN 'theater' THEN 1 WHEN 'campaign' THEN 2 ELSE 3 END,
                c.casualties_best DESC NULLS LAST,
                c.certainty_score DESC
            LIMIT {p_lim}
            """,
            *params,
            limit,
        )

    items = [_row_to_map_item(r) for r in rows]
    return ConflictMapResponse(total=int(total or 0), returned=len(items), items=items)


@router.get("", response_model=ConflictListResponse)
async def list_conflicts(
    filters: ConflictFilters = Depends(get_conflict_filters),
    sort_by: str = Query(
        default="casualties",
        pattern="^(casualties|start_year_asc|start_year_desc|duration|certainty|name)$",
    ),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> ConflictListResponse:
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c")

    order_map = {
        "casualties": "c.casualties_best DESC NULLS LAST, c.start_year DESC",
        "start_year_asc": "c.start_year ASC, c.casualties_best DESC NULLS LAST",
        "start_year_desc": "c.start_year DESC, c.casualties_best DESC NULLS LAST",
        "duration": "(c.end_year - c.start_year) DESC, c.casualties_best DESC NULLS LAST",
        "certainty": "c.certainty_score DESC, c.casualties_best DESC NULLS LAST",
        "name": "c.name ASC",
    }
    order_sql = order_map[sort_by]

    async with pool.acquire() as conn:
        total = await conn.fetchval(f"SELECT COUNT(*) FROM conflicts c WHERE {where_sql}", *params)
        p_lim = f"${len(params) + 1}"
        p_off = f"${len(params) + 2}"
        rows = await conn.fetch(
            f"{MAP_SELECT_SQL} WHERE {where_sql} ORDER BY {order_sql} LIMIT {p_lim} OFFSET {p_off}",
            *params,
            limit,
            offset,
        )

    return ConflictListResponse(
        total=int(total or 0),
        limit=limit,
        offset=offset,
        items=[_row_to_map_item(r) for r in rows],
    )


@router.get("/facets", response_model=FacetsResponse)
async def get_facets(
    filters: ConflictFilters = Depends(get_conflict_filters),
) -> FacetsResponse:
    """Live facet counts across all research filter dimensions."""
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c")

    async with pool.acquire() as conn:
        meta = await conn.fetchrow(
            f"""
            SELECT
                COUNT(*) AS total,
                COALESCE(MIN(c.start_year), -3000) AS min_year,
                COALESCE(MAX(c.end_year), 2026) AS max_year
            FROM conflicts c
            WHERE {where_sql}
            """,
            *params,
        )

        gran_rows = await conn.fetch(
            f"SELECT c.granularity AS v, COUNT(*) AS cnt FROM conflicts c WHERE {where_sql} GROUP BY 1 ORDER BY 2 DESC",
            *params,
        )
        era_rows = await conn.fetch(
            f"SELECT c.era AS v, COUNT(*) AS cnt FROM conflicts c WHERE {where_sql} GROUP BY 1 ORDER BY MIN(c.start_year) ASC",
            *params,
        )
        reg_rows = await conn.fetch(
            f"SELECT c.region AS v, COUNT(*) AS cnt FROM conflicts c WHERE {where_sql} GROUP BY 1 ORDER BY 2 DESC",
            *params,
        )
        type_rows = await conn.fetch(
            f"""
            SELECT t AS v, COUNT(*) AS cnt
            FROM conflicts c, unnest(c.conflict_types) AS t
            WHERE {where_sql}
            GROUP BY 1 ORDER BY 2 DESC
            """,
            *params,
        )
        drv_rows = await conn.fetch(
            f"""
            SELECT d AS v, COUNT(*) AS cnt
            FROM conflicts c, unnest(c.drivers) AS d
            WHERE {where_sql}
            GROUP BY 1 ORDER BY 2 DESC
            """,
            *params,
        )
        out_rows = await conn.fetch(
            f"SELECT c.outcome_type AS v, COUNT(*) AS cnt FROM conflicts c WHERE {where_sql} GROUP BY 1 ORDER BY 2 DESC",
            *params,
        )
        scope_rows = await conn.fetch(
            f"SELECT c.geographic_scope AS v, COUNT(*) AS cnt FROM conflicts c WHERE {where_sql} GROUP BY 1 ORDER BY 2 DESC",
            *params,
        )
        src_rows = await conn.fetch(
            f"""
            SELECT s AS v, COUNT(*) AS cnt
            FROM conflicts c, unnest(c.source_codes) AS s
            WHERE {where_sql}
            GROUP BY 1 ORDER BY 2 DESC
            """,
            *params,
        )
        pol_rows = await conn.fetch(
            f"""
            SELECT p.id::text AS id, p.slug, p.name, p.polity_type, COUNT(DISTINCT c.id) AS cnt
            FROM conflicts c
            JOIN conflict_belligerents cb ON cb.conflict_id = c.id
            JOIN polities p ON p.id = cb.polity_id
            WHERE {where_sql}
            GROUP BY p.id, p.slug, p.name, p.polity_type
            ORDER BY cnt DESC
            LIMIT 40
            """,
            *params,
        )

    def to_buckets(rows: list[Any]) -> list[FacetBucket]:
        return [
            FacetBucket(
                value=str(r["v"]),
                label=str(r["v"]).replace("_", " ").title(),
                count=int(r["cnt"]),
            )
            for r in rows
            if r["v"]
        ]

    return FacetsResponse(
        total_conflicts=int(meta["total"] or 0),
        min_year=int(meta["min_year"]),
        max_year=int(meta["max_year"]),
        granularities=to_buckets(gran_rows),
        eras=[FacetBucket(value=str(r["v"]), label=str(r["v"]), count=int(r["cnt"])) for r in era_rows if r["v"]],
        regions=[FacetBucket(value=str(r["v"]), label=str(r["v"]), count=int(r["cnt"])) for r in reg_rows if r["v"]],
        conflict_types=to_buckets(type_rows),
        drivers=to_buckets(drv_rows),
        outcomes=to_buckets(out_rows),
        scopes=to_buckets(scope_rows),
        sources=[FacetBucket(value=str(r["v"]), label=str(r["v"]).upper(), count=int(r["cnt"])) for r in src_rows if r["v"]],
        top_polities=[
            PolityFacetBucket(
                id=r["id"],
                slug=r["slug"],
                name=r["name"],
                polity_type=r["polity_type"],
                count=int(r["cnt"]),
            )
            for r in pol_rows
        ],
    )


@router.get("/histogram", response_model=TimelineHistogramResponse)
async def get_timeline_histogram(
    filters: ConflictFilters = Depends(get_conflict_filters),
    bins: int = Query(default=120, ge=10, le=400),
    domain_start: int = Query(default=-3000),
    domain_end: int = Query(default=2026),
    edges: str | None = Query(
        default=None,
        description="Optional comma-separated ascending bin boundary years (e.g. era-weighted edges)",
    ),
) -> TimelineHistogramResponse:
    """Time-bucketed conflict intensity & fatality histogram for the timeline scrubber.
    Ignores the active time window so researchers see the full temporal context while scrubbing.
    """
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c", ignore_time=True)

    parsed_edges: list[int] | None = None
    if edges:
        try:
            raw_vals = sorted({int(x.strip()) for x in edges.split(",") if x.strip()})
            if len(raw_vals) >= 2:
                parsed_edges = raw_vals[:401]
        except ValueError:
            parsed_edges = None

    if parsed_edges:
        starts = parsed_edges[:-1]
        ends = [b - 1 for b in parsed_edges[1:]]
        p_starts = f"${len(params) + 1}"
        p_ends = f"${len(params) + 2}"
        buckets_sql = f"SELECT * FROM unnest({p_starts}::int[], {p_ends}::int[]) AS t(bin_start, bin_end)"
        extra_params: list[Any] = [starts, ends]
        res_min = starts[0]
        res_max = ends[-1]
    else:
        span = max(domain_end - domain_start, 1)
        step = max(span // bins, 1)
        p_ds = f"${len(params) + 1}"
        p_de = f"${len(params) + 2}"
        p_step = f"${len(params) + 3}"
        buckets_sql = f"""
            SELECT
                gs AS bin_start,
                LEAST(gs + {p_step} - 1, {p_de}) AS bin_end
            FROM generate_series({p_ds}::int, {p_de}::int, {p_step}::int) AS gs
        """
        extra_params = [domain_start, domain_end, step]
        res_min = domain_start
        res_max = domain_end

    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"""
            WITH buckets AS (
                {buckets_sql}
            ),
            filtered AS (
                SELECT
                    c.id,
                    c.granularity,
                    c.parent_conflict_id,
                    c.year_span,
                    COALESCE(c.casualties_best, 0) AS casualties_best
                FROM conflicts c
                WHERE {where_sql}
            )
            SELECT
                b.bin_start,
                b.bin_end,
                COUNT(f.id) AS conflict_count,
                COUNT(f.id) FILTER (WHERE f.granularity = 'war') AS war_count,
                COUNT(f.id) FILTER (WHERE f.granularity IN ('battle', 'siege')) AS battle_count,
                COALESCE(SUM(f.casualties_best) FILTER (WHERE f.parent_conflict_id IS NULL), 0)::bigint AS casualties_sum
            FROM buckets b
            LEFT JOIN filtered f
                ON f.year_span && int4range(b.bin_start, b.bin_end + 1)
            GROUP BY b.bin_start, b.bin_end
            ORDER BY b.bin_start ASC
            """,
            *params,
            *extra_params,
        )

    return TimelineHistogramResponse(
        min_year=res_min,
        max_year=res_max,
        bins=[
            HistogramBin(
                start_year=int(r["bin_start"]),
                end_year=int(r["bin_end"]),
                conflict_count=int(r["conflict_count"]),
                war_count=int(r["war_count"]),
                battle_count=int(r["battle_count"]),
                casualties_sum=int(r["casualties_sum"]),
            )
            for r in rows
        ],
    )


async def _fetch_dossier(conn: Any, identifier: str) -> ConflictDossier:
    is_uuid = False
    try:
        uuid.UUID(identifier)
        is_uuid = True
    except ValueError:
        is_uuid = False

    row = await conn.fetchrow(
        f"""
        SELECT
            c.*,
            ST_X(c.geom_point) AS lon,
            ST_Y(c.geom_point) AS lat,
            ST_AsGeoJSON(c.geom_theater) AS theater_geojson_str
        FROM conflicts c
        WHERE {"c.id = $1::uuid" if is_uuid else "c.slug = $1"}
        """,
        identifier,
    )
    if not row:
        raise HTTPException(status_code=404, detail=f"Conflict '{identifier}' not found")

    cid = row["id"]

    parent_ref = None
    if row["parent_conflict_id"]:
        p = await conn.fetchrow(
            """
            SELECT id, slug, name, granularity, start_year, end_year,
                   ST_X(geom_point) AS lon, ST_Y(geom_point) AS lat,
                   casualties_best, outcome_type, location_name
            FROM conflicts WHERE id = $1
            """,
            row["parent_conflict_id"],
        )
        if p:
            parent_ref = ConflictRef(
                id=str(p["id"]),
                slug=p["slug"],
                name=p["name"],
                granularity=p["granularity"],
                start_year=p["start_year"],
                end_year=p["end_year"],
                lon=float(p["lon"]) if p["lon"] is not None else None,
                lat=float(p["lat"]) if p["lat"] is not None else None,
                casualties_best=p["casualties_best"],
                outcome_type=p["outcome_type"],
                location_name=p["location_name"],
            )

    bell_rows = await conn.fetch(
        """
        SELECT cb.*, p.slug AS polity_slug, p.name AS polity_name, p.polity_type, p.color_hex
        FROM conflict_belligerents cb
        JOIN polities p ON p.id = cb.polity_id
        WHERE cb.conflict_id = $1
        ORDER BY
            cb.side,
            CASE cb.role
                WHEN 'initiator' THEN 0
                WHEN 'defender' THEN 1
                WHEN 'belligerent' THEN 2
                WHEN 'ally' THEN 3
                WHEN 'proxy_backer' THEN 4
                ELSE 5
            END,
            p.name
        """,
        cid,
    )
    cmd_rows = await conn.fetch(
        """
        SELECT cc.side, cc.role, pe.id AS person_id, pe.name, pe.wikidata_qid, p.name AS polity_name
        FROM conflict_commanders cc
        JOIN persons pe ON pe.id = cc.person_id
        LEFT JOIN polities p ON p.id = cc.polity_id
        WHERE cc.conflict_id = $1
        ORDER BY cc.side, pe.name
        """,
        cid,
    )
    est_rows = await conn.fetch(
        """
        SELECT e.metric, e.value_low, e.value_best, e.value_high, e.citation_note, e.source_url,
               s.code AS source_code, s.name AS source_name
        FROM estimates_and_claims e
        JOIN sources s ON s.id = e.source_id
        WHERE e.conflict_id = $1
        ORDER BY e.metric, s.name
        """,
        cid,
    )
    child_rows = await conn.fetch(
        """
        WITH RECURSIVE subtree AS (
            SELECT
                c.id,
                c.parent_conflict_id,
                1 AS depth,
                ARRAY[c.id] AS path
            FROM conflicts c
            WHERE c.parent_conflict_id = $1
            UNION ALL
            SELECT
                ch.id,
                ch.parent_conflict_id,
                s.depth + 1,
                s.path || ch.id
            FROM subtree s
            JOIN conflicts ch ON ch.parent_conflict_id = s.id
            WHERE s.depth < 6
              AND NOT (ch.id = ANY(s.path))
        ),
        dedup AS (
            SELECT DISTINCT ON (id) id, parent_conflict_id, depth
            FROM subtree
            ORDER BY id, depth ASC
        )
        SELECT
            c.id, c.slug, c.name, c.granularity, c.start_year, c.end_year,
            ST_X(c.geom_point) AS lon, ST_Y(c.geom_point) AS lat,
            c.casualties_best, c.outcome_type, c.location_name,
            par.name AS parent_name,
            d.depth
        FROM dedup d
        JOIN conflicts c ON c.id = d.id
        LEFT JOIN conflicts par ON par.id = d.parent_conflict_id
        ORDER BY c.start_year ASC, c.start_month ASC NULLS LAST, c.start_day ASC NULLS LAST, d.depth ASC, c.name ASC
        """,
        cid,
    )
    inc_rows = await conn.fetch(
        """
        SELECT r.relation_type, r.notes, c.id, c.slug, c.name, c.granularity, c.start_year, c.end_year,
               ST_X(c.geom_point) AS lon, ST_Y(c.geom_point) AS lat, c.casualties_best, c.outcome_type, c.location_name
        FROM conflict_relations r
        JOIN conflicts c ON c.id = r.source_conflict_id
        WHERE r.target_conflict_id = $1
        ORDER BY c.start_year ASC
        """,
        cid,
    )
    out_rows = await conn.fetch(
        """
        SELECT r.relation_type, r.notes, c.id, c.slug, c.name, c.granularity, c.start_year, c.end_year,
               ST_X(c.geom_point) AS lon, ST_Y(c.geom_point) AS lat, c.casualties_best, c.outcome_type, c.location_name
        FROM conflict_relations r
        JOIN conflicts c ON c.id = r.target_conflict_id
        WHERE r.source_conflict_id = $1
        ORDER BY c.start_year ASC
        """,
        cid,
    )
    src_rows = await conn.fetch(
        """
        SELECT id::text, code, name, url, citation_bibtex, license, description
        FROM sources
        WHERE code = ANY($1::text[])
        ORDER BY name
        """,
        list(row["source_codes"] or []),
    )

    def to_ref(r: Any, with_rel: bool = False) -> ConflictRef:
        keys = set(r.keys())
        return ConflictRef(
            id=str(r["id"]),
            slug=r["slug"],
            name=r["name"],
            granularity=r["granularity"],
            start_year=r["start_year"],
            end_year=r["end_year"],
            relation_type=r["relation_type"] if with_rel else None,
            notes=r["notes"] if with_rel else None,
            lon=float(r["lon"]) if r["lon"] is not None else None,
            lat=float(r["lat"]) if r["lat"] is not None else None,
            casualties_best=r["casualties_best"],
            outcome_type=r["outcome_type"],
            location_name=r["location_name"],
            parent_name=r["parent_name"] if "parent_name" in keys else None,
            depth=int(r["depth"]) if "depth" in keys and r["depth"] is not None else 1,
        )

    return ConflictDossier(
        id=str(row["id"]),
        slug=row["slug"],
        name=row["name"],
        alt_names=list(row["alt_names"] or []),
        granularity=row["granularity"],
        parent=parent_ref,
        start_year=row["start_year"],
        start_month=row["start_month"],
        start_day=row["start_day"],
        start_precision=row["start_precision"],
        end_year=row["end_year"],
        end_month=row["end_month"],
        end_day=row["end_day"],
        end_precision=row["end_precision"],
        duration_days=row["duration_days"],
        era=row["era"],
        region=row["region"],
        modern_countries=list(row["modern_countries"] or []),
        conflict_types=list(row["conflict_types"] or []),
        drivers=list(row["drivers"] or []),
        geographic_scope=row["geographic_scope"],
        outcome_type=row["outcome_type"],
        outcome_summary=row["outcome_summary"],
        certainty_score=float(row["certainty_score"]),
        casualties_low=row["casualties_low"],
        casualties_best=row["casualties_best"],
        casualties_high=row["casualties_high"],
        military_deaths_best=row["military_deaths_best"],
        civilian_deaths_best=row["civilian_deaths_best"],
        wikidata_qid=row["wikidata_qid"],
        cow_war_num=row["cow_war_num"],
        ucdp_conflict_id=row["ucdp_conflict_id"],
        brecke_id=row["brecke_id"],
        wikipedia_url=row["wikipedia_url"],
        source_codes=list(row["source_codes"] or []),
        location_name=row["location_name"],
        lon=float(row["lon"]) if row["lon"] is not None else None,
        lat=float(row["lat"]) if row["lat"] is not None else None,
        theater_geojson=json.loads(row["theater_geojson_str"]) if row["theater_geojson_str"] else None,
        summary_md=row["summary_md"],
        casus_belli_md=row["casus_belli_md"],
        aftermath_md=row["aftermath_md"],
        belligerents=[
            BelligerentInfo(
                polity_id=str(b["polity_id"]),
                polity_slug=b["polity_slug"],
                polity_name=b["polity_name"],
                polity_type=b["polity_type"],
                side=b["side"],
                role=b["role"],
                joined_year=b["joined_year"],
                left_year=b["left_year"],
                side_outcome=b["side_outcome"],
                color_hex=b["color_hex"],
                notes=b["notes"],
            )
            for b in bell_rows
        ],
        commanders=[
            CommanderInfo(
                person_id=str(cm["person_id"]),
                name=cm["name"],
                side=cm["side"],
                role=cm["role"],
                polity_name=cm["polity_name"],
                wikidata_qid=cm["wikidata_qid"],
            )
            for cm in cmd_rows
        ],
        estimates=[
            EstimateClaimInfo(
                metric=e["metric"],
                value_low=e["value_low"],
                value_best=e["value_best"],
                value_high=e["value_high"],
                source_code=e["source_code"],
                source_name=e["source_name"],
                source_url=e["source_url"],
                citation_note=e["citation_note"],
            )
            for e in est_rows
        ],
        children=[to_ref(ch) for ch in child_rows],
        incoming_relations=[to_ref(ir, with_rel=True) for ir in inc_rows],
        outgoing_relations=[to_ref(orr, with_rel=True) for orr in out_rows],
        sources=[SourceRecord(**dict(s)) for s in src_rows],
    )


@router.get("/compare", response_model=list[ConflictDossier])
async def compare_conflicts(
    ids: str = Query(..., description="Comma-separated list of 2 to 6 conflict UUIDs or slugs"),
) -> list[ConflictDossier]:
    id_list = [x.strip() for x in ids.split(",") if x.strip()][:6]
    if not id_list:
        raise HTTPException(status_code=400, detail="Provide at least one conflict ID or slug")
    pool = get_pool()
    results: list[ConflictDossier] = []
    async with pool.acquire() as conn:
        for cid in id_list:
            results.append(await _fetch_dossier(conn, cid))
    return results


@router.get("/{identifier}", response_model=ConflictDossier)
async def get_conflict_dossier(identifier: str) -> ConflictDossier:
    pool = get_pool()
    async with pool.acquire() as conn:
        return await _fetch_dossier(conn, identifier)


@router.get("/{identifier}/causal-graph", response_model=CausalGraphResponse)
async def get_causal_graph(
    identifier: str,
    depth: int = Query(default=2, ge=1, le=4),
) -> CausalGraphResponse:
    """Recursive traversal of historical causal & parent-child relationships around a conflict."""
    pool = get_pool()
    is_uuid = False
    try:
        uuid.UUID(identifier)
        is_uuid = True
    except ValueError:
        is_uuid = False

    async with pool.acquire() as conn:
        center = await conn.fetchrow(
            f"SELECT id FROM conflicts WHERE {'id = $1::uuid' if is_uuid else 'slug = $1'}",
            identifier,
        )
        if not center:
            raise HTTPException(status_code=404, detail=f"Conflict '{identifier}' not found")
        center_id = center["id"]

        node_rows = await conn.fetch(
            """
            WITH RECURSIVE all_edges(a, b) AS (
                SELECT source_conflict_id, target_conflict_id FROM conflict_relations
                UNION
                SELECT target_conflict_id, source_conflict_id FROM conflict_relations
                UNION
                SELECT id, parent_conflict_id FROM conflicts WHERE parent_conflict_id IS NOT NULL
                UNION
                SELECT parent_conflict_id, id FROM conflicts WHERE parent_conflict_id IS NOT NULL AND granularity IN ('war', 'theater', 'campaign')
            ),
            graph_nodes(id, lvl) AS (
                SELECT $1::uuid, 0
                UNION
                SELECT e.b, g.lvl + 1
                FROM graph_nodes g
                JOIN all_edges e ON e.a = g.id
                WHERE g.lvl < $2
            ),
            uniq_ids AS (
                SELECT DISTINCT id FROM graph_nodes LIMIT 80
            )
            SELECT
                c.id::text AS id,
                c.slug,
                c.name,
                c.granularity,
                c.start_year,
                c.end_year,
                c.era,
                c.region,
                c.casualties_best,
                COALESCE(c.conflict_types[1], 'other') AS primary_type,
                (c.id = $1::uuid) AS is_center
            FROM uniq_ids u
            JOIN conflicts c ON c.id = u.id
            ORDER BY c.start_year ASC
            """,
            center_id,
            depth,
        )

        node_ids = [uuid.UUID(r["id"]) for r in node_rows]
        rel_rows = await conn.fetch(
            """
            SELECT source_conflict_id::text AS source, target_conflict_id::text AS target, relation_type, notes
            FROM conflict_relations
            WHERE source_conflict_id = ANY($1::uuid[]) AND target_conflict_id = ANY($1::uuid[])
            """,
            node_ids,
        )
        parent_edges = await conn.fetch(
            """
            SELECT parent_conflict_id::text AS source, id::text AS target
            FROM conflicts
            WHERE id = ANY($1::uuid[]) AND parent_conflict_id = ANY($1::uuid[])
            """,
            node_ids,
        )

    edges = [
        CausalGraphEdge(
            source=r["source"],
            target=r["target"],
            relation_type=r["relation_type"],
            notes=r["notes"],
        )
        for r in rel_rows
    ]
    existing_pairs = {(e.source, e.target, e.relation_type) for e in edges}
    for pe in parent_edges:
        key = (pe["source"], pe["target"], "part_of")
        if key not in existing_pairs:
            edges.append(
                CausalGraphEdge(source=pe["source"], target=pe["target"], relation_type="part_of", notes=None)
            )

    return CausalGraphResponse(
        center_id=str(center_id),
        nodes=[CausalGraphNode(**dict(r)) for r in node_rows],
        edges=edges,
    )

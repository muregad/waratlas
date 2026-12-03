from __future__ import annotations

from fastapi import APIRouter, Depends

from app.db import get_pool
from app.routers.conflicts import MAP_SELECT_SQL, _row_to_map_item
from app.schemas import AnalyticsSummaryResponse, SourceRecord
from app.services.filters import ConflictFilters, build_where_clause, get_conflict_filters

router = APIRouter(prefix="/api/v1", tags=["analytics & sources"])


@router.get("/analytics/summary", response_model=AnalyticsSummaryResponse)
async def get_analytics_summary(
    filters: ConflictFilters = Depends(get_conflict_filters),
) -> AnalyticsSummaryResponse:
    """Live research analytics synchronized with active filters & viewport/polygon selection."""
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c")

    async with pool.acquire() as conn:
        totals = await conn.fetchrow(
            f"""
            SELECT
                COUNT(*) AS total_conflicts,
                COUNT(*) FILTER (WHERE c.parent_conflict_id IS NULL AND c.granularity = 'war') AS top_level_wars,
                COUNT(*) FILTER (WHERE c.granularity <> 'war' OR c.parent_conflict_id IS NOT NULL) AS battles_and_campaigns,
                COALESCE(SUM(c.casualties_low) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS cas_low,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS cas_best,
                COALESCE(SUM(c.casualties_high) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS cas_high,
                COALESCE(AVG(GREATEST(c.end_year - c.start_year, 0)), 0)::float AS avg_duration,
                COALESCE(AVG(c.certainty_score), 0)::float AS avg_certainty
            FROM conflicts c
            WHERE {where_sql}
            """,
            *params,
        )

        by_era = await conn.fetch(
            f"""
            SELECT
                c.era,
                COUNT(*) AS count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS casualties
            FROM conflicts c
            WHERE {where_sql}
            GROUP BY c.era
            ORDER BY MIN(c.start_year) ASC
            """,
            *params,
        )

        by_region = await conn.fetch(
            f"""
            SELECT
                c.region,
                COUNT(*) AS count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS casualties
            FROM conflicts c
            WHERE {where_sql}
            GROUP BY c.region
            ORDER BY count DESC
            """,
            *params,
        )

        by_type = await conn.fetch(
            f"""
            SELECT
                t AS conflict_type,
                COUNT(*) AS count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS casualties
            FROM conflicts c, unnest(c.conflict_types) AS t
            WHERE {where_sql}
            GROUP BY t
            ORDER BY count DESC
            """,
            *params,
        )

        by_century = await conn.fetch(
            f"""
            SELECT
                (FLOOR(c.start_year / 100.0) * 100)::int AS century_start,
                COUNT(*) AS count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS casualties
            FROM conflicts c
            WHERE {where_sql}
            GROUP BY 1
            ORDER BY 1 ASC
            """,
            *params,
        )

        top_bell = await conn.fetch(
            f"""
            SELECT
                p.id::text AS id,
                p.slug,
                p.name,
                p.polity_type,
                COUNT(DISTINCT c.id) AS count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS casualties
            FROM conflicts c
            JOIN conflict_belligerents cb ON cb.conflict_id = c.id
            JOIN polities p ON p.id = cb.polity_id
            WHERE {where_sql}
            GROUP BY p.id, p.slug, p.name, p.polity_type
            ORDER BY count DESC, casualties DESC
            LIMIT 15
            """,
            *params,
        )

        deadliest = await conn.fetch(
            f"""
            {MAP_SELECT_SQL}
            WHERE {where_sql} AND c.parent_conflict_id IS NULL
            ORDER BY c.casualties_best DESC NULLS LAST
            LIMIT 10
            """,
            *params,
        )

    return AnalyticsSummaryResponse(
        total_conflicts=int(totals["total_conflicts"] or 0),
        top_level_wars=int(totals["top_level_wars"] or 0),
        battles_and_campaigns=int(totals["battles_and_campaigns"] or 0),
        total_casualties_low=int(totals["cas_low"] or 0),
        total_casualties_best=int(totals["cas_best"] or 0),
        total_casualties_high=int(totals["cas_high"] or 0),
        avg_duration_years=round(float(totals["avg_duration"] or 0.0), 2),
        avg_certainty=round(float(totals["avg_certainty"] or 0.0), 3),
        by_era=[{"era": r["era"], "count": int(r["count"]), "casualties": int(r["casualties"])} for r in by_era],
        by_region=[{"region": r["region"], "count": int(r["count"]), "casualties": int(r["casualties"])} for r in by_region],
        by_conflict_type=[
            {"conflict_type": r["conflict_type"], "count": int(r["count"]), "casualties": int(r["casualties"])}
            for r in by_type
        ],
        by_century=[
            {"century_start": int(r["century_start"]), "count": int(r["count"]), "casualties": int(r["casualties"])}
            for r in by_century
        ],
        top_belligerents=[
            {
                "id": r["id"],
                "slug": r["slug"],
                "name": r["name"],
                "polity_type": r["polity_type"],
                "count": int(r["count"]),
                "casualties": int(r["casualties"]),
            }
            for r in top_bell
        ],
        deadliest_conflicts=[_row_to_map_item(r) for r in deadliest],
    )


@router.get("/sources", response_model=list[SourceRecord])
async def list_sources() -> list[SourceRecord]:
    pool = get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT id::text, code, name, url, citation_bibtex, license, description FROM sources ORDER BY name"
        )
    return [SourceRecord(**dict(r)) for r in rows]

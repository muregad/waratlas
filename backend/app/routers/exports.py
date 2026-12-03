from __future__ import annotations

from dataclasses import asdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.db import get_pool
from app.schemas import ExportFormat
from app.services.export import rows_to_csv, rows_to_geojson, rows_to_json, rows_to_parquet
from app.services.filters import ConflictFilters, build_where_clause, get_conflict_filters

router = APIRouter(prefix="/api/v1/exports", tags=["exports"])


@router.get("")
async def export_conflicts(
    format: ExportFormat = Query(default="csv"),
    filters: ConflictFilters = Depends(get_conflict_filters),
    limit: int = Query(default=25000, ge=1, le=50000),
) -> Response:
    """Download the exact filtered conflict dataset with full provenance metadata."""
    pool = get_pool()
    where_sql, params = build_where_clause(filters, alias="c")
    p_lim = f"${len(params) + 1}"

    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"""
            SELECT
                c.id::text AS id,
                c.slug,
                c.name,
                c.granularity,
                c.start_year,
                c.end_year,
                c.start_precision,
                c.end_precision,
                c.era,
                c.region,
                c.location_name,
                c.modern_countries,
                c.conflict_types,
                c.drivers,
                c.geographic_scope,
                c.outcome_type,
                c.certainty_score,
                c.casualties_low,
                c.casualties_best,
                c.casualties_high,
                c.military_deaths_best,
                c.civilian_deaths_best,
                c.wikidata_qid,
                c.cow_war_num,
                c.ucdp_conflict_id,
                c.brecke_id,
                c.wikipedia_url,
                c.source_codes,
                ST_X(c.geom_point) AS lon,
                ST_Y(c.geom_point) AS lat,
                COALESCE(
                    (
                        SELECT array_agg(DISTINCT p.name)
                        FROM conflict_belligerents cb
                        JOIN polities p ON p.id = cb.polity_id
                        WHERE cb.conflict_id = c.id
                    ),
                    '{{}}'::text[]
                ) AS belligerents
            FROM conflicts c
            WHERE {where_sql}
            ORDER BY c.start_year ASC, c.name ASC
            LIMIT {p_lim}
            """,
            *params,
            limit,
        )
        sources = await conn.fetch("SELECT code, name, url, citation_bibtex, license FROM sources ORDER BY code")

    dict_rows = [dict(r) for r in rows]
    metadata = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "record_count": len(dict_rows),
        "filters": asdict(filters),
        "sources": [dict(s) for s in sources],
    }

    if format == "csv":
        return Response(
            content=rows_to_csv(dict_rows),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="waratlas_export.csv"'},
        )
    if format == "geojson":
        return Response(
            content=rows_to_geojson(dict_rows, metadata),
            media_type="application/geo+json; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="waratlas_export.geojson"'},
        )
    if format == "parquet":
        return Response(
            content=rows_to_parquet(dict_rows),
            media_type="application/vnd.apache.parquet",
            headers={"Content-Disposition": 'attachment; filename="waratlas_export.parquet"'},
        )
    return Response(
        content=rows_to_json(dict_rows, metadata),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="waratlas_export.json"'},
    )

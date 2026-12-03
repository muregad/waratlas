from __future__ import annotations

import uuid
from fastapi import APIRouter, HTTPException, Query

from app.config import settings
from app.db import get_pool
from app.routers.conflicts import MAP_SELECT_SQL, _row_to_map_item
from app.schemas import BorderSnapshotsResponse, PolityDossier, PolityFacetBucket, PolityListItem

router = APIRouter(prefix="/api/v1", tags=["polities & borders"])


@router.get("/polities", response_model=list[PolityListItem])
async def list_polities(
    q: str | None = Query(default=None),
    polity_type: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> list[PolityListItem]:
    pool = get_pool()
    clauses = ["TRUE"]
    params: list[object] = []

    if q and q.strip():
        params.append(f"%{q.strip()}%")
        clauses.append(f"(p.name ILIKE ${len(params)} OR EXISTS (SELECT 1 FROM unnest(p.alt_names) a WHERE a ILIKE ${len(params)}))")
    if polity_type and polity_type.strip():
        params.append(polity_type.strip())
        clauses.append(f"p.polity_type = ${len(params)}")

    params.append(limit)
    p_lim = f"${len(params)}"

    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"""
            SELECT
                p.id::text AS id,
                p.slug,
                p.name,
                p.polity_type,
                p.start_year,
                p.end_year,
                p.cow_code,
                p.wikidata_qid,
                p.color_hex,
                COUNT(DISTINCT cb.conflict_id) AS conflict_count,
                COALESCE(SUM(c.casualties_best) FILTER (WHERE c.parent_conflict_id IS NULL), 0)::bigint AS total_casualties
            FROM polities p
            LEFT JOIN conflict_belligerents cb ON cb.polity_id = p.id
            LEFT JOIN conflicts c ON c.id = cb.conflict_id
            WHERE {' AND '.join(clauses)}
            GROUP BY p.id
            ORDER BY conflict_count DESC, p.name ASC
            LIMIT {p_lim}
            """,
            *params,
        )

    return [PolityListItem(**dict(r)) for r in rows]


@router.get("/polities/{identifier}", response_model=PolityDossier)
async def get_polity_dossier(identifier: str) -> PolityDossier:
    pool = get_pool()
    is_uuid = False
    try:
        uuid.UUID(identifier)
        is_uuid = True
    except ValueError:
        is_uuid = False

    async with pool.acquire() as conn:
        p = await conn.fetchrow(
            f"SELECT * FROM polities WHERE {'id = $1::uuid' if is_uuid else 'slug = $1'}",
            identifier,
        )
        if not p:
            raise HTTPException(status_code=404, detail=f"Polity '{identifier}' not found")

        pid = p["id"]
        stats = await conn.fetchrow(
            """
            SELECT
                COUNT(DISTINCT conflict_id) AS conflict_count,
                COUNT(*) FILTER (WHERE side_outcome = 'victory') AS victories,
                COUNT(*) FILTER (WHERE side_outcome = 'defeat') AS defeats
            FROM conflict_belligerents
            WHERE polity_id = $1
            """,
            pid,
        )
        conflict_rows = await conn.fetch(
            f"""
            {MAP_SELECT_SQL}
            WHERE c.id IN (SELECT conflict_id FROM conflict_belligerents WHERE polity_id = $1)
            ORDER BY c.start_year ASC
            LIMIT 250
            """,
            pid,
        )
        allies = await conn.fetch(
            """
            SELECT p2.id::text AS id, p2.slug, p2.name, p2.polity_type, COUNT(DISTINCT cb1.conflict_id) AS count
            FROM conflict_belligerents cb1
            JOIN conflict_belligerents cb2
              ON cb1.conflict_id = cb2.conflict_id AND cb1.side = cb2.side AND cb1.polity_id <> cb2.polity_id
            JOIN polities p2 ON p2.id = cb2.polity_id
            WHERE cb1.polity_id = $1
            GROUP BY p2.id, p2.slug, p2.name, p2.polity_type
            ORDER BY count DESC
            LIMIT 10
            """,
            pid,
        )
        adversaries = await conn.fetch(
            """
            SELECT p2.id::text AS id, p2.slug, p2.name, p2.polity_type, COUNT(DISTINCT cb1.conflict_id) AS count
            FROM conflict_belligerents cb1
            JOIN conflict_belligerents cb2
              ON cb1.conflict_id = cb2.conflict_id AND cb1.side <> cb2.side AND cb1.polity_id <> cb2.polity_id
            JOIN polities p2 ON p2.id = cb2.polity_id
            WHERE cb1.polity_id = $1
            GROUP BY p2.id, p2.slug, p2.name, p2.polity_type
            ORDER BY count DESC
            LIMIT 10
            """,
            pid,
        )

    return PolityDossier(
        id=str(p["id"]),
        slug=p["slug"],
        name=p["name"],
        alt_names=list(p["alt_names"] or []),
        polity_type=p["polity_type"],
        start_year=p["start_year"],
        end_year=p["end_year"],
        cow_code=p["cow_code"],
        wikidata_qid=p["wikidata_qid"],
        modern_iso_regions=list(p["modern_iso_regions"] or []),
        color_hex=p["color_hex"],
        summary=p["summary"],
        conflict_count=int(stats["conflict_count"] or 0),
        victories=int(stats["victories"] or 0),
        defeats=int(stats["defeats"] or 0),
        conflicts=[_row_to_map_item(r) for r in conflict_rows],
        top_allies=[PolityFacetBucket(**dict(a)) for a in allies],
        top_adversaries=[PolityFacetBucket(**dict(a)) for a in adversaries],
    )


@router.get("/borders/snapshots", response_model=BorderSnapshotsResponse)
async def list_border_snapshots() -> BorderSnapshotsResponse:
    pool = get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT DISTINCT snapshot_year FROM historical_borders ORDER BY snapshot_year ASC"
        )
    return BorderSnapshotsResponse(
        snapshots=[int(r["snapshot_year"]) for r in rows],
        martin_tile_template=f"{settings.martin_url}/mvt_historical_borders/{{z}}/{{x}}/{{y}}?year={{year}}",
    )

from __future__ import annotations

import hashlib
import json
from typing import Any

import psycopg
from rich.console import Console

from etl.models import compute_duration_days, slugify
from etl.polities_norm import POLITY_CATALOG, normalize_polity_name
from etl.resolve import ResolvedDataset

console = Console()

SOURCES_CATALOG = [
    (
        "wikidata",
        "Wikidata & Wikipedia Knowledge Graph",
        "https://www.wikidata.org/",
        "@misc{wikidata2026, title={Wikidata Historical Armed Conflicts & Battles}, url={https://www.wikidata.org/}}",
        "CC0 1.0",
        "Structured multilingual knowledge graph covering recorded wars, campaigns, sieges, and battles from Antiquity (~3000 BCE) through the present.",
    ),
    (
        "cow",
        "Correlates of War Project (COW v4.0 / v4.1)",
        "https://correlatesofwar.org/",
        "@book{sarkees2010resort, title={Resort to War: 1816-2007}, author={Sarkees, Meredith Reid and Wayman, Frank Whelon}, year={2010}, publisher={CQ Press}}",
        "Academic / Open Research",
        "Quantitative war dataset (1816–2007) covering Inter-state, Intra-state, and Extra-state wars with state and non-state combatant fatalities.",
    ),
    (
        "ucdp",
        "UCDP/PRIO Armed Conflict & Battle-Related Deaths (v24.1)",
        "https://ucdp.uu.se/",
        "@article{gleditsch2002armed, title={Armed Conflict 1946-2001: A New Dataset}, author={Gleditsch, Nils Petter and Wallensteen, Peter and Eriksson, Mikael and Sollenberg, Margareta and Strand, H{\\aa}vard}, journal={Journal of Peace Research}, year={2002}}",
        "CC BY 4.0",
        "Uppsala Conflict Data Program & PRIO Armed Conflict Dataset (1946–2023) paired with empirical UCDP Battle-Related Deaths (low/best/high).",
    ),
    (
        "brecke",
        "Peter Brecke Conflict Catalog (1400–2000 CE)",
        "https://brecke.inta.gatech.edu/research/conflict-catalog/",
        "@unpublished{brecke1999violent, title={Violent Conflicts 1400 A.D. to the Present in Different Regions of the World}, author={Brecke, Peter}, year={1999}, note={Georgia Institute of Technology}}",
        "Academic / Open Research",
        "Long-run quantitative catalog of violent political conflicts (1400–2000 CE) recording total and military fatalities across 12 global regions.",
    ),
    (
        "curated",
        "WarAtlas Historiographical Backbone (Clodfelter / White Synthesis)",
        "https://en.wikipedia.org/wiki/List_of_wars_by_death_toll",
        "@book{clodfelter2017warfare, title={Warfare and Armed Conflicts: A Statistical Encyclopedia of Casualty and Other Figures, 1492-2015}, author={Clodfelter, Micheal}, year={2017}, publisher={McFarland}}",
        "CC BY-SA 4.0",
        "Curated multi-theater footprints, causal chains, and cross-checked fatality ranges for landmark historical conflicts across all eras.",
    ),
    (
        "historical_basemaps",
        "Historical Basemaps (aourednik / OpenHistoricalMap Synthesis)",
        "https://github.com/aourednik/historical-basemaps",
        "@misc{ourednik_historical_basemaps, title={Historical Basemaps}, author={Ourednik, Andre}, url={https://github.com/aourednik/historical-basemaps}}",
        "GPL-3.0 / Open GeoData",
        "Time-sliced historical world political borders spanning 2000 BCE through 2010 CE.",
    ),
]

POLITY_COLORS = [
    "#3B82F6", "#EF4444", "#10B981", "#F59E0B", "#8B5CF6",
    "#EC4899", "#06B6D4", "#84CC16", "#F97316", "#6366F1",
]


def _polity_color(name: str) -> str:
    h = int(hashlib.md5(name.encode("utf-8")).hexdigest()[:8], 16)
    return POLITY_COLORS[h % len(POLITY_COLORS)]


def load_to_postgis(
    db_url: str,
    dataset: ResolvedDataset,
    border_records: list[dict[str, Any]] | None = None,
    clean_reset: bool = False,
) -> None:
    """Idempotently load sources, polities (with regime lineage), persons, conflicts, relations, estimates, and borders."""
    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            if clean_reset and dataset.conflicts:
                console.log("[cyan]Resetting conflict, polity, person, estimate & audit tables for clean canonical load...[/]")
                cur.execute("TRUNCATE TABLE conflicts, polities, persons RESTART IDENTITY CASCADE")

            # 1. Upsert provenance sources
            source_id_map: dict[str, str] = {}
            for code, name, url, bibtex, lic, desc in SOURCES_CATALOG:
                cur.execute(
                    """
                    INSERT INTO sources (code, name, url, citation_bibtex, license, description)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (code) DO UPDATE SET
                        name = EXCLUDED.name,
                        url = EXCLUDED.url,
                        citation_bibtex = EXCLUDED.citation_bibtex,
                        license = EXCLUDED.license,
                        description = EXCLUDED.description
                    RETURNING id::text
                    """,
                    (code, name, url, bibtex, lic, desc),
                )
                source_id_map[code] = cur.fetchone()[0]

            # 2. Upsert conflicts (pass 1: core attributes + geometries)
            if dataset.conflicts:
                console.log(f"[cyan]Upserting {len(dataset.conflicts):,} canonical conflicts into PostGIS...[/]")
            slug_to_uuid: dict[str, str] = {}
            qid_to_uuid: dict[str, str] = {}

            seen_qids: set[str] = set()
            for c in dataset.conflicts:
                src_codes = dataset.source_codes_by_slug.get(c.slug or "", [c.source_code])
                theater_json = json.dumps(c.theater_geojson) if c.theater_geojson else None
                dur_days = c.duration_days
                if dur_days is None:
                    dur_days = compute_duration_days(
                        c.start_year, c.start_month, c.start_day,
                        c.end_year, c.end_month, c.end_day,
                    )
                safe_qid = c.wikidata_qid if (c.wikidata_qid and c.wikidata_qid not in seen_qids) else None
                if safe_qid:
                    seen_qids.add(safe_qid)

                cur.execute(
                    """
                    INSERT INTO conflicts (
                        slug, name, alt_names, granularity,
                        start_year, start_month, start_day, start_precision,
                        end_year, end_month, end_day, end_precision,
                        duration_days, era, region, modern_countries,
                        conflict_types, drivers, geographic_scope,
                        outcome_type, outcome_summary, certainty_score,
                        casualties_low, casualties_best, casualties_high,
                        military_deaths_best, civilian_deaths_best,
                        wikidata_qid, cow_war_num, ucdp_conflict_id, brecke_id,
                        wikipedia_url, source_codes, location_name,
                        summary_md, casus_belli_md, aftermath_md,
                        geom_point, geom_theater
                    )
                    VALUES (
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        CASE WHEN %s::double precision IS NOT NULL AND %s::double precision IS NOT NULL
                             THEN ST_SetSRID(ST_MakePoint(%s::double precision, %s::double precision), 4326)
                             ELSE NULL END,
                        CASE WHEN %s::text IS NOT NULL
                             THEN ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(%s::text), 4326)), 3))
                             ELSE NULL END
                    )
                    ON CONFLICT (slug) DO UPDATE SET
                        name = EXCLUDED.name,
                        alt_names = EXCLUDED.alt_names,
                        granularity = EXCLUDED.granularity,
                        start_year = EXCLUDED.start_year,
                        start_month = EXCLUDED.start_month,
                        start_day = EXCLUDED.start_day,
                        start_precision = EXCLUDED.start_precision,
                        end_year = EXCLUDED.end_year,
                        end_month = EXCLUDED.end_month,
                        end_day = EXCLUDED.end_day,
                        end_precision = EXCLUDED.end_precision,
                        duration_days = EXCLUDED.duration_days,
                        era = EXCLUDED.era,
                        region = EXCLUDED.region,
                        modern_countries = EXCLUDED.modern_countries,
                        conflict_types = EXCLUDED.conflict_types,
                        drivers = EXCLUDED.drivers,
                        geographic_scope = EXCLUDED.geographic_scope,
                        outcome_type = EXCLUDED.outcome_type,
                        outcome_summary = COALESCE(EXCLUDED.outcome_summary, conflicts.outcome_summary),
                        certainty_score = EXCLUDED.certainty_score,
                        casualties_low = COALESCE(EXCLUDED.casualties_low, conflicts.casualties_low),
                        casualties_best = COALESCE(EXCLUDED.casualties_best, conflicts.casualties_best),
                        casualties_high = COALESCE(EXCLUDED.casualties_high, conflicts.casualties_high),
                        military_deaths_best = COALESCE(EXCLUDED.military_deaths_best, conflicts.military_deaths_best),
                        civilian_deaths_best = COALESCE(EXCLUDED.civilian_deaths_best, conflicts.civilian_deaths_best),
                        cow_war_num = COALESCE(EXCLUDED.cow_war_num, conflicts.cow_war_num),
                        ucdp_conflict_id = COALESCE(EXCLUDED.ucdp_conflict_id, conflicts.ucdp_conflict_id),
                        brecke_id = COALESCE(EXCLUDED.brecke_id, conflicts.brecke_id),
                        wikipedia_url = COALESCE(EXCLUDED.wikipedia_url, conflicts.wikipedia_url),
                        source_codes = EXCLUDED.source_codes,
                        location_name = COALESCE(EXCLUDED.location_name, conflicts.location_name),
                        summary_md = COALESCE(EXCLUDED.summary_md, conflicts.summary_md),
                        casus_belli_md = COALESCE(EXCLUDED.casus_belli_md, conflicts.casus_belli_md),
                        aftermath_md = COALESCE(EXCLUDED.aftermath_md, conflicts.aftermath_md),
                        geom_point = COALESCE(EXCLUDED.geom_point, conflicts.geom_point),
                        geom_theater = COALESCE(EXCLUDED.geom_theater, conflicts.geom_theater)
                    RETURNING id::text
                    """,
                    (
                        c.slug, c.name, c.alt_names, c.granularity,
                        c.start_year, c.start_month, c.start_day, c.start_precision,
                        c.end_year, c.end_month, c.end_day, c.end_precision,
                        dur_days, c.era or "Unknown", c.region or "Global", c.modern_countries,
                        c.conflict_types, c.drivers, c.geographic_scope,
                        c.outcome_type, c.outcome_summary, c.certainty_score,
                        c.casualties_low, c.casualties_best, c.casualties_high,
                        c.military_deaths_best, c.civilian_deaths_best,
                        safe_qid, c.cow_war_num, c.ucdp_conflict_id, c.brecke_id,
                        c.wikipedia_url, src_codes, c.location_name,
                        c.summary_md, c.casus_belli_md, c.aftermath_md,
                        c.lon, c.lat, c.lon, c.lat,
                        theater_json, theater_json,
                    ),
                )
                cid = cur.fetchone()[0]
                slug_to_uuid[c.slug or ""] = cid
                if c.wikidata_qid:
                    qid_to_uuid[c.wikidata_qid] = cid

            # 3. Link parent-child hierarchies (War -> Campaign/Theater -> Battle)
            linked_parents = 0
            for c in dataset.conflicts:
                cid = slug_to_uuid.get(c.slug or "")
                parent_id = None
                if c.parent_slug and c.parent_slug in slug_to_uuid:
                    parent_id = slug_to_uuid[c.parent_slug]
                elif c.parent_wikidata_qid and c.parent_wikidata_qid in qid_to_uuid:
                    parent_id = qid_to_uuid[c.parent_wikidata_qid]
                if cid and parent_id and parent_id != cid:
                    cur.execute(
                        "UPDATE conflicts SET parent_conflict_id = %s::uuid WHERE id = %s::uuid",
                        (parent_id, cid),
                    )
                    linked_parents += 1
            if dataset.conflicts:
                console.log(f"[green]Linked {linked_parents:,} child battles/campaigns to parent wars[/]")

            # 4. Upsert Polities (with POLITY_CATALOG metadata & lineage), Belligerents, Commanders, Estimates, Relations
            polity_cache: dict[str, str] = {}
            person_cache: dict[str, str] = {}
            seen_polity_qids: set[str] = set()

            def get_or_create_polity(
                name: str,
                ptype: str,
                cow_code: int | None,
                qid: str | None,
                color: str | None,
                sy: int | None = None,
                ey: int | None = None,
            ) -> str:
                cat = POLITY_CATALOG.get(name)
                if cat:
                    ptype = cat.polity_type
                    cow_code = cow_code or cat.cow_code
                    qid = cat.wikidata_qid or qid
                    sy = cat.start_year if cat.start_year is not None else sy
                    ey = cat.end_year if cat.end_year is not None else ey

                pslug = slugify(name)
                if pslug in polity_cache:
                    return polity_cache[pslug]
                if qid:
                    cur.execute("SELECT id::text FROM polities WHERE wikidata_qid = %s LIMIT 1", (qid,))
                    ex_q = cur.fetchone()
                    if ex_q:
                        polity_cache[pslug] = ex_q[0]
                        return ex_q[0]
                safe_pqid = qid if (qid and qid not in seen_polity_qids) else None
                if safe_pqid:
                    seen_polity_qids.add(safe_pqid)
                cur.execute(
                    """
                    INSERT INTO polities (slug, name, polity_type, start_year, end_year, cow_code, wikidata_qid, color_hex)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (slug) DO UPDATE SET
                        start_year = COALESCE(polities.start_year, EXCLUDED.start_year),
                        end_year = COALESCE(polities.end_year, EXCLUDED.end_year),
                        cow_code = COALESCE(polities.cow_code, EXCLUDED.cow_code),
                        wikidata_qid = COALESCE(polities.wikidata_qid, EXCLUDED.wikidata_qid)
                    RETURNING id::text
                    """,
                    (pslug, name, ptype, sy, ey, cow_code, safe_pqid, color or _polity_color(name)),
                )
                pid = cur.fetchone()[0]
                polity_cache[pslug] = pid
                return pid

            def get_or_create_person(name: str, qid: str | None) -> str:
                key = name.lower().strip()
                if key in person_cache:
                    return person_cache[key]
                if qid:
                    cur.execute("SELECT id::text FROM persons WHERE wikidata_qid = %s LIMIT 1", (qid,))
                    ex_q = cur.fetchone()
                    if ex_q:
                        person_cache[key] = ex_q[0]
                        return ex_q[0]
                cur.execute("SELECT id::text FROM persons WHERE lower(name) = %s LIMIT 1", (key,))
                existing = cur.fetchone()
                if existing:
                    person_cache[key] = existing[0]
                    return existing[0]
                cur.execute(
                    "INSERT INTO persons (name, wikidata_qid) VALUES (%s, %s) ON CONFLICT (wikidata_qid) DO UPDATE SET name = EXCLUDED.name RETURNING id::text",
                    (name, qid),
                )
                peid = cur.fetchone()[0]
                person_cache[key] = peid
                return peid

            for c in dataset.conflicts:
                cid = slug_to_uuid.get(c.slug or "")
                if not cid:
                    continue

                for b in c.belligerents:
                    pid = get_or_create_polity(
                        b.polity_name, b.polity_type, b.cow_code, b.wikidata_qid, b.color_hex, b.start_year, b.end_year
                    )
                    cur.execute(
                        """
                        INSERT INTO conflict_belligerents (conflict_id, polity_id, side, role, joined_year, left_year, side_outcome, notes)
                        VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (conflict_id, polity_id, side) DO UPDATE SET
                            role = EXCLUDED.role,
                            side_outcome = CASE WHEN EXCLUDED.side_outcome <> 'unknown' THEN EXCLUDED.side_outcome ELSE conflict_belligerents.side_outcome END
                        """,
                        (cid, pid, b.side, b.role, b.joined_year, b.left_year, b.side_outcome, b.notes),
                    )

                for cm in c.commanders:
                    peid = get_or_create_person(cm.name, cm.wikidata_qid)
                    pid = polity_cache.get(slugify(cm.polity_name)) if cm.polity_name else None
                    cur.execute(
                        """
                        INSERT INTO conflict_commanders (conflict_id, person_id, polity_id, side, role)
                        VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s)
                        ON CONFLICT (conflict_id, person_id) DO NOTHING
                        """,
                        (cid, peid, pid, cm.side, cm.role),
                    )

                for est in c.estimates:
                    sid = source_id_map.get(est.source_code)
                    if not sid:
                        continue
                    cur.execute(
                        """
                        INSERT INTO estimates_and_claims (conflict_id, source_id, metric, value_low, value_best, value_high, citation_note, source_url)
                        VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (conflict_id, source_id, metric) DO UPDATE SET
                            value_low = COALESCE(EXCLUDED.value_low, estimates_and_claims.value_low),
                            value_best = COALESCE(EXCLUDED.value_best, estimates_and_claims.value_best),
                            value_high = COALESCE(EXCLUDED.value_high, estimates_and_claims.value_high),
                            citation_note = COALESCE(EXCLUDED.citation_note, estimates_and_claims.citation_note)
                        """,
                        (cid, sid, est.metric, est.value_low, est.value_best, est.value_high, est.citation_note, est.source_url),
                    )

                for rel in c.relations:
                    target_id = None
                    if rel.target_slug and rel.target_slug in slug_to_uuid:
                        target_id = slug_to_uuid[rel.target_slug]
                    elif rel.target_wikidata_qid and rel.target_wikidata_qid in qid_to_uuid:
                        target_id = qid_to_uuid[rel.target_wikidata_qid]
                    rel_src = source_id_map.get("wikidata") if rel.target_wikidata_qid else source_id_map.get("curated")
                    if target_id and target_id != cid:
                        cur.execute(
                            """
                            INSERT INTO conflict_relations (source_conflict_id, target_conflict_id, relation_type, notes, source_id)
                            VALUES (%s::uuid, %s::uuid, %s, %s, %s::uuid)
                            ON CONFLICT (source_conflict_id, target_conflict_id, relation_type) DO UPDATE SET
                                notes = COALESCE(EXCLUDED.notes, conflict_relations.notes)
                            """,
                            (cid, target_id, rel.relation_type, rel.notes, rel_src),
                        )

            # Link historical regime succession chains (parent_polity_id) across POLITY_CATALOG
            linked_lineage = 0
            for pname, pmeta in POLITY_CATALOG.items():
                if not pmeta.predecessor:
                    continue
                child_pid = polity_cache.get(slugify(pname))
                pred_pid = polity_cache.get(slugify(pmeta.predecessor))
                if child_pid and pred_pid and child_pid != pred_pid:
                    cur.execute(
                        "UPDATE polities SET parent_polity_id = %s::uuid WHERE id = %s::uuid",
                        (pred_pid, child_pid),
                    )
                    linked_lineage += 1
            if linked_lineage:
                console.log(f"[green]Linked {linked_lineage:,} historical regime-succession lineages (parent_polity_id)[/]")

            # Populate structured polity biographical summaries across all polities
            cur.execute("""
                WITH stats AS (
                    SELECT
                        p.id,
                        COUNT(DISTINCT cb.conflict_id) AS c_cnt,
                        MIN(c.start_year) AS first_yr,
                        MAX(c.end_year) AS last_yr,
                        par.name AS pred_name
                    FROM polities p
                    LEFT JOIN conflict_belligerents cb ON cb.polity_id = p.id
                    LEFT JOIN conflicts c ON c.id = cb.conflict_id
                    LEFT JOIN polities par ON par.id = p.parent_polity_id
                    GROUP BY p.id, par.name
                )
                UPDATE polities p
                SET summary = CONCAT(
                    p.name, ' — historical ', p.polity_type, ' actor',
                    CASE
                        WHEN p.start_year IS NOT NULL AND p.end_year IS NOT NULL THEN CONCAT(' (', p.start_year, '–', p.end_year, ')')
                        WHEN p.start_year IS NOT NULL THEN CONCAT(' (est. ', p.start_year, ')')
                        ELSE ''
                    END,
                    CASE WHEN s.pred_name IS NOT NULL THEN CONCAT(', succeeding ', s.pred_name) ELSE '' END,
                    '. Documented across ', s.c_cnt, ' recorded conflict(s)',
                    CASE WHEN s.first_yr IS NOT NULL THEN CONCAT(' spanning ', s.first_yr, ' to ', s.last_yr, '.') ELSE '.' END
                )
                FROM stats s
                WHERE p.id = s.id AND p.summary IS NULL
            """)

            # 5. Entity Resolution Audit Log
            for entry in dataset.audit_entries:
                cid = slug_to_uuid.get(entry.canonical_slug)
                if not cid:
                    continue
                cur.execute(
                    """
                    INSERT INTO entity_resolution_log (source_code, source_record_id, conflict_id, match_method, match_score)
                    VALUES (%s, %s, %s::uuid, %s, %s)
                    ON CONFLICT (source_code, source_record_id) DO UPDATE SET
                        conflict_id = EXCLUDED.conflict_id,
                        match_method = EXCLUDED.match_method,
                        match_score = EXCLUDED.match_score
                    """,
                    (entry.source_code, entry.source_record_id, cid, entry.match_method, entry.match_score),
                )

            # 6. Historical Borders (replace cleanly & link polity_id where matching polity exists)
            if border_records:
                console.log(f"[cyan]Loading {len(border_records):,} historical border polygons into PostGIS...[/]")
                cur.execute("TRUNCATE TABLE historical_borders")
                cur.execute("SELECT slug, id::text FROM polities")
                db_polity_slugs = {r[0]: r[1] for r in cur.fetchall()}

                hb_source_id = source_id_map.get("historical_basemaps")
                linked_borders = 0
                for br in border_records:
                    norm_bname = normalize_polity_name(br["polity_name"], br["snapshot_year"])
                    matched_pid = db_polity_slugs.get(slugify(norm_bname)) or db_polity_slugs.get(slugify(br["polity_name"]))
                    if matched_pid:
                        linked_borders += 1
                    cur.execute(
                        """
                        INSERT INTO historical_borders (
                            snapshot_year, valid_from, valid_to, polity_name, polity_id,
                            border_precision, color_hex, source_id, geom
                        )
                        VALUES (
                            %s, %s, %s, %s, %s::uuid, %s, %s, %s::uuid,
                            ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)), 3))
                        )
                        """,
                        (
                            br["snapshot_year"],
                            br["valid_from"],
                            br["valid_to"],
                            br["polity_name"],
                            matched_pid,
                            br["border_precision"],
                            br["color_hex"],
                            hb_source_id,
                            br["geom_geojson"],
                        ),
                    )
                console.log(f"[green]Linked {linked_borders:,} historical border polygons directly to canonical polities[/]")

        conn.commit()
    console.log("[bold green]PostGIS load committed successfully![/]")

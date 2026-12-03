from __future__ import annotations

from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path
import re
from typing import Any

import yaml
from rich.console import Console

from etl.models import RawConflict, classify_era, classify_region, slugify

console = Console()

STOP_WORDS = {"the", "of", "and", "in", "war", "wars", "battle", "siege", "conflict", "rebellion", "campaign"}


def _norm_title(name: str) -> str:
    s = name.lower().strip()
    s = re.sub(r"['’`]", "", s)
    s = re.sub(r"[^a-z0-9\s]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _title_tokens(name: str) -> set[str]:
    return {t for t in _norm_title(name).split() if len(t) > 2 and t not in STOP_WORDS}


@dataclass
class ResolutionAuditEntry:
    source_code: str
    source_record_id: str
    canonical_slug: str
    match_method: str
    match_score: float


@dataclass
class ResolvedDataset:
    conflicts: list[RawConflict] = field(default_factory=list)
    source_codes_by_slug: dict[str, list[str]] = field(default_factory=dict)
    audit_entries: list[ResolutionAuditEntry] = field(default_factory=list)


def _merge_into(base: RawConflict, incoming: RawConflict) -> None:
    """Enrich canonical conflict record with incoming source data without destroying provenance."""
    if incoming.name and incoming.name != base.name and incoming.name not in base.alt_names:
        base.alt_names.append(incoming.name)
    for alt in incoming.alt_names:
        if alt != base.name and alt not in base.alt_names:
            base.alt_names.append(alt)

    # Merge identifiers
    if not base.wikidata_qid and incoming.wikidata_qid:
        base.wikidata_qid = incoming.wikidata_qid
    if not base.cow_war_num and incoming.cow_war_num:
        base.cow_war_num = incoming.cow_war_num
    if not base.ucdp_conflict_id and incoming.ucdp_conflict_id:
        base.ucdp_conflict_id = incoming.ucdp_conflict_id
    if not base.brecke_id and incoming.brecke_id:
        base.brecke_id = incoming.brecke_id
    if not base.wikipedia_url and incoming.wikipedia_url:
        base.wikipedia_url = incoming.wikipedia_url

    # Merge hierarchy
    if not base.parent_slug and incoming.parent_slug:
        base.parent_slug = incoming.parent_slug
    if not base.parent_wikidata_qid and incoming.parent_wikidata_qid:
        base.parent_wikidata_qid = incoming.parent_wikidata_qid

    # Merge tags
    base.conflict_types = list(dict.fromkeys([*base.conflict_types, *incoming.conflict_types]))
    base.drivers = list(dict.fromkeys([*base.drivers, *incoming.drivers]))
    base.modern_countries = list(dict.fromkeys([*base.modern_countries, *incoming.modern_countries]))

    # Prefer curated/higher-precision coordinates & theater
    if base.lon is None and incoming.lon is not None:
        base.lon, base.lat = incoming.lon, incoming.lat
    if base.theater_geojson is None and incoming.theater_geojson is not None:
        base.theater_geojson = incoming.theater_geojson
    if not base.location_name and incoming.location_name:
        base.location_name = incoming.location_name
    if (not base.summary_md or len(base.summary_md) < 40) and incoming.summary_md:
        base.summary_md = incoming.summary_md
    if not base.casus_belli_md and incoming.casus_belli_md:
        base.casus_belli_md = incoming.casus_belli_md
    if not base.aftermath_md and incoming.aftermath_md:
        base.aftermath_md = incoming.aftermath_md

    # Prefer higher certainty
    base.certainty_score = max(base.certainty_score, incoming.certainty_score)

    # Keep best/range casualty bounds if missing
    if base.casualties_best is None and incoming.casualties_best is not None:
        base.casualties_best = incoming.casualties_best
    if base.casualties_low is None and incoming.casualties_low is not None:
        base.casualties_low = incoming.casualties_low
    if base.casualties_high is None and incoming.casualties_high is not None:
        base.casualties_high = incoming.casualties_high
    if base.military_deaths_best is None and incoming.military_deaths_best is not None:
        base.military_deaths_best = incoming.military_deaths_best
    if base.civilian_deaths_best is None and incoming.civilian_deaths_best is not None:
        base.civilian_deaths_best = incoming.civilian_deaths_best

    # Always append incoming provenance estimates (keyed by source_code + metric)
    existing_est = {(e.source_code, e.metric) for e in base.estimates}
    for est in incoming.estimates:
        if (est.source_code, est.metric) not in existing_est:
            base.estimates.append(est)
            existing_est.add((est.source_code, est.metric))

    # Merge belligerents
    existing_bells = {(b.polity_name.lower(), b.side) for b in base.belligerents}
    for b in incoming.belligerents:
        if (b.polity_name.lower(), b.side) not in existing_bells:
            base.belligerents.append(b)
            existing_bells.add((b.polity_name.lower(), b.side))

    # Merge commanders & relations
    existing_cmds = {c.name.lower() for c in base.commanders}
    for c in incoming.commanders:
        if c.name.lower() not in existing_cmds:
            base.commanders.append(c)
            existing_cmds.add(c.name.lower())

    existing_rels = {(r.target_slug, r.relation_type) for r in base.relations}
    for r in incoming.relations:
        if (r.target_slug, r.relation_type) not in existing_rels:
            base.relations.append(r)
            existing_rels.add((r.target_slug, r.relation_type))


def resolve_entities(
    raw_records: list[RawConflict],
    overrides_path: Path | None = None,
) -> ResolvedDataset:
    """Reconcile records across Curated Backbone, COW, UCDP, and Wikidata into canonical conflicts."""
    alias_merges: dict[str, str] = {}
    if overrides_path and overrides_path.exists():
        cfg = yaml.safe_load(overrides_path.read_text(encoding="utf-8")) or {}
        alias_merges = {k.lower().strip(): v.strip() for k, v in (cfg.get("alias_merges") or {}).items()}

    # Process higher-authority sources first so canonical backbone & academic IDs anchor merges
    priority = {"curated": 0, "cow": 1, "ucdp": 2, "brecke": 3, "wikidata": 4}
    ordered = sorted(raw_records, key=lambda r: (priority.get(r.source_code, 9), r.start_year))

    by_slug: dict[str, RawConflict] = {}
    by_qid: dict[str, str] = {}
    by_norm_title: dict[str, list[str]] = {}
    by_decade_war: dict[int, list[str]] = {}
    source_codes_by_slug: dict[str, list[str]] = {}
    audit: list[ResolutionAuditEntry] = []

    merged_count = 0

    for rec in ordered:
        norm = _norm_title(rec.name)
        matched_slug: str | None = None
        match_method = "new_canonical"
        match_score = 1.0

        # 1. Explicit override alias map
        override_target = alias_merges.get(norm)
        if override_target and override_target in by_slug:
            matched_slug = override_target
            match_method = "override_alias"

        # 2. Exact Wikidata QID match
        if not matched_slug and rec.wikidata_qid and rec.wikidata_qid in by_qid:
            matched_slug = by_qid[rec.wikidata_qid]
            match_method = "exact_wikidata_qid"

        # 3. Exact normalized title + temporal overlap
        if not matched_slug and norm in by_norm_title:
            for cand_slug in by_norm_title[norm]:
                cand = by_slug[cand_slug]
                if abs(cand.start_year - rec.start_year) <= 5:
                    matched_slug = cand_slug
                    match_method = "exact_title_temporal"
                    break

        # 4. Fuzzy match for top-level wars within same decade
        if not matched_slug and rec.granularity == "war":
            dec = (rec.start_year // 10) * 10
            candidates: list[str] = []
            for d in (dec - 10, dec, dec + 10):
                candidates.extend(by_decade_war.get(d, []))
            rec_toks = _title_tokens(rec.name)
            best_score = 0.0
            best_cand: str | None = None
            for cand_slug in candidates:
                cand = by_slug[cand_slug]
                if abs(cand.start_year - rec.start_year) > 4:
                    continue
                if rec_toks:
                    cand_toks = _title_tokens(cand.name)
                    if not (rec_toks & cand_toks):
                        continue
                ratio = SequenceMatcher(None, norm, _norm_title(cand.name)).ratio()
                if ratio > best_score:
                    best_score = ratio
                    best_cand = cand_slug
            if best_cand and best_score >= 0.86:
                matched_slug = best_cand
                match_method = "fuzzy_title_temporal"
                match_score = round(best_score, 3)

        if matched_slug:
            target = by_slug[matched_slug]
            _merge_into(target, rec)
            if rec.wikidata_qid:
                by_qid.setdefault(rec.wikidata_qid, matched_slug)
            if rec.source_code not in source_codes_by_slug[matched_slug]:
                source_codes_by_slug[matched_slug].append(rec.source_code)
            audit.append(
                ResolutionAuditEntry(
                    source_code=rec.source_code,
                    source_record_id=rec.source_record_id,
                    canonical_slug=matched_slug,
                    match_method=match_method,
                    match_score=match_score,
                )
            )
            merged_count += 1
        else:
            # Create new canonical record with unique slug
            base_slug = rec.slug or slugify(rec.name)
            slug = base_slug
            suffix = 2
            while slug in by_slug:
                slug = f"{base_slug[:88]}-{suffix}"
                suffix += 1
            rec.slug = slug
            if not rec.era:
                rec.era = classify_era(rec.start_year)
            if not rec.region:
                rec.region = classify_region(rec.lon, rec.lat)

            by_slug[slug] = rec
            source_codes_by_slug[slug] = [rec.source_code]
            if rec.wikidata_qid:
                by_qid[rec.wikidata_qid] = slug
            by_norm_title.setdefault(norm, []).append(slug)
            if rec.granularity == "war":
                dec = (rec.start_year // 10) * 10
                by_decade_war.setdefault(dec, []).append(slug)
            audit.append(
                ResolutionAuditEntry(
                    source_code=rec.source_code,
                    source_record_id=rec.source_record_id,
                    canonical_slug=slug,
                    match_method="new_canonical",
                    match_score=1.0,
                )
            )

    console.log(
        f"[bold green]Entity Resolution complete:[/] {len(raw_records):,} raw records -> "
        f"[bold]{len(by_slug):,}[/] canonical conflicts ({merged_count:,} cross-source merges)"
    )
    return ResolvedDataset(
        conflicts=list(by_slug.values()),
        source_codes_by_slug=source_codes_by_slug,
        audit_entries=audit,
    )

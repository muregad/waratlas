from __future__ import annotations

from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path
import re

import yaml
from rich.console import Console

from etl.models import RawConflict, classify_era, classify_region, slugify
from etl.polities_norm import normalize_polity_name

console = Console()

STOP_WORDS = {
    "the", "of", "and", "in", "war", "wars", "battle", "siege", "conflict",
    "rebellion", "revolt", "uprising", "campaign", "armed", "phase", "first", "second", "third",
}

ORDINAL_WORDS = {"first", "second", "third", "fourth", "fifth", "1st", "2nd", "3rd", "4th", "i", "ii", "iii"}


def _norm_title(name: str) -> str:
    s = name.lower().strip()
    s = re.sub(r"\bu\.s\.a?\.?\b", "american", s)
    s = re.sub(r"\btadjikistan\b", "tajikistan", s)
    s = re.sub(r"\btaiwanese\b", "taiwan", s)
    s = re.sub(r"\bcolombian\b", "colombia", s)
    s = re.sub(r"\bbritish[- ]", "anglo ", s)
    s = re.sub(r"['’`]", "", s)
    s = re.sub(r"[^a-z0-9\s]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _core_war_title(name: str) -> str:
    """Strip generic suffixes/prefixes ('War of the', 'Phase 2', 'of 1924-1925', 'Insurrection') for cross-matching."""
    s = name.lower().strip()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = _norm_title(s)
    s = re.sub(r"^(?:the\s+)?(?:great\s+)?(?:wars?\s+of\s+(?:the\s+)?)?", "", s)
    s = re.sub(r"\bof\s+\d{3,4}(?:\s+\d{2,4})?\b", "", s)
    s = re.sub(r"\bphase\s+\d+\b", "", s)
    s = re.sub(r"\b(?:armed\s+)?(?:conflicts?|wars?|insurrections?|revolts?|rebellions?|crises|crisis)\b", "", s)
    return re.sub(r"\s+", " ", s).strip()


def _title_tokens(name: str) -> set[str]:
    return {t for t in _norm_title(name).split() if len(t) > 2 and t not in STOP_WORDS}


def _ordinal_tokens(name: str) -> set[str]:
    return {t for t in _norm_title(name).split() if t in ORDINAL_WORDS}


def _actor_tokens(rec: RawConflict) -> set[str]:
    toks: set[str] = set()
    for b in rec.belligerents:
        pn = normalize_polity_name(b.polity_name, rec.start_year)
        for t in _norm_title(pn).split():
            if len(t) > 3 and t not in {"kingdom", "empire", "republic", "democratic", "peoples", "united", "dynasty", "state", "states"}:
                toks.add(t)
    for c in rec.modern_countries:
        for t in _norm_title(c).split():
            if len(t) > 3:
                toks.add(t)
    return toks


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
    """Enrich canonical conflict record with incoming source data without destroying provenance or scrambling sides."""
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

    # Prefer Wikidata's georeferenced battlefield/country coordinates over coarse COW/UCDP/Brecke region centroids
    if base.source_code in ("cow", "ucdp", "brecke") and incoming.source_code == "wikidata" and incoming.lon is not None:
        base.lon, base.lat = incoming.lon, incoming.lat
        base.region = classify_region(incoming.lon, incoming.lat)
        # Also adopt Wikidata's cleaner historiographical name over UCDP synthetic 'Location – Territory Conflict'
        if base.source_code == "ucdp" and incoming.name and len(incoming.name) >= 5:
            if base.name not in base.alt_names:
                base.alt_names.append(base.name)
            base.name = incoming.name
    elif base.lon is None and incoming.lon is not None:
        base.lon, base.lat = incoming.lon, incoming.lat

    # Merge hierarchy
    if not base.parent_slug and incoming.parent_slug:
        base.parent_slug = incoming.parent_slug
    if not base.parent_wikidata_qid and incoming.parent_wikidata_qid:
        base.parent_wikidata_qid = incoming.parent_wikidata_qid

    # Merge tags
    base.conflict_types = list(dict.fromkeys([*base.conflict_types, *incoming.conflict_types]))
    base.drivers = list(dict.fromkeys([*base.drivers, *incoming.drivers]))
    base.modern_countries = list(dict.fromkeys([*base.modern_countries, *incoming.modern_countries]))

    if base.theater_geojson is None and incoming.theater_geojson is not None:
        base.theater_geojson = incoming.theater_geojson
    if not base.location_name and incoming.location_name:
        base.location_name = incoming.location_name
    if (not base.summary_md or len(base.summary_md) < 55) and incoming.summary_md:
        base.summary_md = incoming.summary_md
    if not base.casus_belli_md and incoming.casus_belli_md:
        base.casus_belli_md = incoming.casus_belli_md
    if not base.aftermath_md and incoming.aftermath_md:
        base.aftermath_md = incoming.aftermath_md
    if base.outcome_type == "unknown" and incoming.outcome_type != "unknown":
        base.outcome_type = incoming.outcome_type
    if not base.outcome_summary and incoming.outcome_summary:
        base.outcome_summary = incoming.outcome_summary

    # Adopt finer month/day precision if missing
    if base.start_month is None and incoming.start_month is not None and base.start_year == incoming.start_year:
        base.start_month = incoming.start_month
        base.start_day = incoming.start_day
        base.start_precision = incoming.start_precision
    if base.end_month is None and incoming.end_month is not None and base.end_year == incoming.end_year:
        base.end_month = incoming.end_month
        base.end_day = incoming.end_day
        base.end_precision = incoming.end_precision

    base.certainty_score = max(base.certainty_score, incoming.certainty_score)

    # Keep best/range casualty bounds if missing, ensuring low <= best <= high
    if base.casualties_best is None and incoming.casualties_best is not None:
        base.casualties_best = incoming.casualties_best
    if base.casualties_low is None and incoming.casualties_low is not None:
        base.casualties_low = incoming.casualties_low
    if base.casualties_high is None and incoming.casualties_high is not None:
        base.casualties_high = incoming.casualties_high
    if base.casualties_best is not None:
        if base.casualties_low is not None and base.casualties_low > base.casualties_best:
            base.casualties_low = min(base.casualties_low, base.casualties_best)
        if base.casualties_high is not None and base.casualties_high < base.casualties_best:
            base.casualties_high = max(base.casualties_high, base.casualties_best)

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
        else:
            # For multi-phase merges of the same source (e.g. COW Chinese Civil War Phase 1 + Phase 2), sum if not curated
            if incoming.source_code in ("cow", "brecke") and base.source_code != "curated":
                for ex in base.estimates:
                    if ex.source_code == est.source_code and ex.metric == est.metric:
                        if ex.value_best is not None and est.value_best is not None:
                            ex.value_best += est.value_best

    # Merge belligerents cleanly without duplicating polities across opposite sides unless explicit temporal side-switch
    by_pol_lower: dict[str, list[Any]] = {}
    for b in base.belligerents:
        b.polity_name = normalize_polity_name(b.polity_name, base.start_year)
        by_pol_lower.setdefault(b.polity_name.lower(), []).append(b)

    base_has_sides = any(b.side in ("side_a", "side_b") for b in base.belligerents)

    for b in incoming.belligerents:
        b.polity_name = normalize_polity_name(b.polity_name, base.start_year)
        pkey = b.polity_name.lower()
        if not pkey:
            continue

        existing_list = by_pol_lower.get(pkey, [])
        if existing_list:
            ex0 = existing_list[0]
            # Enrich missing identifiers on existing belligerent
            if not ex0.wikidata_qid and b.wikidata_qid:
                ex0.wikidata_qid = b.wikidata_qid
            if not ex0.cow_code and b.cow_code:
                ex0.cow_code = b.cow_code
            if ex0.joined_year is None and b.joined_year is not None:
                ex0.joined_year = b.joined_year
            if ex0.left_year is None and b.left_year is not None:
                ex0.left_year = b.left_year

            # Upgrade 'participant' to explicit side_a/side_b if incoming source knows the side
            if ex0.side == "participant" and b.side in ("side_a", "side_b"):
                ex0.side = b.side
                if ex0.side_outcome == "unknown" and b.side_outcome != "unknown":
                    ex0.side_outcome = b.side_outcome
                continue

            # Only allow same polity on both side_a and side_b if explicit non-overlapping temporal side-switch (e.g. Bulgaria 1941-44 vs 1944-45)
            if (
                b.side in ("side_a", "side_b")
                and all(ex.side != b.side for ex in existing_list)
                and b.joined_year is not None
                and ex0.left_year is not None
                and (b.joined_year >= ex0.left_year or (b.left_year is not None and ex0.joined_year is not None and b.left_year <= ex0.joined_year))
            ):
                base.belligerents.append(b)
                existing_list.append(b)
            continue

        # New polity not yet on base: if base already has explicit sides and incoming is unordered 'participant', keep as 'participant' (co-belligerent)
        if base_has_sides and b.side in ("side_a", "side_b") and incoming.source_code == "wikidata":
            # Only trust 2-party Wikidata side order if base didn't already establish coalition sides
            b.side = "participant"

        base.belligerents.append(b)
        by_pol_lower.setdefault(pkey, []).append(b)

    # Merge commanders & relations
    existing_cmds = {c.name.lower(): c for c in base.commanders}
    for c in incoming.commanders:
        if c.polity_name:
            c.polity_name = normalize_polity_name(c.polity_name, base.start_year)
        ck = c.name.lower()
        if ck not in existing_cmds:
            base.commanders.append(c)
            existing_cmds[ck] = c
        elif not existing_cmds[ck].wikidata_qid and c.wikidata_qid:
            existing_cmds[ck].wikidata_qid = c.wikidata_qid

    existing_rels = {(r.target_slug or r.target_wikidata_qid, r.relation_type) for r in base.relations}
    for r in incoming.relations:
        rk = (r.target_slug or r.target_wikidata_qid, r.relation_type)
        if rk[0] and rk not in existing_rels:
            base.relations.append(r)
            existing_rels.add(rk)


def _years_compatible(a: RawConflict, b: RawConflict, tol: int = 3) -> bool:
    # Either start years are within ±tol OR one war is a sub-phase wholly inside a multi-year canonical war
    if abs(a.start_year - b.start_year) <= tol:
        return True
    if a.start_year - 1 <= b.start_year and b.end_year <= a.end_year + 1 and (a.end_year - a.start_year) <= 30:
        return True
    if b.start_year - 1 <= a.start_year and a.end_year <= b.end_year + 1 and (b.end_year - b.start_year) <= 30:
        return True
    return False


def resolve_entities(
    raw_records: list[RawConflict],
    overrides_path: Path | None = None,
) -> ResolvedDataset:
    """Reconcile records across Curated Backbone, COW, UCDP, Brecke, and Wikidata into canonical conflicts."""
    alias_merges: dict[str, str] = {}
    if overrides_path and overrides_path.exists():
        cfg = yaml.safe_load(overrides_path.read_text(encoding="utf-8")) or {}
        for k, v in (cfg.get("alias_merges") or {}).items():
            alias_merges[_norm_title(k)] = v.strip()
            core_k = _core_war_title(k)
            if core_k and len(core_k) >= 4:
                alias_merges.setdefault(core_k, v.strip())

    # Process Curated -> COW -> UCDP -> Brecke -> Wikidata so scholarly datasets anchor IDs and Wikidata enriches
    priority = {"curated": 0, "cow": 1, "ucdp": 2, "brecke": 3, "wikidata": 4}
    ordered = sorted(raw_records, key=lambda r: (priority.get(r.source_code, 9), r.start_year))

    by_slug: dict[str, RawConflict] = {}
    by_qid: dict[str, str] = {}
    by_norm_title: dict[str, list[str]] = {}
    by_core_title: dict[str, list[str]] = {}
    by_decade_war: dict[int, list[str]] = {}
    actor_toks_cache: dict[str, set[str]] = {}
    source_codes_by_slug: dict[str, list[str]] = {}
    audit: list[ResolutionAuditEntry] = []

    merged_count = 0

    for rec in ordered:
        norm = _norm_title(rec.name)
        core = _core_war_title(rec.name)
        matched_slug: str | None = None
        match_method = "new_canonical"
        match_score = 1.0

        # 1. Exact Wikidata QID match (highest precision—always safe!)
        if rec.wikidata_qid and rec.wikidata_qid in by_qid:
            matched_slug = by_qid[rec.wikidata_qid]
            match_method = "exact_wikidata_qid"

        # 2. Explicit override alias map (checked on name & alt_names, respecting temporal proximity & distinct QIDs)
        if not matched_slug:
            for candidate_name in [norm, core, *[_norm_title(a) for a in rec.alt_names]]:
                override_target = alias_merges.get(candidate_name)
                if override_target and override_target in by_slug:
                    cand = by_slug[override_target]
                    if cand.wikidata_qid and rec.wikidata_qid and cand.wikidata_qid != rec.wikidata_qid:
                        continue
                    if _years_compatible(cand, rec, tol=6):
                        matched_slug = override_target
                        match_method = "override_alias"
                        break

        # 3. Exact normalized or core-war title + temporal overlap (NEVER merge two distinct Wikidata QIDs!)
        if not matched_slug:
            pool_slugs = list(dict.fromkeys([
                *by_norm_title.get(norm, []),
                *(by_core_title.get(core, []) if (rec.granularity in ("war", "uprising") and len(core) >= 5) else []),
            ]))
            rec_ords = _ordinal_tokens(rec.name)
            for cand_slug in pool_slugs:
                cand = by_slug[cand_slug]
                if cand.wikidata_qid and rec.wikidata_qid and cand.wikidata_qid != rec.wikidata_qid:
                    continue
                if cand.source_code == rec.source_code == "wikidata":
                    continue
                cand_ords = _ordinal_tokens(cand.name)
                if rec_ords and cand_ords and rec_ords != cand_ords:
                    continue
                if abs(cand.start_year - rec.start_year) <= 3 or (
                    rec.granularity == "war" and cand.granularity == "war" and _years_compatible(cand, rec, tol=3)
                ):
                    matched_slug = cand_slug
                    match_method = "exact_title_temporal"
                    break

        # 4. Cross-source fuzzy + actor-verified war matching (links COW/UCDP/Brecke <-> Wikidata/Curated)
        if not matched_slug and rec.granularity in ("war", "uprising"):
            dec = (rec.start_year // 10) * 10
            candidates: list[str] = []
            for d in (dec - 10, dec, dec + 10):
                candidates.extend(by_decade_war.get(d, []))

            rec_toks = _title_tokens(rec.name)
            rec_ords = _ordinal_tokens(rec.name)
            rec_actors = _actor_tokens(rec)
            best_score = 0.0
            best_cand: str | None = None

            for cand_slug in candidates:
                cand = by_slug[cand_slug]
                # Never merge two distinct Wikidata items, nor two distinct COW wars unless same canonical war
                if cand.wikidata_qid and rec.wikidata_qid and cand.wikidata_qid != rec.wikidata_qid:
                    continue
                if cand.source_code == rec.source_code and rec.source_code in ("wikidata", "cow", "ucdp"):
                    continue
                if not _years_compatible(cand, rec, tol=3):
                    continue
                cand_ords = _ordinal_tokens(cand.name)
                if rec_ords and cand_ords and rec_ords != cand_ords:
                    continue

                cand_toks = _title_tokens(cand.name)
                shared_title = len(rec_toks & cand_toks)
                cand_actors = actor_toks_cache.get(cand_slug, set())
                shared_actors = len(rec_actors & cand_actors)

                # Compute similarity across both full normalized title and core war title
                r_full = SequenceMatcher(None, norm, _norm_title(cand.name)).ratio()
                cand_core = _core_war_title(cand.name)
                r_core = SequenceMatcher(None, core, cand_core).ratio() if (core and cand_core) else 0.0
                score = max(r_full, r_core)

                # Boost when belligerent polities AND exact start year match (catches UCDP 'Ethiopia – Eritrea Conflict' <-> 'Eritrean–Ethiopian War')
                if shared_title >= 1 and shared_actors >= 2 and abs(cand.start_year - rec.start_year) <= 1:
                    score = max(score, 0.88)
                elif shared_actors >= 2 and abs(cand.start_year - rec.start_year) == 0 and abs(cand.end_year - rec.end_year) <= 1 and cand.region == rec.region:
                    score = max(score, 0.87)

                if shared_title == 0 and shared_actors < 2:
                    continue

                if score > best_score:
                    best_score = score
                    best_cand = cand_slug

            if best_cand and best_score >= 0.85:
                matched_slug = best_cand
                match_method = "fuzzy_title_temporal"
                match_score = round(best_score, 3)

        if matched_slug:
            target = by_slug[matched_slug]
            _merge_into(target, rec)
            actor_toks_cache[matched_slug] = _actor_tokens(target)
            if rec.wikidata_qid:
                by_qid.setdefault(rec.wikidata_qid, matched_slug)
            by_norm_title.setdefault(norm, []).append(matched_slug)
            if core and len(core) >= 5:
                by_core_title.setdefault(core, []).append(matched_slug)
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
            for b in rec.belligerents:
                b.polity_name = normalize_polity_name(b.polity_name, rec.start_year)

            by_slug[slug] = rec
            actor_toks_cache[slug] = _actor_tokens(rec)
            source_codes_by_slug[slug] = [rec.source_code]
            if rec.wikidata_qid:
                by_qid[rec.wikidata_qid] = slug
            by_norm_title.setdefault(norm, []).append(slug)
            if core and len(core) >= 5:
                by_core_title.setdefault(core, []).append(slug)
            if rec.granularity in ("war", "uprising"):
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

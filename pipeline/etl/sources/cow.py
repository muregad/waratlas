from __future__ import annotations

import csv
import io
from pathlib import Path
import re
from typing import Any

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, RawRelation, classify_era, slugify
from etl.polities_norm import normalize_polity_name

console = Console()

# Official Correlates of War (COW) War Data v4.0 / v4.1 CSV endpoints
COW_FILES = {
    "interstate": [
        "https://correlatesofwar.org/wp-content/uploads/Inter-StateWarData_v4.0.csv",
        "https://raw.githubusercontent.com/correlatesofwar/cow-data/master/Inter-StateWarData_v4.0.csv",
    ],
    "extrastate": [
        "https://correlatesofwar.org/wp-content/uploads/Extra-StateWarData_v4.0.csv",
    ],
    "intrastate": [
        "https://correlatesofwar.org/wp-content/uploads/Intra-StateWarData_v4.1.csv",
        "https://correlatesofwar.org/wp-content/uploads/INTRA-STATE_STATE_PARTICIPANTS-v5.1.csv",
    ],
}

# Full COW WhereFought region codes (1..19)
COW_REGION_CENTROIDS: dict[int, tuple[float, float, str]] = {
    1: (-98.0, 39.0, "Americas"),                   # Western Hemisphere
    2: (14.0, 49.0, "Europe"),                      # Europe
    4: (21.0, 4.0, "Sub-Saharan Africa"),           # Africa
    6: (44.0, 29.0, "Middle East & North Africa"),  # Middle East
    7: (104.0, 31.0, "East Asia"),                  # Asia
    9: (135.0, -24.0, "Southeast Asia & Oceania"),  # Oceania
    11: (18.0, 48.0, "Europe"),                     # Europe & Middle East
    12: (28.0, 44.0, "Europe"),                     # Europe & Asia
    13: (-78.0, 18.0, "Americas"),                  # W. Hemisphere & Asia
    14: (16.0, 38.0, "Europe"),                     # Europe & Africa
    15: (32.0, 34.0, "Middle East & North Africa"), # Europe, Middle East & Africa
    16: (75.0, 22.0, "South Asia"),                 # Africa, Middle East, Asia & Oceania
    17: (108.0, 18.0, "Southeast Asia & Oceania"),  # Asia & Oceania
    18: (36.0, 18.0, "Middle East & North Africa"), # Africa & Middle East
    19: (18.0, 32.0, "Global"),                     # Multi-continental / Global
}

COW_CONFLICT_OUTCOME_MAP = {
    "1": "decisive_victory",
    "2": "decisive_victory",
    "3": "negotiated",
    "4": "territorial_change",
    "5": "ongoing",
    "6": "stalemate",
    "7": "stalemate",
}


def _safe_int(val: Any) -> int | None:
    if val is None:
        return None
    s = str(val).strip()
    if not s or s in ("-9", "-8", "-7", "NA", "null"):
        return None
    try:
        v = int(float(s))
        return None if v < 0 else v
    except ValueError:
        return None


def _valid_month(val: Any) -> int | None:
    m = _safe_int(val)
    return m if m is not None and 1 <= m <= 12 else None


def _valid_day(val: Any) -> int | None:
    d = _safe_int(val)
    return d if d is not None and 1 <= d <= 31 else None


def _split_nonstate_actors(raw: str) -> list[str]:
    if not raw:
        return []
    s = raw.strip()
    if s in ("-8", "-9", "NA", "null", "None"):
        return []
    parts = [p.strip() for p in re.split(r"\s*(?:,|&|\band\b|/)\s*", s) if p.strip()]
    return [p for p in parts if len(p) >= 2 and p not in ("-8", "-9")][:6]


def _download_csv(client: httpx.Client, urls: list[str], cache_file: Path) -> str | None:
    if cache_file.exists():
        raw = cache_file.read_text(encoding="latin-1")
        return raw.replace("\r\n", "\n").replace("\r", "\n")
    for url in urls:
        try:
            console.log(f"[cyan]Fetching COW dataset:[/] {url}")
            resp = client.get(url, timeout=30.0, headers={"User-Agent": "WarAtlasResearchETL/1.0"})
            if resp.status_code == 200 and len(resp.text) > 500 and not resp.text.lstrip().startswith("<"):
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_bytes(resp.content)
                return resp.content.decode("latin-1", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
        except Exception as exc:
            console.log(f"[yellow]COW fetch failed for {url}: {exc}[/]")
    return None


def fetch_cow(raw_dir: Path) -> list[RawConflict]:
    cow_dir = raw_dir / "cow"
    cow_dir.mkdir(parents=True, exist_ok=True)

    conflicts: list[RawConflict] = []
    wnum_to_slug: dict[str, str] = {}
    pending_trans: list[tuple[RawConflict, str]] = []
    with httpx.Client(follow_redirects=True) as client:
        for kind, urls in COW_FILES.items():
            text = _download_csv(client, urls, cow_dir / f"cow_{kind}.csv")
            if not text:
                continue

            reader = csv.DictReader(io.StringIO(text, newline=""))
            grouped: dict[str, list[dict[str, str]]] = {}
            for row in reader:
                wnum = (row.get("WarNum") or row.get("warnum") or "").strip()
                if wnum:
                    grouped.setdefault(wnum, []).append(row)

            for wnum, rows in grouped.items():
                first = rows[0]
                name = (first.get("WarName") or first.get("warname") or f"COW War {wnum}").strip()
                start_years = [y for r in rows if (y := _safe_int(r.get("StartYear1") or r.get("StartYear"))) is not None]
                end_years = [y for r in rows if (y := _safe_int(r.get("EndYear2") or r.get("EndYear1") or r.get("EndYear"))) is not None]
                if not start_years:
                    continue
                sy = min(start_years)
                ey = max(end_years) if end_years else sy
                if ey < sy:
                    ey = sy

                sm = _valid_month(first.get("StartMonth1"))
                sd = _valid_day(first.get("StartDay1"))
                em = _valid_month(first.get("EndMonth2")) or _valid_month(first.get("EndMonth1"))
                ed = _valid_day(first.get("EndDay2") or first.get("EndDay2 ")) or _valid_day(first.get("EndDay1"))

                total_deaths = 0
                has_deaths = False
                belligerents: list[RawBelligerent] = []
                seen_states: set[tuple[str, str]] = set()
                war_outcome = "unknown"

                for r in rows:
                    outcome_raw = str(r.get("Outcome") or "").strip()
                    if war_outcome == "unknown" and outcome_raw in COW_CONFLICT_OUTCOME_MAP:
                        war_outcome = COW_CONFLICT_OUTCOME_MAP[outcome_raw]

                    if kind == "interstate":
                        d = _safe_int(r.get("BatDeath"))
                        if d is not None:
                            total_deaths += d
                            has_deaths = True

                        raw_state = (r.get("StateName") or "").strip()
                        state_name = normalize_polity_name(raw_state, sy)
                        side_raw = str(r.get("Side") or "1").strip()
                        side = "side_a" if side_raw in ("1", "A") else "side_b"
                        ccode = _safe_int(r.get("ccode"))
                        initiator = str(r.get("Initiator") or "").strip() == "1"
                        s_out = {"1": "victory", "2": "defeat", "3": "stalemate", "4": "negotiated", "6": "stalemate"}.get(outcome_raw, "unknown")

                        if state_name and (state_name.lower(), side) not in seen_states:
                            seen_states.add((state_name.lower(), side))
                            belligerents.append(
                                RawBelligerent(
                                    polity_name=state_name,
                                    side=side,
                                    role="initiator" if initiator else "belligerent",
                                    joined_year=_safe_int(r.get("StartYear1")),
                                    left_year=_safe_int(r.get("EndYear1")),
                                    side_outcome=s_out,
                                    cow_code=ccode,
                                )
                            )

                    elif kind == "extrastate":
                        # Both state BatDeath and colonized/indigenous NonStateDeaths must be summed
                        d_state = _safe_int(r.get("BatDeath"))
                        d_nonstate = _safe_int(r.get("NonStateDeaths"))
                        if d_state is not None:
                            total_deaths += d_state
                            has_deaths = True
                        if d_nonstate is not None:
                            total_deaths += d_nonstate
                            has_deaths = True

                        sa_raw = (r.get("SideA") or "").strip()
                        sa_name = normalize_polity_name(sa_raw, sy) if sa_raw not in ("-8", "-9") else ""
                        ccode1 = _safe_int(r.get("ccode1"))
                        initiator_a = str(r.get("Initiator") or "").strip() == "1"
                        out_a = "victory" if outcome_raw == "1" else ("defeat" if outcome_raw == "2" else ("stalemate" if outcome_raw in ("3", "6") else "unknown"))
                        out_b = "victory" if outcome_raw == "2" else ("defeat" if outcome_raw == "1" else ("stalemate" if outcome_raw in ("3", "6") else "unknown"))

                        if sa_name and (sa_name.lower(), "side_a") not in seen_states:
                            seen_states.add((sa_name.lower(), "side_a"))
                            belligerents.append(
                                RawBelligerent(
                                    polity_name=sa_name,
                                    side="side_a",
                                    role="initiator" if initiator_a else "belligerent",
                                    joined_year=_safe_int(r.get("StartYear1")),
                                    left_year=_safe_int(r.get("EndYear1")),
                                    side_outcome=out_a,
                                    cow_code=ccode1,
                                )
                            )

                        ccode2 = _safe_int(r.get("ccode2"))
                        for sb_actor in _split_nonstate_actors(r.get("SideB") or ""):
                            sb_norm = normalize_polity_name(sb_actor, sy)
                            if sb_norm and (sb_norm.lower(), "side_b") not in seen_states:
                                seen_states.add((sb_norm.lower(), "side_b"))
                                belligerents.append(
                                    RawBelligerent(
                                        polity_name=sb_norm,
                                        polity_type="state" if ccode2 else "rebel",
                                        side="side_b",
                                        role="defender" if initiator_a else "belligerent",
                                        side_outcome=out_b,
                                        cow_code=ccode2,
                                    )
                                )

                    else:  # intrastate
                        # Sum both SideADeaths and SideBDeaths safely without string-truthiness short-circuit
                        da = _safe_int(r.get("SideADeaths"))
                        db = _safe_int(r.get("SideBDeaths"))
                        if da is not None:
                            total_deaths += da
                            has_deaths = True
                        if db is not None:
                            total_deaths += db
                            has_deaths = True

                        sa_raw = (r.get("SideA") or r.get("StateName") or "").strip()
                        sa_name = normalize_polity_name(sa_raw, sy) if sa_raw not in ("-8", "-9") else ""
                        ccode_a = _safe_int(r.get("CcodeA") or r.get("ccode"))
                        out_a = "victory" if outcome_raw == "1" else ("defeat" if outcome_raw == "2" else ("negotiated" if outcome_raw == "3" else ("stalemate" if outcome_raw == "6" else "unknown")))
                        out_b = "victory" if outcome_raw == "2" else ("defeat" if outcome_raw == "1" else ("negotiated" if outcome_raw == "3" else ("stalemate" if outcome_raw == "6" else "unknown")))

                        if sa_name and (sa_name.lower(), "side_a") not in seen_states:
                            seen_states.add((sa_name.lower(), "side_a"))
                            belligerents.append(
                                RawBelligerent(
                                    polity_name=sa_name,
                                    polity_type="state" if ccode_a else "rebel",
                                    side="side_a",
                                    role="belligerent",
                                    joined_year=_safe_int(r.get("StartYear1")),
                                    left_year=_safe_int(r.get("EndYear1")),
                                    side_outcome=out_a,
                                    cow_code=ccode_a,
                                )
                            )

                        ccode_b = _safe_int(r.get("CcodeB"))
                        for sb_actor in _split_nonstate_actors(r.get("SideB") or ""):
                            sb_norm = normalize_polity_name(sb_actor, sy)
                            if sb_norm and (sb_norm.lower(), "side_b") not in seen_states:
                                seen_states.add((sb_norm.lower(), "side_b"))
                                belligerents.append(
                                    RawBelligerent(
                                        polity_name=sb_norm,
                                        polity_type="state" if ccode_b else "rebel",
                                        side="side_b",
                                        role="belligerent",
                                        side_outcome=out_b,
                                        cow_code=ccode_b,
                                    )
                                )

                where_code = _safe_int(first.get("WhereFought")) or 2
                lon, lat, region = COW_REGION_CENTROIDS.get(where_code, (14.0, 49.0, "Europe"))

                ctype = {
                    "interstate": ["interstate"],
                    "extrastate": ["colonial", "interstate"],
                    "intrastate": ["civil"],
                }[kind]

                estimates: list[RawEstimate] = []
                if has_deaths and total_deaths > 0:
                    estimates.append(
                        RawEstimate(
                            source_code="cow",
                            metric="military_deaths",
                            value_best=total_deaths,
                            citation_note=f"Correlates of War ({kind.title()} War #{wnum}) combatant battle deaths",
                            source_url="https://correlatesofwar.org/data-sets/cow-war/",
                        )
                    )

                cslug = f"{slugify(name)}-cow-{wnum}"
                wnum_to_slug[wnum] = cslug
                trans_to = str(first.get("TransTo") or "").strip()

                rc = RawConflict(
                    source_code="cow",
                    source_record_id=f"{kind}-{wnum}",
                    slug=cslug,
                    name=name,
                    granularity="war",
                    start_year=sy,
                    start_month=sm,
                    start_day=sd,
                    start_precision="exact" if (sm and sd) else ("month" if sm else "year"),
                    end_year=ey,
                    end_month=em,
                    end_day=ed,
                    end_precision="exact" if (em and ed) else ("month" if em else "year"),
                    era=classify_era(sy),
                    region=region,
                    conflict_types=ctype,
                    geographic_scope="global" if where_code == 19 else "regional",
                    outcome_type=war_outcome,
                    certainty_score=0.96,
                    military_deaths_best=total_deaths if has_deaths and total_deaths > 0 else None,
                    casualties_best=total_deaths if has_deaths and total_deaths > 0 else None,
                    cow_war_num=wnum,
                    lon=lon,
                    lat=lat,
                    summary_md=f"Correlates of War {kind} conflict (#{wnum}, {sy}–{ey}).",
                    belligerents=belligerents,
                    estimates=estimates,
                )
                conflicts.append(rc)
                if trans_to and trans_to not in ("-8", "-9", "0"):
                    pending_trans.append((rc, trans_to))

    for rc, target_wnum in pending_trans:
        tslug = wnum_to_slug.get(target_wnum)
        if tslug and tslug != rc.slug:
            rc.relations.append(
                RawRelation(
                    target_slug=tslug,
                    relation_type="triggered",
                    notes=f"Conflict transformed/escalated into COW War #{target_wnum}",
                )
            )

    console.log(f"[bold green]COW normalized {len(conflicts):,} scholarly war records (full SideA+SideB actors & deaths)[/]")
    return conflicts

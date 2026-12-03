from __future__ import annotations

import csv
import io
from pathlib import Path
from typing import Any

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, classify_era, slugify

console = Console()

# Official Correlates of War (COW) War Data v4.0 / v5.1 CSV endpoints
COW_FILES = {
    "interstate": [
        "https://correlatesofwar.org/wp-content/uploads/Inter-StateWarData_v4.0.csv",
        "https://raw.githubusercontent.com/correlatesofwar/cow-data/master/Inter-StateWarData_v4.0.csv",
    ],
    "extrastate": [
        "https://correlatesofwar.org/wp-content/uploads/Extra-StateWarData_v4.0.csv",
    ],
    "intrastate": [
        "https://correlatesofwar.org/wp-content/uploads/INTRA-STATE_STATE_PARTICIPANTS-v5.1.csv",
        "https://correlatesofwar.org/wp-content/uploads/Intra-StateWarData_v4.1.csv",
    ],
}

# Approximate centroids for COW region codes (WhereFought)
COW_REGION_CENTROIDS: dict[int, tuple[float, float, str]] = {
    1: (-98.0, 39.0, "Americas"),        # Western Hemisphere
    2: (14.0, 49.0, "Europe"),           # Europe
    4: (21.0, 4.0, "Sub-Saharan Africa"), # Africa
    6: (44.0, 29.0, "Middle East & North Africa"),  # Middle East
    7: (104.0, 31.0, "East Asia"),       # Asia
    9: (135.0, -24.0, "Southeast Asia & Oceania"),  # Oceania
    11: (18.0, 48.0, "Europe"),          # Europe & Middle East
    12: (35.0, 34.0, "Middle East & North Africa"),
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
                end_years = [y for r in rows if (y := _safe_int(r.get("EndYear1") or r.get("EndYear2") or r.get("EndYear"))) is not None]
                if not start_years:
                    continue
                sy = min(start_years)
                ey = max(end_years) if end_years else sy
                if ey < sy:
                    ey = sy

                # Aggregate battle deaths across participants
                total_deaths = 0
                has_deaths = False
                belligerents: list[RawBelligerent] = []
                seen_states: set[tuple[str, str]] = set()
                for r in rows:
                    d = _safe_int(r.get("BatDeath") or r.get("SideADeaths") or r.get("SideBDeaths"))
                    if d is not None:
                        total_deaths += d
                        has_deaths = True

                    state_name = (r.get("StateName") or r.get("SideA") or "").strip()
                    side_raw = str(r.get("Side") or "1").strip()
                    side = "side_a" if side_raw in ("1", "A") else "side_b"
                    ccode = _safe_int(r.get("ccode") or r.get("CcodeA"))
                    initiator = str(r.get("Initiator") or "").strip() == "1"
                    outcome_raw = str(r.get("Outcome") or "").strip()
                    s_out = {"1": "victory", "2": "defeat", "3": "stalemate", "4": "negotiated"}.get(outcome_raw, "unknown")

                    if state_name and (state_name, side) not in seen_states:
                        seen_states.add((state_name, side))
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
                            citation_note=f"Correlates of War ({kind.title()} War #{wnum}) battle-related military deaths",
                            source_url="https://correlatesofwar.org/data-sets/cow-war/",
                        )
                    )

                conflicts.append(
                    RawConflict(
                        source_code="cow",
                        source_record_id=f"{kind}-{wnum}",
                        slug=f"{slugify(name)}-cow-{wnum}",
                        name=name,
                        granularity="war",
                        start_year=sy,
                        end_year=ey,
                        start_precision="year",
                        end_precision="year",
                        era=classify_era(sy),
                        region=region,
                        conflict_types=ctype,
                        geographic_scope="regional",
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
                )

    console.log(f"[bold green]COW normalized {len(conflicts):,} scholarly war records[/]")
    return conflicts

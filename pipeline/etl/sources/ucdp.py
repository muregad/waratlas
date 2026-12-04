from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, classify_era, slugify
from etl.polities_norm import normalize_polity_name

console = Console()

# UCDP/PRIO Armed Conflict Dataset (1946–present) + Official UCDP Battle-Related Deaths Dataset v24.1
UCDP_ACD_URLS = [
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-241-csv.zip",
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-231-csv.zip",
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-221-csv.zip",
]

UCDP_BRD_URLS = [
    "https://ucdp.uu.se/downloads/brd/ucdp-brd-conf-241-csv.zip",
    "https://ucdp.uu.se/downloads/brd/ucdp-brd-conf-231-csv.zip",
]

UCDP_REGION_MAP = {
    "1": (15.0, 48.0, "Europe"),
    "2": (44.0, 29.0, "Middle East & North Africa"),
    "3": (95.0, 24.0, "South Asia"),
    "4": (21.0, 2.0, "Sub-Saharan Africa"),
    "5": (-75.0, 8.0, "Americas"),
}

EAST_ASIA_LOCS = {"china", "taiwan", "north korea", "south korea", "korea", "japan", "mongolia"}
SE_ASIA_LOCS = {"vietnam", "south vietnam", "laos", "cambodia", "kampuchea", "thailand", "myanmar", "myanmar (burma)", "malaysia", "indonesia", "philippines", "papua new guinea", "australia"}
CENTRAL_ASIA_LOCS = {"uzbekistan", "tajikistan", "kyrgyzstan", "kazakhstan", "turkmenistan"}

UCDP_TYPE_MAP = {
    "1": ["colonial", "independence"],
    "2": ["interstate"],
    "3": ["civil"],
    "4": ["civil", "proxy"],
}


def _fetch_ucdp_zip_csv(raw_dir: Path, cache_rel: str, urls: list[str], label: str) -> str | None:
    cache_csv = raw_dir / cache_rel
    if cache_csv.exists():
        return cache_csv.read_text(encoding="utf-8", errors="replace")

    cache_csv.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(follow_redirects=True) as client:
        for url in urls:
            try:
                console.log(f"[cyan]Fetching {label}:[/] {url}")
                resp = client.get(url, timeout=45.0, headers={"User-Agent": "WarAtlasResearchETL/1.0"})
                if resp.status_code == 200 and len(resp.content) > 1000:
                    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
                        csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv")]
                        if csv_names:
                            data = zf.read(csv_names[0])
                            cache_csv.write_bytes(data)
                            return data.decode("utf-8", errors="replace")
            except Exception as exc:
                console.log(f"[yellow]{label} fetch failed for {url}: {exc}[/]")
    return None


def _load_brd_by_conflict(raw_dir: Path) -> dict[str, tuple[int, int, int, int]]:
    """Return {conflict_id: (bd_low_sum, bd_best_sum, bd_high_sum, years_covered)} from UCDP BRD v24.1."""
    brd_text = _fetch_ucdp_zip_csv(raw_dir, "ucdp/ucdp_brd_conf.csv", UCDP_BRD_URLS, "UCDP Battle-Related Deaths Dataset")
    if not brd_text:
        return {}

    totals: dict[str, list[int]] = {}
    reader = csv.DictReader(io.StringIO(brd_text.replace("\r\n", "\n").replace("\r", "\n"), newline=""))
    for row in reader:
        cid = (row.get("conflict_id") or "").strip()
        if not cid:
            continue
        try:
            lo = max(0, int(float(row.get("bd_low") or 0)))
            best = max(0, int(float(row.get("bd_best") or 0)))
            hi = max(0, int(float(row.get("bd_high") or 0)))
        except ValueError:
            continue
        acc = totals.setdefault(cid, [0, 0, 0, 0])
        acc[0] += lo
        acc[1] += best
        acc[2] += hi
        acc[3] += 1

    return {k: (v[0], v[1], v[2], v[3]) for k, v in totals.items() if v[1] > 0}


def _refine_asian_region(loc: str, default_region: str) -> str:
    low = loc.lower()
    for p in [x.strip() for x in low.split(",")]:
        if p in EAST_ASIA_LOCS:
            return "East Asia"
        if p in SE_ASIA_LOCS:
            return "Southeast Asia & Oceania"
        if p in CENTRAL_ASIA_LOCS:
            return "Central Asia"
    return default_region


def fetch_ucdp(raw_dir: Path) -> list[RawConflict]:
    csv_text = _fetch_ucdp_zip_csv(raw_dir, "ucdp/ucdp_prio_acd.csv", UCDP_ACD_URLS, "UCDP/PRIO Armed Conflict Dataset")
    if not csv_text:
        return []

    brd_map = _load_brd_by_conflict(raw_dir)

    reader = csv.DictReader(io.StringIO(csv_text.replace("\r\n", "\n").replace("\r", "\n"), newline=""))
    grouped: dict[str, list[dict[str, str]]] = {}
    for row in reader:
        cid = (row.get("conflict_id") or "").strip()
        if cid:
            grouped.setdefault(cid, []).append(row)

    conflicts: list[RawConflict] = []
    brd_matched = 0
    for cid, rows in grouped.items():
        years = []
        for r in rows:
            try:
                years.append(int(r.get("year", "")))
            except ValueError:
                pass
        if not years:
            continue
        sy, ey = min(years), max(years)
        first = rows[0]
        loc = (first.get("location") or "").strip()
        side_b_first = (first.get("side_b") or "").strip()
        territory = (first.get("territory_name") or "").strip()
        incomp = str(first.get("incompatibility") or "").strip()

        if territory:
            name = f"{loc} – {territory} Conflict"
        elif side_b_first:
            short_b = normalize_polity_name(side_b_first.split(",")[0].strip(), sy)
            name = f"{loc} Conflict ({short_b})"
        else:
            name = f"{loc} Armed Conflict"

        reg_key = (first.get("region") or "2").split(",")[0].strip()
        lon, lat, region = UCDP_REGION_MAP.get(reg_key, (20.0, 20.0, "Global"))
        if reg_key == "3":
            region = _refine_asian_region(loc, region)

        ctype = UCDP_TYPE_MAP.get(str(first.get("type_of_conflict") or "3").strip(), ["civil"])

        drivers: list[str] = []
        if incomp == "1":
            drivers.append("territorial")
        elif incomp == "2":
            drivers.append("ideological")
        elif incomp == "3":
            drivers.extend(["territorial", "ideological"])

        # Collect ALL belligerents across all active conflict-years (not just rows[0]!)
        belligerents: list[RawBelligerent] = []
        seen_actors: set[tuple[str, str]] = set()
        for r in rows:
            ry = sy
            try:
                ry = int(r.get("year") or sy)
            except ValueError:
                pass
            for col, role in (("side_a", "belligerent"), ("side_a_2nd", "ally")):
                for raw_a in [x.strip() for x in (r.get(col) or "").split(",") if x.strip()]:
                    norm_a = normalize_polity_name(raw_a, ry)
                    if norm_a and (norm_a.lower(), "side_a") not in seen_actors and len(belligerents) < 18:
                        seen_actors.add((norm_a.lower(), "side_a"))
                        belligerents.append(RawBelligerent(polity_name=norm_a, side="side_a", role=role))
            for col, role in (("side_b", "belligerent"), ("side_b_2nd", "ally")):
                for raw_b in [x.strip() for x in (r.get(col) or "").split(",") if x.strip()]:
                    norm_b = normalize_polity_name(raw_b, ry)
                    is_state_b = raw_b.lower().startswith("government of ")
                    if norm_b and (norm_b.lower(), "side_b") not in seen_actors and len(belligerents) < 24:
                        seen_actors.add((norm_b.lower(), "side_b"))
                        belligerents.append(
                            RawBelligerent(
                                polity_name=norm_b,
                                side="side_b",
                                role=role,
                                polity_type="state" if (is_state_b or "interstate" in ctype) else "rebel",
                            )
                        )

        # Empirical UCDP Battle-Related Deaths (BRD v24.1) when available; otherwise strict intensity threshold floor only
        cas_low: int | None = None
        cas_best: int | None = None
        cas_high: int | None = None
        estimates: list[RawEstimate] = []

        if cid in brd_map:
            brd_matched += 1
            bd_lo, bd_best, bd_hi, brd_yrs = brd_map[cid]
            # Add strict threshold floor for any pre-1989 active years not covered by BRD
            pre89_floor = 0
            for r in rows:
                try:
                    y = int(r.get("year", "9999"))
                except ValueError:
                    continue
                if y < 1989:
                    inten = str(r.get("intensity_level") or "1").strip()
                    pre89_floor += 1000 if inten == "2" else 25
            cas_best = bd_best + pre89_floor
            cas_low = min(cas_best, bd_lo + pre89_floor)
            cas_high = max(cas_best, bd_hi + pre89_floor)
            note = f"UCDP Battle-Related Deaths Dataset v24.1 (Conflict ID {cid}, {brd_yrs} coded years)"
            if pre89_floor > 0:
                note += f" + UCDP pre-1989 intensity threshold floor ({pre89_floor:,})"
            estimates.append(
                RawEstimate(
                    source_code="ucdp",
                    metric="total_deaths",
                    value_low=cas_low,
                    value_best=cas_best,
                    value_high=cas_high,
                    citation_note=note,
                    source_url="https://ucdp.uu.se/downloads/",
                )
            )
        else:
            # Pre-1989 conflict without BRD coverage: record ONLY the strict UCDP intensity threshold minimum floor
            floor_sum = 0
            for r in rows:
                inten = str(r.get("intensity_level") or "1").strip()
                floor_sum += 1000 if inten == "2" else 25
            if floor_sum > 0:
                cas_low = floor_sum
                estimates.append(
                    RawEstimate(
                        source_code="ucdp",
                        metric="total_deaths",
                        value_low=floor_sum,
                        value_best=floor_sum,
                        citation_note=f"UCDP/PRIO ACD v24.1 minimum threshold floor (Conflict ID {cid}: ≥25/yr minor, ≥1,000/yr war)",
                        source_url="https://ucdp.uu.se/downloads/",
                    )
                )

        modern_countries = [c.strip() for c in loc.split(",") if c.strip()][:5]
        outcome_type = "ongoing" if ey >= 2023 else "unknown"

        conflicts.append(
            RawConflict(
                source_code="ucdp",
                source_record_id=f"ucdp-{cid}",
                slug=f"{slugify(name)}-ucdp-{cid}",
                name=name,
                granularity="war",
                start_year=sy,
                end_year=ey,
                start_precision="year",
                end_precision="year",
                era=classify_era(sy),
                region=region,
                modern_countries=modern_countries,
                conflict_types=ctype,
                drivers=drivers,
                geographic_scope="regional" if "interstate" in ctype else "local",
                outcome_type=outcome_type,
                certainty_score=0.98,
                casualties_low=cas_low,
                casualties_best=cas_best,
                casualties_high=cas_high,
                ucdp_conflict_id=cid,
                location_name=loc,
                lon=lon,
                lat=lat,
                summary_md=f"UCDP/PRIO Armed Conflict #{cid} in {loc} ({sy}–{ey}). Active across {len(set(years))} conflict-years.",
                belligerents=belligerents,
                estimates=estimates,
            )
        )

    console.log(
        f"[bold green]UCDP normalized {len(conflicts):,} armed conflicts[/] "
        f"({brd_matched:,} enriched with empirical UCDP BRD v24.1 low/best/high fatalities)"
    )
    return conflicts

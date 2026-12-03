from __future__ import annotations

import csv
import io
import zipfile
from pathlib import Path

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, classify_era, slugify

console = Console()

# UCDP/PRIO Armed Conflict Dataset official CSV/ZIP endpoints (1946–present)
UCDP_URLS = [
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-241-csv.zip",
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-231-csv.zip",
    "https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-221-csv.zip",
]

UCDP_REGION_MAP = {
    "1": (15.0, 48.0, "Europe"),
    "2": (44.0, 29.0, "Middle East & North Africa"),
    "3": (95.0, 24.0, "South Asia"),
    "4": (21.0, 2.0, "Sub-Saharan Africa"),
    "5": (-75.0, 8.0, "Americas"),
}

UCDP_TYPE_MAP = {
    "1": ["colonial", "independence"],
    "2": ["interstate"],
    "3": ["civil"],
    "4": ["civil", "proxy"],
}


def _fetch_ucdp_csv(raw_dir: Path) -> str | None:
    cache_csv = raw_dir / "ucdp" / "ucdp_prio_acd.csv"
    if cache_csv.exists():
        return cache_csv.read_text(encoding="utf-8", errors="replace")

    cache_csv.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(follow_redirects=True) as client:
        for url in UCDP_URLS:
            try:
                console.log(f"[cyan]Fetching UCDP/PRIO Armed Conflict Dataset:[/] {url}")
                resp = client.get(url, timeout=45.0, headers={"User-Agent": "WarAtlasResearchETL/1.0"})
                if resp.status_code == 200 and len(resp.content) > 1000:
                    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
                        csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv")]
                        if csv_names:
                            data = zf.read(csv_names[0])
                            cache_csv.write_bytes(data)
                            return data.decode("utf-8", errors="replace")
            except Exception as exc:
                console.log(f"[yellow]UCDP fetch failed for {url}: {exc}[/]")
    return None


def fetch_ucdp(raw_dir: Path) -> list[RawConflict]:
    csv_text = _fetch_ucdp_csv(raw_dir)
    if not csv_text:
        return []

    reader = csv.DictReader(io.StringIO(csv_text.replace("\r\n", "\n").replace("\r", "\n"), newline=""))
    grouped: dict[str, list[dict[str, str]]] = {}
    for row in reader:
        cid = (row.get("conflict_id") or "").strip()
        if cid:
            grouped.setdefault(cid, []).append(row)

    conflicts: list[RawConflict] = []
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
        side_a = (first.get("side_a") or "").strip()
        side_b = (first.get("side_b") or "").strip()
        territory = (first.get("territory_name") or "").strip()
        incomp = str(first.get("incompatibility") or "").strip()

        if territory:
            name = f"{loc} – {territory} Conflict"
        elif side_b:
            short_b = side_b.split(",")[0].strip()
            name = f"{loc} Conflict ({short_b})"
        else:
            name = f"{loc} Armed Conflict"

        reg_key = (first.get("region") or "2").split(",")[0].strip()
        lon, lat, region = UCDP_REGION_MAP.get(reg_key, (20.0, 20.0, "Global"))
        ctype = UCDP_TYPE_MAP.get(str(first.get("type_of_conflict") or "3").strip(), ["civil"])

        drivers: list[str] = []
        if incomp == "1":
            drivers.append("territorial")
        elif incomp == "2":
            drivers.append("ideological")
        elif incomp == "3":
            drivers.extend(["territorial", "ideological"])

        # Estimate conservative death floor from UCDP intensity levels (1 = 25-999/yr, 2 = 1000+/yr)
        min_est = 0
        best_est = 0
        for r in rows:
            inten = str(r.get("intensity_level") or "1").strip()
            if inten == "2":
                min_est += 1000
                best_est += 3500
            else:
                min_est += 25
                best_est += 250

        belligerents: list[RawBelligerent] = []
        for s_name in [x.strip() for x in side_a.split(",") if x.strip()][:5]:
            belligerents.append(RawBelligerent(polity_name=s_name, side="side_a"))
        for s_name in [x.strip() for x in side_b.split(",") if x.strip()][:5]:
            belligerents.append(RawBelligerent(polity_name=s_name, side="side_b", polity_type="rebel" if "civil" in ctype else "state"))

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
                conflict_types=ctype,
                drivers=drivers,
                geographic_scope="regional" if "interstate" in ctype else "local",
                certainty_score=0.98,
                casualties_low=min_est,
                casualties_best=best_est,
                ucdp_conflict_id=cid,
                location_name=loc,
                lon=lon,
                lat=lat,
                summary_md=f"UCDP/PRIO Armed Conflict #{cid} in {loc} ({sy}–{ey}). Active across {len(set(years))} conflict-years.",
                belligerents=belligerents,
                estimates=[
                    RawEstimate(
                        source_code="ucdp",
                        metric="military_deaths",
                        value_low=min_est,
                        value_best=best_est,
                        citation_note=f"UCDP/PRIO Armed Conflict Dataset (Conflict ID {cid}, intensity-derived floor)",
                        source_url="https://ucdp.uu.se/downloads/",
                    )
                ],
            )
        )

    console.log(f"[bold green]UCDP/PRIO normalized {len(conflicts):,} modern armed conflicts[/]")
    return conflicts

from __future__ import annotations

import io
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, classify_era, slugify
from etl.polities_norm import normalize_polity_name

console = Console()

BRECKE_URLS = [
    "https://brecke.inta.gatech.edu/wp-content/uploads/sites/19/2018/09/Conflict-Catalog-18-vars.xlsx",
]

# Brecke 1..12 region codes -> (coarse_lon, coarse_lat, macro_region)
# Exact country/theater coordinates are subsequently refined by geoclean.py gazetteer.
BRECKE_REGION_MAP: dict[int, tuple[float, float, str]] = {
    -9: (18.0, 32.0, "Global"),
    1: (-98.0, 39.0, "Americas"),                   # North & Central America & Caribbean
    2: (-64.0, -16.0, "Americas"),                  # South America
    3: (10.0, 48.0, "Europe"),                      # Western & Central Europe
    4: (32.0, 50.0, "Europe"),                      # Eastern Europe & Russia
    5: (44.0, 33.0, "Middle East & North Africa"),  # Middle East
    6: (8.0, 32.0, "Middle East & North Africa"),   # North Africa
    7: (2.0, 11.0, "Sub-Saharan Africa"),           # West & Central Africa
    8: (36.0, -4.0, "Sub-Saharan Africa"),          # East & Southern Africa
    9: (68.0, 41.0, "Central Asia"),                # Central Asia
    10: (78.0, 22.0, "South Asia"),                 # South Asia
    11: (106.0, 12.0, "Southeast Asia & Oceania"),  # Southeast Asia & Oceania
    12: (114.0, 34.0, "East Asia"),                 # East Asia
}

YEAR_TAIL_RE = re.compile(r"(?:,\s*\d{2,4}(?:[-–/]\d{0,4})?[-–]?)+$")
PAREN_RE = re.compile(r"\(([^)]+)\)")


def _col_idx(cell_ref: str) -> int:
    m = re.match(r"[A-Z]+", cell_ref)
    if not m:
        return 0
    idx = 0
    for ch in m.group(0):
        idx = idx * 26 + (ord(ch) - 64)
    return idx - 1


def _parse_int(val: str) -> int | None:
    s = (val or "").strip()
    if not s or s in ("-9", "-8", "NA"):
        return None
    try:
        v = int(round(float(s)))
        return v if v > 0 else None
    except ValueError:
        return None


def _parse_brecke_xlsx(xlsx_bytes: bytes) -> list[dict[str, str]]:
    zf = zipfile.ZipFile(io.BytesIO(xlsx_bytes))
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    shared_strings: list[str] = []
    if "xl/sharedStrings.xml" in zf.namelist():
        ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        for si in ss_root:
            shared_strings.append("".join(t.text or "" for t in si.iter(f"{ns}t")))

    sheet_root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
    headers: list[str] | None = None
    records: list[dict[str, str]] = []

    for row_el in sheet_root.iter(f"{ns}row"):
        arr = [""] * 18
        for cell in row_el:
            ci = _col_idx(cell.attrib.get("r", "A1"))
            if ci >= 18:
                continue
            ctype = cell.attrib.get("t")
            v_el = cell.find(f"{ns}v")
            val = v_el.text if v_el is not None and v_el.text is not None else ""
            if ctype == "s" and val.isdigit():
                idx = int(val)
                if 0 <= idx < len(shared_strings):
                    val = shared_strings[idx]
            arr[ci] = val.strip()
        if headers is None:
            headers = arr
        else:
            records.append(dict(zip(headers, arr)))
    return records


def _extract_brecke_actors_and_loc(desc_name: str, sy: int) -> tuple[list[RawBelligerent], str | None, list[str]]:
    """Parse Brecke structured Name e.g. 'Muscovy-Poland, Lithuania, 1406-08' or 'England (Wales revolt), 1402'."""
    core = YEAR_TAIL_RE.sub("", desc_name).strip()
    parens = [p.strip() for p in PAREN_RE.findall(core) if p.strip()]
    loc_hint = parens[-1] if parens else None
    no_paren = PAREN_RE.sub("", core).strip(" ,;-")

    low = desc_name.lower()
    ctypes: list[str] = []
    if any(k in low for k in ("civil war", "vs ", " vs.", "faction", "succession")):
        ctypes.append("civil")
    if any(k in low for k in ("revolt", "rebellion", "peasant", "uprising", "mutiny", "riot", "insurrection", "coup")):
        ctypes.append("rebellion")
    if any(k in low for k in ("indians", "arawak", "maya", "aztec", "inca", "colonial", "native")):
        ctypes.append("colonial")

    belligerents: list[RawBelligerent] = []
    seen: set[tuple[str, str]] = set()

    if "-" in no_paren:
        left, right = no_paren.split("-", 1)
        if not ctypes:
            ctypes.append("interstate")
        for raw_a in [x.strip(" ?") for x in left.split(",") if x.strip(" ?")][:4]:
            na = normalize_polity_name(raw_a, sy)
            if na and len(na) >= 2 and (na.lower(), "side_a") not in seen:
                seen.add((na.lower(), "side_a"))
                belligerents.append(RawBelligerent(polity_name=na, side="side_a"))
        for raw_b in [x.strip(" ?") for x in right.split(",") if x.strip(" ?")][:4]:
            nb = normalize_polity_name(raw_b, sy)
            if nb and len(nb) >= 2 and (nb.lower(), "side_b") not in seen:
                seen.add((nb.lower(), "side_b"))
                belligerents.append(
                    RawBelligerent(
                        polity_name=nb,
                        side="side_b",
                        polity_type="rebel" if "rebellion" in ctypes or "colonial" in ctypes else "state",
                    )
                )
    else:
        if not ctypes:
            ctypes.append("civil")
        if parens and "vs" in parens[0].lower():
            vs_parts = re.split(r"\bvs\.?\b", parens[0], flags=re.I)
            if len(vs_parts) == 2:
                fa = normalize_polity_name(vs_parts[0].strip(" ?"), sy)
                fb = normalize_polity_name(vs_parts[1].strip(" ?"), sy)
                if fa and fb:
                    belligerents.append(RawBelligerent(polity_name=fa, side="side_a"))
                    belligerents.append(RawBelligerent(polity_name=fb, side="side_b", polity_type="rebel"))
        if not belligerents:
            # Single-country internal conflict without explicit opposing rebel name -> record as 'participant' (never half-empty side_a!)
            for raw_a in [x.strip(" ?") for x in no_paren.split(",") if x.strip(" ?")][:2]:
                na = normalize_polity_name(raw_a, sy)
                if na and len(na) >= 2 and (na.lower(), "participant") not in seen:
                    seen.add((na.lower(), "participant"))
                    belligerents.append(RawBelligerent(polity_name=na, side="participant"))

    return belligerents, loc_hint, ctypes or ["interstate"]


def fetch_brecke(raw_dir: Path) -> list[RawConflict]:
    """Fetch and normalize Dr. Peter Brecke's Conflict Catalog (1400–2000 CE).
    To avoid flooding the map with obscure micro-riots lacking fatality data when Wikidata already provides
    comprehensive battle/war coverage, we ingest:
      1. All Brecke conflicts that carry empirical TotalFatalities or MilFatalities (1,250+ records), AND
      2. All named historical wars/rebellions ('Common Name' populated, ~884 records).
    """
    cache_path = raw_dir / "brecke" / "Conflict-Catalog-18-vars.xlsx"
    if not cache_path.exists():
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        with httpx.Client(follow_redirects=True) as client:
            for url in BRECKE_URLS:
                try:
                    console.log(f"[cyan]Fetching Brecke Conflict Catalog (1400–2000 CE):[/] {url}")
                    resp = client.get(url, timeout=40.0, headers={"User-Agent": "WarAtlasResearchETL/1.0"})
                    if resp.status_code == 200 and len(resp.content) > 10_000:
                        cache_path.write_bytes(resp.content)
                        break
                except Exception as exc:
                    console.log(f"[yellow]Brecke download failed ({exc})[/]")

    if not cache_path.exists():
        return []

    rows = _parse_brecke_xlsx(cache_path.read_bytes())
    conflicts: list[RawConflict] = []

    for idx, r in enumerate(rows, start=1):
        sy = _parse_int(r.get("StartYear", ""))
        if sy is None:
            continue
        ey = _parse_int(r.get("EndYear", "")) or sy
        if ey < sy:
            ey = sy

        common_name = (r.get("Common Name") or "").strip(" ?")
        raw_desc = (r.get("Name") or "").strip()
        tot_fat = _parse_int(r.get("TotalFatalities", ""))
        mil_fat = _parse_int(r.get("MilFatalities", ""))

        # Ingest records that contribute quantitative fatality estimates OR have a recognized historiographical Common Name,
        # excluding Rummel non-war state politicide/democide entries that double-count wartime civilian tolls
        if tot_fat is None and mil_fat is None and not common_name:
            continue
        low_cn = f"{common_name} {raw_desc}".lower()
        if any(k in low_cn for k in ("politicide", "democide", "genocide of jews", "genocide of armenians")):
            continue

        sm = _parse_int(r.get("StartMonth", ""))
        sd = _parse_int(r.get("StartDay", ""))
        em = _parse_int(r.get("EndMonth", ""))
        ed = _parse_int(r.get("EndDay", ""))
        sm = sm if sm and 1 <= sm <= 12 else None
        sd = sd if sd and 1 <= sd <= 31 else None
        em = em if em and 1 <= em <= 12 else None
        ed = ed if ed and 1 <= ed <= 31 else None

        reg_num = -9 if r.get("Region", "").strip() == "-9" else (_parse_int(r.get("Region", "")) or 3)
        lon, lat, region = BRECKE_REGION_MAP.get(reg_num, (14.0, 48.0, "Europe"))

        belligerents, loc_hint, ctypes = _extract_brecke_actors_and_loc(raw_desc, sy)
        clean_desc = YEAR_TAIL_RE.sub("", raw_desc).strip(" ?")
        title = common_name or clean_desc or f"Brecke Conflict #{idx}"
        alt_names = [clean_desc] if common_name and clean_desc and clean_desc != common_name else []

        estimates: list[RawEstimate] = []
        if tot_fat is not None:
            estimates.append(
                RawEstimate(
                    source_code="brecke",
                    metric="total_deaths",
                    value_best=tot_fat,
                    citation_note=f"Peter Brecke Conflict Catalog (#{idx}: {raw_desc})",
                    source_url="https://brecke.inta.gatech.edu/research/conflict-catalog/",
                )
            )
        if mil_fat is not None:
            estimates.append(
                RawEstimate(
                    source_code="brecke",
                    metric="military_deaths",
                    value_best=mil_fat,
                    citation_note=f"Peter Brecke Conflict Catalog military fatalities (#{idx})",
                    source_url="https://brecke.inta.gatech.edu/research/conflict-catalog/",
                )
            )

        best_cas = tot_fat if tot_fat is not None else mil_fat
        gran = "uprising" if ("rebellion" in ctypes and "interstate" not in ctypes and (ey - sy) <= 1) else "war"

        conflicts.append(
            RawConflict(
                source_code="brecke",
                source_record_id=f"brecke-{idx}",
                slug=f"{slugify(title)}-brecke-{idx}",
                name=title,
                alt_names=alt_names,
                granularity=gran,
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
                conflict_types=ctypes,
                geographic_scope="global" if reg_num == -9 else "regional",
                certainty_score=0.88 if sy >= 1700 else 0.80,
                casualties_best=best_cas,
                military_deaths_best=mil_fat,
                brecke_id=str(idx),
                location_name=loc_hint or clean_desc[:80],
                lon=lon,
                lat=lat,
                summary_md=f"Recorded in Peter Brecke's Conflict Catalog (#{idx}: {raw_desc}, {sy}–{ey}).",
                belligerents=belligerents,
                estimates=estimates,
            )
        )

    console.log(
        f"[bold green]Brecke Conflict Catalog normalized {len(conflicts):,} conflicts (1400–2000 CE)[/] "
        f"({sum(1 for c in conflicts if c.casualties_best):,} with empirical fatalities)"
    )
    return conflicts

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

import httpx
from rich.console import Console

from etl.models import RawBelligerent, RawConflict, RawEstimate, classify_era, classify_region, slugify

console = Console()

SPARQL_ENDPOINT = "https://query.wikidata.org/sparql"
USER_AGENT = "WarAtlasResearchETL/1.0 (https://github.com/waratlas; academic-geohistorical-research)"

POINT_RE = re.compile(r"Point\(([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\)")
YEAR_RE = re.compile(r"^([-+]?\d{1,5})-(\d{2})-(\d{2})")


def _parse_wkt_point(wkt: str | None) -> tuple[float | None, float | None]:
    if not wkt:
        return None, None
    m = POINT_RE.search(wkt)
    if not m:
        return None, None
    lon, lat = float(m.group(1)), float(m.group(2))
    if -180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0:
        return lon, lat
    return None, None


def _parse_wd_date(val: str | None) -> tuple[int | None, int | None, int | None]:
    if not val:
        return None, None, None
    m = YEAR_RE.match(val.strip())
    if not m:
        return None, None, None
    year = int(m.group(1))
    month = int(m.group(2)) or None
    day = int(m.group(3)) or None
    if year < -4000 or year > 2030:
        return None, None, None
    return year, month, day


def _qid_from_uri(uri: str | None) -> str | None:
    if not uri:
        return None
    part = uri.rsplit("/", 1)[-1]
    return part if part.startswith("Q") else None


def _run_sparql(client: httpx.Client, query: str, label: str, cache_path: Path) -> list[dict[str, Any]]:
    if cache_path.exists():
        console.log(f"[dim]Using cached Wikidata slice:[/] {cache_path.name}")
        return json.loads(cache_path.read_text(encoding="utf-8"))

    for attempt in range(3):
        try:
            console.log(f"[cyan]Querying Wikidata SPARQL:[/] {label} (attempt {attempt + 1})")
            resp = client.post(
                SPARQL_ENDPOINT,
                data={"query": query, "format": "json"},
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/sparql-results+json",
                },
                timeout=90.0,
            )
            if resp.status_code == 429:
                wait = int(resp.headers.get("Retry-After", "10"))
                console.log(f"[yellow]Wikidata rate-limited; sleeping {wait}s...[/]")
                time.sleep(wait)
                continue
            resp.raise_for_status()
            bindings = resp.json().get("results", {}).get("bindings", [])
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(bindings), encoding="utf-8")
            console.log(f"[green]Fetched {len(bindings):,} rows[/] for {label}")
            time.sleep(1.5)
            return bindings
        except Exception as exc:
            console.log(f"[yellow]Wikidata query '{label}' failed ({exc}); retrying...[/]")
            time.sleep(4 * (attempt + 1))

    console.log(f"[red]Skipping Wikidata slice '{label}' after 3 failed attempts[/]")
    return []


WARS_QUERY = """
SELECT ?item ?itemLabel ?itemDescription ?start ?end ?pit ?coord ?locCoord ?locLabel ?deaths ?parent ?article WHERE {
  VALUES ?cls { wd:Q198 wd:Q350604 wd:Q8465 wd:Q124734 wd:Q180684 wd:Q831663 }
  ?item wdt:P31 ?cls .
  OPTIONAL { ?item wdt:P580 ?start . }
  OPTIONAL { ?item wdt:P582 ?end . }
  OPTIONAL { ?item wdt:P585 ?pit . }
  FILTER(BOUND(?start) || BOUND(?pit))
  OPTIONAL { ?item wdt:P625 ?coord . }
  OPTIONAL { ?item wdt:P276 ?loc . ?loc wdt:P625 ?locCoord . }
  FILTER(BOUND(?coord) || BOUND(?locCoord))
  OPTIONAL { ?item wdt:P1120 ?deaths . }
  OPTIONAL { ?item wdt:P361 ?parent . }
  OPTIONAL {
    ?article schema:about ?item ;
             schema:isPartOf <https://en.wikipedia.org/> .
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 12000
"""


def _battles_slice_query(year_min: int, year_max: int, cls_qid: str, limit: int = 4500) -> str:
    return f"""
SELECT ?item ?itemLabel ?itemDescription ?start ?end ?pit ?coord ?deaths ?parent ?article WHERE {{
  ?item wdt:P31 wd:{cls_qid} ;
        wdt:P625 ?coord .
  OPTIONAL {{ ?item wdt:P585 ?pit . }}
  OPTIONAL {{ ?item wdt:P580 ?start . }}
  OPTIONAL {{ ?item wdt:P582 ?end . }}
  BIND(COALESCE(?pit, ?start) AS ?refDate)
  FILTER(BOUND(?refDate))
  FILTER(YEAR(?refDate) >= {year_min} && YEAR(?refDate) <= {year_max})
  OPTIONAL {{ ?item wdt:P1120 ?deaths . }}
  OPTIONAL {{ ?item wdt:P361 ?parent . }}
  OPTIONAL {{
    ?article schema:about ?item ;
             schema:isPartOf <https://en.wikipedia.org/> .
  }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}
LIMIT {limit}
"""


WAR_PARTICIPANTS_QUERY = """
SELECT ?item ?part ?partLabel WHERE {
  VALUES ?cls { wd:Q198 wd:Q350604 wd:Q8465 wd:Q124734 }
  ?item wdt:P31 ?cls ;
        wdt:P710 ?part .
  FILTER EXISTS { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 25000
"""


def _infer_conflict_types(name: str, desc: str, granularity: str) -> list[str]:
    text = f"{name} {desc}".lower()
    types: list[str] = []
    if any(k in text for k in ("civil war", "internal", "secession")):
        types.append("civil")
    if any(k in text for k in ("rebellion", "revolt", "uprising", "insurrection", "revolution", "mutiny")):
        types.append("rebellion")
    if any(k in text for k in ("colonial", "conquest", "imperial", "expedition", "invasion")):
        types.append("colonial")
    if any(k in text for k in ("crusade", "religious", "jihad", "hussite", "huguenot", "reformation")):
        types.append("religious")
    if any(k in text for k in ("succession", "dynastic", "throne", "roses")):
        types.append("succession")
    if any(k in text for k in ("independence", "liberation", "decolonization")):
        types.append("independence")
    if any(k in text for k in ("proxy", "cold war")):
        types.append("proxy")
    if not types:
        types.append("interstate" if granularity in ("war", "campaign", "theater") else "interstate")
    return list(dict.fromkeys(types))


def _infer_granularity(name: str, desc: str, default: str) -> str:
    low = f"{name} {desc}".lower()
    if "siege of" in low or low.startswith("siege"):
        return "siege"
    if "battle of" in low or "action of" in low or "skirmish" in low or "engagement" in low:
        return "battle"
    if "campaign" in low or "offensive" in low or "operation " in low or "invasion of" in low:
        return "campaign"
    if "theater" in low or "theatre" in low or "front" in low:
        return "theater"
    if "uprising" in low or "revolt" in low or "rebellion" in low or "insurrection" in low:
        return "uprising"
    return default


def fetch_wikidata(raw_dir: Path) -> list[RawConflict]:
    wd_dir = raw_dir / "wikidata"
    wd_dir.mkdir(parents=True, exist_ok=True)

    slices: list[tuple[str, str, str]] = [
        ("wars_all", WARS_QUERY, "war"),
        ("battles_antiquity", _battles_slice_query(-3500, 500, "Q178561", 4000), "battle"),
        ("battles_medieval", _battles_slice_query(501, 1500, "Q178561", 4000), "battle"),
        ("battles_early_modern", _battles_slice_query(1501, 1788, "Q178561", 4000), "battle"),
        ("battles_19c", _battles_slice_query(1789, 1913, "Q178561", 4500), "battle"),
        ("battles_world_wars", _battles_slice_query(1914, 1945, "Q178561", 5000), "battle"),
        ("battles_modern", _battles_slice_query(1946, 2026, "Q178561", 4000), "battle"),
        ("sieges_all", _battles_slice_query(-3500, 2026, "Q188055", 3500), "siege"),
    ]

    by_qid: dict[str, dict[str, Any]] = {}
    participants_map: dict[str, list[tuple[str, str]]] = {}

    with httpx.Client(follow_redirects=True) as client:
        for slice_name, query, default_gran in slices:
            rows = _run_sparql(client, query, slice_name, wd_dir / f"{slice_name}.json")
            for b in rows:
                qid = _qid_from_uri(b.get("item", {}).get("value"))
                if not qid:
                    continue
                label = b.get("itemLabel", {}).get("value", "").strip()
                if not label or label == qid or label.startswith("Q") and label[1:].isdigit():
                    continue
                if qid not in by_qid:
                    by_qid[qid] = {
                        "qid": qid,
                        "label": label,
                        "desc": b.get("itemDescription", {}).get("value", ""),
                        "default_gran": default_gran,
                        "start": b.get("start", {}).get("value"),
                        "end": b.get("end", {}).get("value"),
                        "pit": b.get("pit", {}).get("value"),
                        "coord": b.get("coord", {}).get("value") or b.get("locCoord", {}).get("value"),
                        "loc": b.get("locLabel", {}).get("value"),
                        "deaths": b.get("deaths", {}).get("value"),
                        "parent": _qid_from_uri(b.get("parent", {}).get("value")),
                        "article": b.get("article", {}).get("value"),
                    }
                else:
                    rec = by_qid[qid]
                    if not rec["article"] and b.get("article"):
                        rec["article"] = b["article"]["value"]
                    if not rec["deaths"] and b.get("deaths"):
                        rec["deaths"] = b["deaths"]["value"]
                    if not rec["parent"] and b.get("parent"):
                        rec["parent"] = _qid_from_uri(b["parent"]["value"])
                    if default_gran == "war":
                        rec["default_gran"] = "war"

        part_rows = _run_sparql(client, WAR_PARTICIPANTS_QUERY, "war_participants", wd_dir / "war_participants.json")
        for b in part_rows:
            qid = _qid_from_uri(b.get("item", {}).get("value"))
            pqid = _qid_from_uri(b.get("part", {}).get("value"))
            plabel = b.get("partLabel", {}).get("value", "").strip()
            if qid and pqid and plabel and plabel != pqid:
                participants_map.setdefault(qid, []).append((pqid, plabel))

    conflicts: list[RawConflict] = []
    for qid, rec in by_qid.items():
        lon, lat = _parse_wkt_point(rec["coord"])
        if lon is None or lat is None:
            continue

        sy, sm, sd = _parse_wd_date(rec["start"] or rec["pit"])
        if sy is None:
            continue
        ey, em, ed = _parse_wd_date(rec["end"] or rec["pit"] or rec["start"])
        if ey is None:
            ey, em, ed = sy, sm, sd
        if ey < sy:
            sy, ey = ey, sy

        gran = _infer_granularity(rec["label"], rec["desc"], rec["default_gran"])
        types = _infer_conflict_types(rec["label"], rec["desc"], gran)

        deaths_val: int | None = None
        if rec["deaths"]:
            try:
                d_int = int(float(rec["deaths"]))
                if 0 < d_int < 200_000_000:
                    deaths_val = d_int
            except ValueError:
                pass

        certainty = 0.85 if sy >= 1500 else (0.72 if sy >= 500 else (0.58 if sy >= -800 else 0.42))
        if rec["article"]:
            certainty = min(0.95, certainty + 0.08)

        belligerents: list[RawBelligerent] = []
        seen_pols: set[str] = set()
        for idx, (pqid, plabel) in enumerate(participants_map.get(qid, [])[:12]):
            if pqid in seen_pols:
                continue
            seen_pols.add(pqid)
            belligerents.append(
                RawBelligerent(
                    polity_name=plabel,
                    side="side_a" if idx % 2 == 0 else "side_b",
                    wikidata_qid=pqid,
                )
            )

        estimates: list[RawEstimate] = []
        if deaths_val is not None:
            estimates.append(
                RawEstimate(
                    source_code="wikidata",
                    metric="total_deaths",
                    value_best=deaths_val,
                    citation_note=f"Wikidata P1120 (number of deaths) for {qid}",
                    source_url=f"https://www.wikidata.org/wiki/{qid}",
                )
            )

        summary = rec["desc"] or f"Recorded historical {gran} ({sy}–{ey})."
        conflicts.append(
            RawConflict(
                source_code="wikidata",
                source_record_id=qid,
                slug=f"{slugify(rec['label'])}-{qid.lower()}",
                name=rec["label"],
                granularity=gran,
                parent_wikidata_qid=rec["parent"],
                start_year=sy,
                start_month=sm,
                start_day=sd,
                start_precision="exact" if (sm and sd) else ("month" if sm else ("circa" if sy < -500 else "year")),
                end_year=ey,
                end_month=em,
                end_day=ed,
                end_precision="exact" if (em and ed) else ("month" if em else ("circa" if ey < -500 else "year")),
                era=classify_era(sy),
                region=classify_region(lon, lat),
                conflict_types=types,
                geographic_scope="regional" if gran == "war" else "local",
                certainty_score=round(certainty, 2),
                casualties_best=deaths_val,
                wikidata_qid=qid,
                wikipedia_url=rec["article"],
                location_name=rec["loc"],
                lon=lon,
                lat=lat,
                summary_md=summary,
                belligerents=belligerents,
                estimates=estimates,
            )
        )

    console.log(f"[bold green]Wikidata normalized {len(conflicts):,} georeferenced historical conflicts[/]")
    return conflicts

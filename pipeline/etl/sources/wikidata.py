from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

import httpx
from rich.console import Console

from etl.models import (
    RawBelligerent,
    RawCommander,
    RawConflict,
    RawEstimate,
    RawRelation,
    classify_era,
    classify_region,
    slugify,
)
from etl.polities_norm import normalize_polity_name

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
    """Parse Wikidata ISO-8601 date string and convert astronomical BCE years (0000 = 1 BCE, -0479 = 480 BCE)
    to historical signed years (-1 = 1 BCE, -480 = 480 BCE).
    """
    if not val:
        return None, None, None
    m = YEAR_RE.match(val.strip())
    if not m:
        return None, None, None
    raw_year = int(m.group(1))
    year = raw_year - 1 if raw_year <= 0 else raw_year
    month = int(m.group(2)) or None
    day = int(m.group(3)) or None
    if year < -4000 or year > 2030:
        return None, None, None
    return year, month, day


def _qid_from_uri(uri: str | None) -> str | None:
    if not uri:
        return None
    part = uri.rsplit("/", 1)[-1]
    return part if part.startswith("Q") and part[1:].isdigit() else None


def _run_sparql(client: httpx.Client, query: str, label: str, cache_path: Path | None = None) -> list[dict[str, Any]]:
    if cache_path is not None and cache_path.exists():
        console.log(f"[dim]Using cached Wikidata slice:[/] {cache_path.name}")
        return json.loads(cache_path.read_text(encoding="utf-8"))

    for attempt in range(3):
        try:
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
                console.log(f"[yellow]Wikidata rate-limited on {label}; sleeping {wait}s...[/]")
                time.sleep(wait)
                continue
            resp.raise_for_status()
            bindings = resp.json().get("results", {}).get("bindings", [])
            if cache_path is not None:
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_text(json.dumps(bindings), encoding="utf-8")
                console.log(f"[green]Fetched {len(bindings):,} rows[/] for {label}")
            return bindings
        except Exception as exc:
            console.log(f"[yellow]Wikidata query '{label}' failed ({exc}); retrying...[/]")
            time.sleep(3 * (attempt + 1))

    console.log(f"[red]Skipping Wikidata query '{label}' after 3 failed attempts[/]")
    return []


WARS_QUERY = """
SELECT ?item ?itemLabel ?itemDescription ?start ?end ?pit ?coord ?locCoord ?locLabel ?deaths ?parent ?article WHERE {
  VALUES ?cls { wd:Q198 wd:Q103495 wd:Q350604 wd:Q8465 wd:Q124734 wd:Q180684 wd:Q831663 }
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
  VALUES ?cls { wd:Q198 wd:Q103495 wd:Q350604 wd:Q8465 wd:Q124734 }
  ?item wdt:P31 ?cls ;
        wdt:P710 ?part .
  FILTER EXISTS { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 25000
"""


def _fetch_conflict_enrichment(client: httpx.Client, qids: list[str], cache_path: Path, batch_size: int = 450) -> dict[str, dict[str, Any]]:
    """Batch-fetch countries (P17), participants + commanders (P710 + P4791 + Q5 check), multi-value deaths (P1120),
    and causal relations (P1542 / P1478) across all conflict QIDs.
    """
    data: dict[str, dict[str, Any]] = {}
    fetched: set[str] = set()
    if cache_path.exists():
        saved = json.loads(cache_path.read_text(encoding="utf-8"))
        data = saved.get("items") or {}
        fetched = set(saved.get("fetched") or [])

    remaining = [q for q in sorted(set(qids)) if q not in fetched]
    if not remaining:
        console.log(f"[dim]Using cached Wikidata conflict enrichment ({len(data):,} enriched conflicts)[/]")
        return data

    total_batches = (len(remaining) + batch_size - 1) // batch_size
    console.log(
        f"[cyan]Enriching {len(remaining):,} Wikidata conflicts (countries, battle actors, commanders, deaths, causal links) "
        f"in {total_batches} batches...[/]"
    )

    for i in range(0, len(remaining), batch_size):
        batch = remaining[i : i + batch_size]
        bnum = i // batch_size + 1
        vals = " ".join(f"wd:{q}" for q in batch)
        query = f"""
        SELECT ?item ?prop ?val ?valLabel ?isHuman WHERE {{
          VALUES ?item {{ {vals} }}
          {{ ?item wdt:P17 ?val . BIND("country" AS ?prop) BIND(false AS ?isHuman) }}
          UNION
          {{ ?item wdt:P710 ?val . BIND("part" AS ?prop) BIND(EXISTS {{ ?val wdt:P31 wd:Q5 }} AS ?isHuman) }}
          UNION
          {{ ?item wdt:P4791 ?val . BIND("cmd" AS ?prop) BIND(true AS ?isHuman) }}
          UNION
          {{ ?item wdt:P1120 ?val . BIND("deaths" AS ?prop) BIND(false AS ?isHuman) }}
          UNION
          {{ ?item wdt:P1542 ?val . BIND("effect" AS ?prop) BIND(false AS ?isHuman) }}
          UNION
          {{ ?item wdt:P1478 ?val . BIND("cause" AS ?prop) BIND(false AS ?isHuman) }}
          SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
        }}
        """
        rows = _run_sparql(client, query, f"conflict_enrich_{bnum}/{total_batches}")
        for r in rows:
            iqid = _qid_from_uri(r.get("item", {}).get("value"))
            if not iqid:
                continue
            prop = r.get("prop", {}).get("value", "")
            raw_val = r.get("val", {}).get("value", "")
            lbl = r.get("valLabel", {}).get("value", "").strip()
            is_human = r.get("isHuman", {}).get("value") == "true"

            rec = data.setdefault(iqid, {"countries": [], "parts": [], "cmds": [], "deaths": [], "effects": [], "causes": []})
            if prop == "country" and lbl and not (lbl.startswith("Q") and lbl[1:].isdigit()):
                if lbl not in rec["countries"]:
                    rec["countries"].append(lbl)
            elif prop in ("part", "cmd"):
                vqid = _qid_from_uri(raw_val)
                if vqid and lbl and lbl != vqid:
                    if is_human or prop == "cmd":
                        pair = [vqid, lbl]
                        if pair not in rec["cmds"]:
                            rec["cmds"].append(pair)
                    else:
                        pair = [vqid, lbl]
                        if pair not in rec["parts"]:
                            rec["parts"].append(pair)
            elif prop == "deaths":
                try:
                    d_int = int(float(raw_val))
                    if 0 < d_int < 200_000_000 and d_int not in rec["deaths"]:
                        rec["deaths"].append(d_int)
                except ValueError:
                    pass
            elif prop == "effect":
                tqid = _qid_from_uri(raw_val)
                if tqid and tqid not in rec["effects"]:
                    rec["effects"].append(tqid)
            elif prop == "cause":
                tqid = _qid_from_uri(raw_val)
                if tqid and tqid not in rec["causes"]:
                    rec["causes"].append(tqid)

        fetched.update(batch)
        if bnum % 6 == 0 or bnum == total_batches:
            console.log(f"[dim]Enrichment batch {bnum}/{total_batches}: {len(data):,} conflicts enriched[/]")
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps({"fetched": sorted(fetched), "items": data}), encoding="utf-8")
        time.sleep(0.35)

    return data


def _fetch_participant_meta(client: httpx.Client, pqids: list[str], cache_path: Path, batch_size: int = 400) -> dict[str, dict[str, Any]]:
    """Classify participant QIDs (human vs military unit vs rebel vs state) and extract inception/dissolved years."""
    meta: dict[str, dict[str, Any]] = {}
    fetched: set[str] = set()
    if cache_path.exists():
        saved = json.loads(cache_path.read_text(encoding="utf-8"))
        meta = saved.get("meta") or {}
        fetched = set(saved.get("fetched") or [])

    remaining = [q for q in sorted(set(pqids)) if q not in fetched]
    if not remaining:
        console.log(f"[dim]Using cached Wikidata participant metadata ({len(meta):,} entities)[/]")
        return meta

    total_batches = (len(remaining) + batch_size - 1) // batch_size
    console.log(f"[cyan]Classifying {len(remaining):,} Wikidata participant entities in {total_batches} batches...[/]")

    for i in range(0, len(remaining), batch_size):
        batch = remaining[i : i + batch_size]
        bnum = i // batch_size + 1
        vals = " ".join(f"wd:{q}" for q in batch)
        query = f"""
        SELECT ?item ?isHuman ?isMilUnit ?isRebel ?inception ?dissolved ?country ?countryLabel WHERE {{
          VALUES ?item {{ {vals} }}
          BIND(EXISTS {{ ?item wdt:P31 wd:Q5 }} AS ?isHuman)
          BIND(EXISTS {{ ?item wdt:P31/wdt:P279* wd:Q176799 }} AS ?isMilUnit)
          BIND(EXISTS {{
            ?item wdt:P31 ?rc .
            VALUES ?rc {{ wd:Q17149090 wd:Q245065 wd:Q1631169 wd:Q7278 wd:Q121998 }}
          }} AS ?isRebel)
          OPTIONAL {{ ?item wdt:P571 ?inception . }}
          OPTIONAL {{ ?item wdt:P576 ?dissolved . }}
          OPTIONAL {{ ?item wdt:P17 ?country . }}
          SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
        }}
        """
        rows = _run_sparql(client, query, f"part_meta_{bnum}/{total_batches}")
        for r in rows:
            iqid = _qid_from_uri(r.get("item", {}).get("value"))
            if not iqid:
                continue
            sy, _, _ = _parse_wd_date(r.get("inception", {}).get("value"))
            ey, _, _ = _parse_wd_date(r.get("dissolved", {}).get("value"))
            cqid = _qid_from_uri(r.get("country", {}).get("value"))
            clbl = r.get("countryLabel", {}).get("value", "").strip()
            rec = meta.setdefault(
                iqid,
                {
                    "human": False,
                    "mil": False,
                    "rebel": False,
                    "sy": sy,
                    "ey": ey,
                    "cqid": cqid if clbl and clbl != cqid else None,
                    "clbl": clbl if clbl and clbl != cqid else None,
                },
            )
            if r.get("isHuman", {}).get("value") == "true":
                rec["human"] = True
            if r.get("isMilUnit", {}).get("value") == "true":
                rec["mil"] = True
            if r.get("isRebel", {}).get("value") == "true":
                rec["rebel"] = True
            if rec["sy"] is None and sy is not None:
                rec["sy"] = sy
            if rec["ey"] is None and ey is not None:
                rec["ey"] = ey

        fetched.update(batch)
        if bnum % 5 == 0 or bnum == total_batches:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps({"fetched": sorted(fetched), "meta": meta}), encoding="utf-8")
        time.sleep(0.3)

    return meta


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
        types.append("interstate")
    return list(dict.fromkeys(types))


def _infer_drivers(name: str, desc: str, ctypes: list[str]) -> list[str]:
    text = f"{name} {desc}".lower()
    drivers: list[str] = []
    if "religious" in ctypes or any(k in text for k in ("crusade", "religious", "sectarian", "jihad")):
        drivers.append("religious")
    if "succession" in ctypes or any(k in text for k in ("succession", "dynastic", "throne", "crown")):
        drivers.append("dynastic")
    if "independence" in ctypes or any(k in text for k in ("independence", "secession", "anti-colonial", "liberation")):
        drivers.append("independence")
    if "colonial" in ctypes or any(k in text for k in ("conquest", "imperial", "annexation", "expansion")):
        drivers.append("imperial_expansion")
    if any(k in text for k in ("communist", "fascist", "revolutionary", "ideolog", "marxist", "royalists")):
        drivers.append("ideological")
    if any(k in text for k in ("border", "territor", "partition", "dispute")):
        drivers.append("territorial")
    return list(dict.fromkeys(drivers))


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
                if not label or label == qid or (label.startswith("Q") and label[1:].isdigit()):
                    continue

                d_val = None
                raw_d = b.get("deaths", {}).get("value")
                if raw_d:
                    try:
                        di = int(float(raw_d))
                        if 0 < di < 200_000_000:
                            d_val = di
                    except ValueError:
                        pass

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
                        "deaths_set": {d_val} if d_val is not None else set(),
                        "parent": _qid_from_uri(b.get("parent", {}).get("value")),
                        "article": b.get("article", {}).get("value"),
                    }
                else:
                    rec = by_qid[qid]
                    if not rec["article"] and b.get("article"):
                        rec["article"] = b["article"]["value"]
                    if d_val is not None:
                        rec["deaths_set"].add(d_val)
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

        enrich_map = _fetch_conflict_enrichment(client, list(by_qid.keys()), wd_dir / "conflict_enrichment.json")

        all_part_qids: set[str] = set()
        for plist in participants_map.values():
            for pqid, _ in plist:
                all_part_qids.add(pqid)
        for edata in enrich_map.values():
            for pqid, _ in edata.get("parts", []):
                all_part_qids.add(pqid)

        part_meta = _fetch_participant_meta(client, sorted(all_part_qids), wd_dir / "participant_meta.json")

    all_conflict_qids = set(by_qid.keys())
    conflicts: list[RawConflict] = []

    for qid, rec in by_qid.items():
        lon, lat = _parse_wkt_point(rec["coord"])
        if lon is None or lat is None:
            continue

        sy, sm, sd = _parse_wd_date(rec["start"] or rec["pit"])
        if sy is None:
            continue

        gran = _infer_granularity(rec["label"], rec["desc"], rec["default_gran"])
        outcome_type = "unknown"

        if rec["end"]:
            ey, em, ed = _parse_wd_date(rec["end"])
            if ey is None:
                ey, em, ed = sy, sm, sd
        elif rec["pit"]:
            ey, em, ed = _parse_wd_date(rec["pit"])
            if ey is None:
                ey, em, ed = sy, sm, sd
        else:
            # Start date without end date or point-in-time: check if ongoing modern conflict
            desc_low = (rec["desc"] or "").lower()
            lbl_low = rec["label"].lower()
            has_closed_span = bool(re.search(r"\b\d{4}\s*[–-]\s*\d{4}\b", desc_low))
            if (
                "ongoing" in desc_low
                or (gran in ("war", "uprising", "campaign") and sy >= 2014 and not has_closed_span)
                or (
                    gran == "war"
                    and sy >= 1947
                    and any(k in lbl_low for k in ("conflict", "insurgency", "civil war"))
                    and not has_closed_span
                    and "ended" not in desc_low
                )
            ):
                ey, em, ed = 2026, None, None
                outcome_type = "ongoing"
            else:
                ey, em, ed = sy, sm, sd

        if ey < sy:
            sy, ey = ey, sy
            sm, em = em, sm
            sd, ed = ed, sd

        types = _infer_conflict_types(rec["label"], rec["desc"], gran)
        drivers = _infer_drivers(rec["label"], rec["desc"], types)

        edata = enrich_map.get(qid, {})
        deaths_set: set[int] = set(rec["deaths_set"]) | set(edata.get("deaths", []))
        cas_low: int | None = None
        cas_best: int | None = None
        cas_high: int | None = None
        if len(deaths_set) == 1:
            cas_best = next(iter(deaths_set))
        elif len(deaths_set) >= 2:
            s_deaths = sorted(deaths_set)
            cas_low = s_deaths[0]
            cas_high = s_deaths[-1]
            cas_best = s_deaths[len(s_deaths) // 2]

        certainty = 0.85 if sy >= 1500 else (0.72 if sy >= 500 else (0.58 if sy >= -800 else 0.42))
        if rec["article"]:
            certainty = min(0.95, certainty + 0.08)

        # Combine participants from war_participants + conflict_enrichment, routing humans to commanders
        raw_parts = list(participants_map.get(qid, [])) + [tuple(x) for x in edata.get("parts", [])]
        raw_cmds = [tuple(x) for x in edata.get("cmds", [])]

        commanders: list[RawCommander] = []
        seen_cmd_qids: set[str] = set()
        for cqid, clabel in raw_cmds:
            if cqid not in seen_cmd_qids:
                seen_cmd_qids.add(cqid)
                commanders.append(RawCommander(name=clabel, side="participant", wikidata_qid=cqid))

        cleaned_polities: list[tuple[str | None, str, str, int | None, int | None]] = []
        seen_pol_names: set[str] = set()

        for pqid, plabel in raw_parts:
            pm = part_meta.get(pqid, {})
            if pm.get("human"):
                if pqid not in seen_cmd_qids:
                    seen_cmd_qids.add(pqid)
                    commanders.append(RawCommander(name=plabel, side="participant", wikidata_qid=pqid))
                continue

            if pm.get("mil"):
                # Map military units/branches to their sovereign country when available; otherwise skip non-polity unit
                clbl = pm.get("clbl")
                cqid = pm.get("cqid")
                if not clbl:
                    continue
                norm_p = normalize_polity_name(clbl, sy)
                if norm_p and norm_p.lower() not in seen_pol_names:
                    seen_pol_names.add(norm_p.lower())
                    cleaned_polities.append((cqid if norm_p == clbl else None, norm_p, "state", None, None))
                continue

            norm_p = normalize_polity_name(plabel, sy)
            if not norm_p or norm_p.lower() in seen_pol_names:
                continue
            seen_pol_names.add(norm_p.lower())
            ptype = "rebel" if pm.get("rebel") else "state"
            keep_qid = pqid if norm_p.lower() == plabel.lower() else None
            cleaned_polities.append((keep_qid, norm_p, ptype, pm.get("sy"), pm.get("ey")))
            if len(cleaned_polities) >= 16:
                break

        # Assign sides ONLY when Wikidata unambiguously forms a 2-party dyad; otherwise mark as 'participant'
        # (child battles of multi-party wars inherit exact side_a / side_b from their parent war in hierarchy.py!)
        belligerents: list[RawBelligerent] = []
        if len(cleaned_polities) == 2:
            for idx_p, (pqid, pname, ptype, psy, pey) in enumerate(cleaned_polities):
                belligerents.append(
                    RawBelligerent(
                        polity_name=pname,
                        polity_type=ptype,
                        side="side_a" if idx_p == 0 else "side_b",
                        wikidata_qid=pqid,
                        start_year=psy,
                        end_year=pey,
                    )
                )
        else:
            for pqid, pname, ptype, psy, pey in cleaned_polities:
                belligerents.append(
                    RawBelligerent(
                        polity_name=pname,
                        polity_type=ptype,
                        side="participant",
                        wikidata_qid=pqid,
                        start_year=psy,
                        end_year=pey,
                    )
                )

        estimates: list[RawEstimate] = []
        if cas_best is not None:
            estimates.append(
                RawEstimate(
                    source_code="wikidata",
                    metric="total_deaths",
                    value_low=cas_low,
                    value_best=cas_best,
                    value_high=cas_high,
                    citation_note=f"Wikidata P1120 (documented death claims) for {qid}",
                    source_url=f"https://www.wikidata.org/wiki/{qid}",
                )
            )

        relations: list[RawRelation] = []
        for eff_qid in edata.get("effects", []):
            if eff_qid in all_conflict_qids and eff_qid != qid:
                relations.append(
                    RawRelation(
                        target_wikidata_qid=eff_qid,
                        relation_type="triggered",
                        notes="Documented causal effect (Wikidata P1542)",
                    )
                )
        for cause_qid in edata.get("causes", []):
            if cause_qid in all_conflict_qids and cause_qid != qid:
                relations.append(
                    RawRelation(
                        target_wikidata_qid=cause_qid,
                        relation_type="preceded_by",
                        notes="Documented immediate cause (Wikidata P1478)",
                    )
                )

        modern_countries = list(edata.get("countries", []))[:6]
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
                modern_countries=modern_countries,
                conflict_types=types,
                drivers=drivers,
                geographic_scope="regional" if gran == "war" else "local",
                outcome_type=outcome_type,
                certainty_score=round(certainty, 2),
                casualties_low=cas_low,
                casualties_best=cas_best,
                casualties_high=cas_high,
                wikidata_qid=qid,
                wikipedia_url=rec["article"],
                location_name=rec["loc"],
                lon=lon,
                lat=lat,
                summary_md=summary,
                belligerents=belligerents,
                commanders=commanders,
                estimates=estimates,
                relations=relations,
            )
        )

    console.log(f"[bold green]Wikidata normalized {len(conflicts):,} georeferenced historical conflicts[/]")
    return conflicts

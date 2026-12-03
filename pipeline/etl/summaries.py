from __future__ import annotations

import json
import re
import time
from pathlib import Path
from urllib.parse import unquote

import httpx
import psycopg
from rich.console import Console

console = Console()

WIKI_API = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "WarAtlasResearchETL/1.0 (https://github.com/waratlas; academic-geohistorical-research)"


def _title_from_wikipedia_url(url: str | None) -> str | None:
    if not url or "/wiki/" not in url:
        return None
    raw = url.split("/wiki/", 1)[1].split("#", 1)[0].split("?", 1)[0]
    title = unquote(raw).replace("_", " ").strip()
    return title or None


def _clean_extract(text: str, max_chars: int = 1600) -> str:
    # Collapse excess blank lines, keep up to first 2-3 substantive paragraphs
    paras = [re.sub(r"\s+", " ", p).strip() for p in text.split("\n") if p.strip()]
    out: list[str] = []
    total = 0
    for p in paras:
        if len(p) < 25 and not out:
            continue
        if total + len(p) > max_chars and out:
            break
        out.append(p)
        total += len(p)
        if len(out) >= 3:
            break
    joined = "\n\n".join(out)
    return joined[:max_chars].strip()


def fetch_wikipedia_summaries_batch(
    titles: list[str],
    cache_path: Path,
    batch_size: int = 20,
) -> dict[str, str]:
    """Fetch English Wikipedia lead extracts in batches of 20 (MediaWiki exlimit max for extracts)."""
    cache: dict[str, str] = {}
    if cache_path.exists():
        cache = json.loads(cache_path.read_text(encoding="utf-8"))

    # Retry empty entries too if they were skipped by previous >20 batch size
    remaining = [t for t in dict.fromkeys(titles) if not cache.get(t)]
    if not remaining:
        console.log(f"[dim]All {len(titles):,} Wikipedia summaries already cached.[/]")
        return cache

    total_batches = (len(remaining) + batch_size - 1) // batch_size
    console.log(
        f"[cyan]Fetching expanded Wikipedia historical summaries for {len(remaining):,} conflicts "
        f"({total_batches} batches of {batch_size})...[/]"
    )

    with httpx.Client(follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
        for i in range(0, len(remaining), batch_size):
            batch = remaining[i : i + batch_size]
            bnum = i // batch_size + 1
            for attempt in range(3):
                try:
                    resp = client.get(
                        WIKI_API,
                        params={
                            "action": "query",
                            "format": "json",
                            "prop": "extracts",
                            "exintro": "1",
                            "exlimit": "20",
                            "explaintext": "1",
                            "redirects": "1",
                            "titles": "|".join(batch),
                        },
                        timeout=30.0,
                    )
                    if resp.status_code == 429:
                        time.sleep(5)
                        continue
                    resp.raise_for_status()
                    q = resp.json().get("query", {})
                    norm_map: dict[str, str] = {}
                    for item in q.get("normalized", []):
                        norm_map[item["from"]] = item["to"]
                    redir_map: dict[str, str] = {}
                    for item in q.get("redirects", []):
                        redir_map[item["from"]] = item["to"]

                    pages_by_title: dict[str, str] = {}
                    for page in (q.get("pages") or {}).values():
                        t = page.get("title")
                        ext = page.get("extract") or ""
                        if t and ext:
                            cleaned = _clean_extract(ext)
                            if len(cleaned) >= 60:
                                pages_by_title[t] = cleaned

                    for orig in batch:
                        resolved = norm_map.get(orig, orig)
                        resolved = redir_map.get(resolved, resolved)
                        cache[orig] = pages_by_title.get(resolved, "")
                    break
                except Exception as exc:
                    console.log(f"[yellow]Wikipedia batch {bnum}/{total_batches} attempt {attempt + 1} failed: {exc}[/]")
                    time.sleep(2 * (attempt + 1))

            if bnum % 20 == 0 or bnum == total_batches:
                populated = sum(1 for v in cache.values() if v)
                console.log(f"[dim]Wikipedia batch {bnum}/{total_batches}: {populated:,} expanded summaries fetched[/]")
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
            time.sleep(0.12)

    return cache


def enrich_all_summaries(db_url: str, raw_dir: Path) -> None:
    """Expand brief conflict summaries across the database using Wikipedia lead extracts
    plus structured historiographical prose for academic COW/UCDP entries lacking Wikipedia URLs.
    """
    console.rule("[bold cyan]WarAtlas Historical Summary Expansion")
    cache_path = raw_dir / "wikipedia_summaries.json"

    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            # 1. Gather all rows that still lack a full Wikipedia lead extract (< 320 chars)
            cur.execute("""
                SELECT id::text, name, wikipedia_url, COALESCE(summary_md, '')
                FROM conflicts
                WHERE wikipedia_url IS NOT NULL
                  AND LENGTH(COALESCE(summary_md, '')) < 320
            """)
            wiki_rows = cur.fetchall()

            id_to_title: list[tuple[str, str]] = []
            for cid, _name, wurl, _cur_sum in wiki_rows:
                t = _title_from_wikipedia_url(wurl)
                if t:
                    id_to_title.append((cid, t))

            summaries_map = fetch_wikipedia_summaries_batch(
                [t for _, t in id_to_title],
                cache_path=cache_path,
                batch_size=20,
            )

            wiki_updated = 0
            for cid, title in id_to_title:
                expanded = summaries_map.get(title, "")
                if expanded and len(expanded) >= 80:
                    cur.execute(
                        "UPDATE conflicts SET summary_md = %s WHERE id = %s::uuid",
                        (expanded, cid),
                    )
                    wiki_updated += 1

            console.log(f"[bold green]Expanded {wiki_updated:,} conflicts with full Wikipedia historical summaries[/]")

            # 2. Enrich remaining brief non-Wikipedia entries (COW / UCDP / non-EN Wikidata) with rich structured context
            cur.execute("""
                SELECT
                    c.id::text, c.name, c.granularity, c.start_year, c.end_year,
                    c.era, c.region, COALESCE(c.location_name, ''),
                    c.conflict_types, c.drivers, c.outcome_type, c.casualties_best,
                    c.source_codes,
                    par.name AS parent_name,
                    COALESCE((SELECT array_agg(DISTINCT p.name) FROM conflict_belligerents cb JOIN polities p ON p.id = cb.polity_id WHERE cb.conflict_id = c.id AND cb.side = 'side_a'), '{}'::text[]) AS side_a,
                    COALESCE((SELECT array_agg(DISTINCT p.name) FROM conflict_belligerents cb JOIN polities p ON p.id = cb.polity_id WHERE cb.conflict_id = c.id AND cb.side = 'side_b'), '{}'::text[]) AS side_b,
                    COALESCE(c.summary_md, '')
                FROM conflicts c
                LEFT JOIN conflicts par ON par.id = c.parent_conflict_id
                WHERE LENGTH(COALESCE(c.summary_md, '')) < 140
            """)
            stub_rows = cur.fetchall()

            def fmt_yr(y: int) -> str:
                return f"{abs(y)} BCE" if y < 0 else f"{y} CE"

            synth_updated = 0
            for (
                cid, name, gran, sy, ey, era, region, loc, ctypes, drivers,
                outcome, cas, srcs, par_name, side_a, side_b, cur_sum
            ) in stub_rows:
                span = fmt_yr(sy) if sy == ey else f"{fmt_yr(sy)}–{fmt_yr(ey)} ({max(1, ey - sy)} years)"
                type_str = "/".join(ctypes[:2]) if ctypes else "armed"
                loc_phrase = f" in {loc}" if loc and loc.lower() not in name.lower() else f" in {region}"
                parts = [f"{name} was a recorded {type_str} {gran} fought during {span}{loc_phrase} ({era})."]
                if par_name:
                    parts.append(f"It formed part of the broader {par_name}.")
                if side_a and side_b:
                    parts.append(
                        f"Primary belligerents included {', '.join(side_a[:4])} opposing {', '.join(side_b[:4])}."
                    )
                elif side_a or side_b:
                    actors = side_a or side_b
                    parts.append(f"Documented participants included {', '.join(actors[:5])}.")
                if drivers:
                    parts.append(f"Key recorded drivers: {', '.join(d.replace('_', ' ') for d in drivers)}.")
                if cas and cas > 0:
                    parts.append(f"Estimated fatalities across documented sources center around {cas:,}.")
                if outcome and outcome != "unknown":
                    parts.append(f"Recorded outcome: {outcome.replace('_', ' ')}.")
                src_label = ", ".join(s.upper() for s in (srcs or []))
                if src_label:
                    parts.append(f"Compiled from {src_label}.")

                enriched = " ".join(parts)
                if len(enriched) > len(cur_sum) + 20:
                    cur.execute("UPDATE conflicts SET summary_md = %s WHERE id = %s::uuid", (enriched, cid))
                    synth_updated += 1

            console.log(f"[bold green]Synthesized structured historical context for {synth_updated:,} remaining entries[/]")
        conn.commit()
    console.log("[bold green]Historical summary expansion committed to PostGIS![/]")

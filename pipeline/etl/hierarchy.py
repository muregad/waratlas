from __future__ import annotations

import json
import re
import time
from collections import deque
from pathlib import Path
from typing import Any

import httpx
import psycopg
from rich.console import Console

console = Console()

SPARQL_ENDPOINT = "https://query.wikidata.org/sparql"
USER_AGENT = "WarAtlasResearchETL/1.0 (https://github.com/waratlas; academic-geohistorical-research)"


def _qid_from_uri(uri: str | None) -> str | None:
    if not uri:
        return None
    part = uri.rsplit("/", 1)[-1]
    return part if part.startswith("Q") and part[1:].isdigit() else None


def _fetch_p361_edges_batch(
    client: httpx.Client,
    qids: list[str],
    label: str,
) -> dict[str, list[str]]:
    """Fetch up to 4 hops of Wikidata P361 (part of) edges for a batch of QIDs."""
    values_str = " ".join(f"wd:{q}" for q in qids)
    query = f"""
    SELECT DISTINCT ?s ?p1 ?p2 ?p3 ?p4 WHERE {{
      VALUES ?s {{ {values_str} }}
      ?s wdt:P361 ?p1 .
      OPTIONAL {{
        ?p1 wdt:P361 ?p2 .
        OPTIONAL {{
          ?p2 wdt:P361 ?p3 .
          OPTIONAL {{
            ?p3 wdt:P361 ?p4 .
          }}
        }}
      }}
    }}
    """
    edges: dict[str, set[str]] = {}
    for attempt in range(3):
        try:
            resp = client.post(
                SPARQL_ENDPOINT,
                data={"query": query, "format": "json"},
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/sparql-results+json",
                },
                timeout=75.0,
            )
            if resp.status_code == 429:
                wait = int(resp.headers.get("Retry-After", "8"))
                console.log(f"[yellow]Rate limited on {label}; sleeping {wait}s[/]")
                time.sleep(wait)
                continue
            resp.raise_for_status()
            rows = resp.json().get("results", {}).get("bindings", [])
            for r in rows:
                s = _qid_from_uri(r.get("s", {}).get("value"))
                p1 = _qid_from_uri(r.get("p1", {}).get("value"))
                p2 = _qid_from_uri(r.get("p2", {}).get("value"))
                p3 = _qid_from_uri(r.get("p3", {}).get("value"))
                p4 = _qid_from_uri(r.get("p4", {}).get("value"))
                if s and p1 and s != p1:
                    edges.setdefault(s, set()).add(p1)
                if p1 and p2 and p1 != p2:
                    edges.setdefault(p1, set()).add(p2)
                if p2 and p3 and p2 != p3:
                    edges.setdefault(p2, set()).add(p3)
                if p3 and p4 and p3 != p4:
                    edges.setdefault(p3, set()).add(p4)
            return {k: sorted(v) for k, v in edges.items()}
        except Exception as exc:
            console.log(f"[yellow]Batch {label} attempt {attempt + 1} failed: {exc}[/]")
            time.sleep(3 * (attempt + 1))
    return {}


def fetch_full_p361_graph(
    all_qids: list[str],
    cache_path: Path,
    batch_size: int = 350,
) -> dict[str, list[str]]:
    """Fetch and cache the multi-hop Wikidata P361 graph for all conflicts in the DB."""
    graph: dict[str, set[str]] = {}
    fetched_qids: set[str] = set()

    if cache_path.exists():
        saved = json.loads(cache_path.read_text(encoding="utf-8"))
        for k, vals in (saved.get("edges") or {}).items():
            graph[k] = set(vals)
        fetched_qids = set(saved.get("fetched_qids") or [])

    remaining = [q for q in sorted(set(all_qids)) if q not in fetched_qids]
    if remaining:
        console.log(
            f"[cyan]Fetching transitive Wikidata P361 hierarchy chains for {len(remaining):,} entities "
            f"({(len(remaining) + batch_size - 1) // batch_size} batches)...[/]"
        )
        with httpx.Client(follow_redirects=True) as client:
            for i in range(0, len(remaining), batch_size):
                batch = remaining[i : i + batch_size]
                batch_num = i // batch_size + 1
                total_batches = (len(remaining) + batch_size - 1) // batch_size
                res = _fetch_p361_edges_batch(client, batch, f"{batch_num}/{total_batches}")
                for k, vals in res.items():
                    graph.setdefault(k, set()).update(vals)
                fetched_qids.update(batch)
                if batch_num % 5 == 0 or batch_num == total_batches:
                    console.log(
                        f"[dim]Hierarchy batch {batch_num}/{total_batches}: "
                        f"{len(graph):,} nodes with P361 edges[/]"
                    )
                    cache_path.parent.mkdir(parents=True, exist_ok=True)
                    cache_path.write_text(
                        json.dumps(
                            {
                                "fetched_qids": sorted(fetched_qids),
                                "edges": {k: sorted(v) for k, v in graph.items()},
                            }
                        ),
                        encoding="utf-8",
                    )
                time.sleep(0.5)

    return {k: sorted(v) for k, v in graph.items()}


GRAN_RANK = {
    "war": 0,
    "theater": 1,
    "campaign": 2,
    "uprising": 3,
    "siege": 4,
    "battle": 5,
}


def _temporally_compatible(
    child: dict[str, Any],
    parent: dict[str, Any],
    strict_enclosure: bool = False,
) -> bool:
    """Ensure parent conflict is temporally and hierarchically compatible with child engagement."""
    c_start, c_end = child["start_year"], child["end_year"]
    p_start, p_end = parent["start_year"], parent["end_year"]

    # Prevent smaller tactical engagements from becoming parents of wars/theaters/campaigns
    if GRAN_RANK.get(parent["granularity"], 5) > GRAN_RANK.get(child["granularity"], 5):
        return False

    c_span = max(0, c_end - c_start)
    p_span = max(0, p_end - p_start)

    if strict_enclosure:
        if c_start < p_start - 2 or c_end > p_end + 2:
            return False
        return p_span + 2 >= c_span

    # Require genuine temporal containment within ±2 years (rejecting multi-year overhang onto 1-year stubs)
    if c_start < p_start - 2 or c_end > p_end + 2:
        return False
    if c_span > p_span + 2:
        return False
    return True


def _would_create_cycle(
    child_id: str,
    candidate_parent_id: str,
    parent_map: dict[str, str | None],
) -> bool:
    cur: str | None = candidate_parent_id
    steps = 0
    while cur is not None and steps < 25:
        if cur == child_id:
            return True
        cur = parent_map.get(cur)
        steps += 1
    return False


DESC_WAR_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(world war ii|second world war|ww\s*ii|ww\s*2|sino-japanese\b.*193[789])\b", re.I), "second-world-war"),
    (re.compile(r"\b(world war i|first world war|great war|ww\s*i|ww\s*1)\b", re.I), "first-world-war"),
    (re.compile(r"\bamerican civil war\b", re.I), "american-civil-war"),
    (re.compile(r"\bamerican revolutionary war\b|\bamerican war of independence\b", re.I), "american-revolutionary-war"),
    (re.compile(r"\bnapoleonic wars?\b", re.I), "napoleonic-wars"),
    (re.compile(r"\bfrench revolutionary wars?\b", re.I), "french-revolutionary-wars"),
    (re.compile(r"\bthirty years'? war\b", re.I), "thirty-years-war"),
    (re.compile(r"\bhundred years'? war\b", re.I), "hundred-years-war"),
    (re.compile(r"\bseven years'? war\b", re.I), "seven-years-war"),
    (re.compile(r"\bwar of the spanish succession\b", re.I), "war-of-the-spanish-succession"),
    (re.compile(r"\benglish civil war\b", re.I), "english-civil-war"),
    (re.compile(r"\bsecond punic war\b", re.I), "second-punic-war"),
    (re.compile(r"\bfirst punic war\b", re.I), "first-punic-war"),
    (re.compile(r"\bthird punic war\b", re.I), "third-punic-war"),
    (re.compile(r"\bpeloponnesian war\b", re.I), "peloponnesian-war"),
    (re.compile(r"\bgreco-?persian wars?\b", re.I), "greco-persian-wars"),
    (re.compile(r"\bcrimean war\b", re.I), "crimean-war"),
    (re.compile(r"\bfranco-?prussian war\b", re.I), "franco-prussian-war"),
    (re.compile(r"\brusso-?japanese war\b", re.I), "russo-japanese-war"),
    (re.compile(r"\brussian civil war\b", re.I), "russian-civil-war"),
    (re.compile(r"\bspanish civil war\b", re.I), "spanish-civil-war"),
    (re.compile(r"\bchinese civil war\b", re.I), "chinese-civil-war"),
    (re.compile(r"\bkorean war\b", re.I), "korean-war"),
    (re.compile(r"\bvietnam war\b", re.I), "vietnam-war"),
    (re.compile(r"\biran[-–]iraq war\b", re.I), "iran-iraq-war"),
    (re.compile(r"\bgulf war\b", re.I), "gulf-war"),
    (re.compile(r"\biraq war\b", re.I), "iraq-war"),
    (re.compile(r"\bsyrian civil war\b", re.I), "syrian-civil-war"),
    (re.compile(r"\brusso-?ukrainian war\b", re.I), "russo-ukrainian-war"),
    (re.compile(r"\bsoviet[-–]afghan war\b", re.I), "soviet-afghan-war"),
    (re.compile(r"\bgallic wars?\b", re.I), "gallic-wars"),
    (re.compile(r"\btaiping rebellion\b", re.I), "taiping-rebellion"),
    (re.compile(r"\bparaguayan war\b|\bwar of the triple alliance\b", re.I), "paraguayan-war"),
    (re.compile(r"\bfirst crusade\b", re.I), "first-crusade"),
    (re.compile(r"\bthird crusade\b", re.I), "third-crusade"),
    (re.compile(r"\bmongol conquest|\bmongol invasion", re.I), "mongol-conquests"),
    (re.compile(r"\bimjin war\b|\bjapanese invasions? of korea\b", re.I), "imjin-war"),
    (re.compile(r"\bsix-?day war\b", re.I), "six-day-war"),
    (re.compile(r"\byom kippur war\b", re.I), "yom-kippur-war"),
]

# Explicit sub-war links preventing double-counting in root war fatality aggregations
EXPLICIT_SUBWAR_PARENTS: dict[str, str] = {
    "third-sino-japanese": "second-world-war",
    "second-sino-japanese-war": "second-world-war",
    "russo-finnish": "second-world-war",
    "winter-war": "second-world-war",
    "continuation-war": "second-world-war",
}


def reconcile_conflict_hierarchy(db_url: str, raw_dir: Path) -> None:
    """Resolve full transitive Wikidata P361 chains + description/temporal matching across ALL conflicts,
    prune invalid temporal links, and propagate parent coalition sides down to child battles/campaigns.
    """
    cache_path = raw_dir / "wikidata" / "hierarchy_p361_graph.json"

    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id::text, slug, name, granularity, start_year, end_year,
                       wikidata_qid, parent_conflict_id::text, COALESCE(summary_md, '')
                FROM conflicts
            """)
            rows = cur.fetchall()

        by_id: dict[str, dict[str, Any]] = {}
        by_qid: dict[str, str] = {}
        by_slug: dict[str, str] = {}
        parent_map: dict[str, str | None] = {}

        for cid, slug, name, gran, sy, ey, qid, pid, summary in rows:
            rec = {
                "id": cid,
                "slug": slug,
                "name": name,
                "granularity": gran,
                "start_year": sy,
                "end_year": ey,
                "wikidata_qid": qid,
                "parent_conflict_id": pid,
                "summary": summary,
            }
            by_id[cid] = rec
            by_slug[slug] = cid
            parent_map[cid] = pid
            if qid:
                by_qid[qid] = cid

        # Prune any pre-existing temporally incompatible parent links loaded from raw P361
        pruned_ids: list[str] = []
        for cid, pid in list(parent_map.items()):
            if pid and pid in by_id:
                if not _temporally_compatible(by_id[cid], by_id[pid]):
                    parent_map[cid] = None
                    pruned_ids.append(cid)

        war_name_index: list[tuple[re.Pattern[str], str]] = list(DESC_WAR_PATTERNS)
        for cid, rec in by_id.items():
            if rec["granularity"] == "war" and len(rec["name"]) >= 12:
                n = rec["name"].strip()
                if any(w in n.lower() for w in ("war", "rebellion", "crusade", "revolt", "revolution", "conquest", "uprising")):
                    war_name_index.append((re.compile(r"\b" + re.escape(n) + r"\b", re.I), rec["slug"]))

        all_qids = [rec["wikidata_qid"] for rec in by_id.values() if rec["wikidata_qid"]]
        p361_graph = fetch_full_p361_graph(all_qids, cache_path)

        updates: dict[str, str] = {}
        linked_via_p361_direct = 0
        linked_via_p361_transitive = 0
        linked_via_description = 0

        # Explicit sub-war links (e.g. Third Sino-Japanese 1937-1941 -> WWII)
        for cid, rec in by_id.items():
            if parent_map.get(cid) is not None:
                continue
            for prefix, target_slug in EXPLICIT_SUBWAR_PARENTS.items():
                if rec["slug"].startswith(prefix) and target_slug in by_slug:
                    tid = by_slug[target_slug]
                    if tid != cid and not _would_create_cycle(cid, tid, parent_map):
                        parent_map[cid] = tid
                        updates[cid] = tid
                        break

        ordered_ids = sorted(
            by_id.keys(),
            key=lambda i: (-GRAN_RANK.get(by_id[i]["granularity"], 5), by_id[i]["start_year"]),
        )

        for cid in ordered_ids:
            rec = by_id[cid]
            if parent_map.get(cid) is not None:
                continue

            qid = rec["wikidata_qid"]
            chosen_parent: str | None = None
            hop_dist = 0

            if qid and qid in p361_graph:
                q: deque[tuple[str, int]] = deque((p, 1) for p in p361_graph[qid])
                visited: set[str] = {qid}
                candidates: list[tuple[int, int, str]] = []

                while q:
                    cur_q, dist = q.popleft()
                    if cur_q in visited or dist > 5:
                        continue
                    visited.add(cur_q)

                    anc_id = by_qid.get(cur_q)
                    if anc_id and anc_id != cid:
                        anc = by_id[anc_id]
                        if _temporally_compatible(rec, anc) and not _would_create_cycle(cid, anc_id, parent_map):
                            candidates.append((dist, GRAN_RANK.get(anc["granularity"], 5), anc_id))
                            continue

                    if dist < 5 and cur_q in p361_graph:
                        for nxt in p361_graph[cur_q]:
                            if nxt not in visited:
                                q.append((nxt, dist + 1))

                if candidates:
                    candidates.sort(key=lambda x: (x[0], -x[1]))
                    hop_dist = candidates[0][0]
                    chosen_parent = candidates[0][2]

            if chosen_parent is None and rec["granularity"] != "war":
                text = f"{rec['name']} {rec['summary']}"
                for pat, target_slug in war_name_index:
                    target_id = by_slug.get(target_slug)
                    if not target_id or target_id == cid:
                        continue
                    anc = by_id[target_id]
                    if not _temporally_compatible(rec, anc, strict_enclosure=True):
                        continue
                    if pat.search(text) and not _would_create_cycle(cid, target_id, parent_map):
                        chosen_parent = target_id
                        linked_via_description += 1
                        break
            elif chosen_parent is not None:
                if hop_dist == 1:
                    linked_via_p361_direct += 1
                else:
                    linked_via_p361_transitive += 1

            if chosen_parent:
                parent_map[cid] = chosen_parent
                updates[cid] = chosen_parent

        console.log(
            f"[bold green]Hierarchy reconciliation:[/] {len(updates):,} linked "
            f"(P361 direct: {linked_via_p361_direct:,}, P361 multi-hop: {linked_via_p361_transitive:,}, "
            f"desc+temporal: {linked_via_description:,}; pruned {len(pruned_ids)} invalid temporal links)"
        )

        with conn.cursor() as cur:
            if pruned_ids:
                cur.execute(
                    "UPDATE conflicts SET parent_conflict_id = NULL WHERE id = ANY(%s::uuid[])",
                    (pruned_ids,),
                )
            for cid, pid in updates.items():
                cur.execute(
                    "UPDATE conflicts SET parent_conflict_id = %s::uuid WHERE id = %s::uuid",
                    (pid, cid),
                )

            # Propagate parent/root war coalition sides (side_a / side_b) down to child battles/campaigns
            # whose Wikidata participants were stored as unaligned 'participant'
            cur.execute("""
                WITH RECURSIVE root_chain AS (
                    SELECT id AS child_id, parent_conflict_id AS anc_id, 1 AS depth
                    FROM conflicts
                    WHERE parent_conflict_id IS NOT NULL
                    UNION ALL
                    SELECT rc.child_id, c.parent_conflict_id, rc.depth + 1
                    FROM root_chain rc
                    JOIN conflicts c ON c.id = rc.anc_id
                    WHERE c.parent_conflict_id IS NOT NULL AND rc.depth < 6
                ),
                anc_sides AS (
                    SELECT DISTINCT ON (rc.child_id, pb.polity_id)
                        rc.child_id,
                        pb.polity_id,
                        pb.side,
                        pb.side_outcome
                    FROM root_chain rc
                    JOIN conflict_belligerents pb ON pb.conflict_id = rc.anc_id
                    WHERE pb.side IN ('side_a', 'side_b')
                      AND NOT EXISTS (
                          SELECT 1 FROM conflict_belligerents pb2
                          WHERE pb2.conflict_id = pb.conflict_id
                            AND pb2.polity_id = pb.polity_id
                            AND pb2.side <> pb.side
                      )
                    ORDER BY rc.child_id, pb.polity_id, rc.depth ASC
                ),
                both_sides_children AS (
                    SELECT child_id
                    FROM anc_sides a
                    JOIN conflict_belligerents cb
                      ON cb.conflict_id = a.child_id AND cb.polity_id = a.polity_id AND cb.side = 'participant'
                    GROUP BY child_id
                    HAVING COUNT(DISTINCT a.side) >= 2
                )
                UPDATE conflict_belligerents cb
                SET side = a.side,
                    side_outcome = CASE WHEN cb.side_outcome = 'unknown' THEN a.side_outcome ELSE cb.side_outcome END
                FROM anc_sides a
                JOIN both_sides_children bsc ON bsc.child_id = a.child_id
                WHERE cb.conflict_id = a.child_id
                  AND cb.polity_id = a.polity_id
                  AND cb.side = 'participant'
                  AND NOT EXISTS (
                      SELECT 1 FROM conflict_belligerents ex
                      WHERE ex.conflict_id = cb.conflict_id
                        AND ex.polity_id = cb.polity_id
                        AND ex.side = a.side
                  )
            """)
            inherited_cnt = cur.rowcount
            console.log(
                f"[bold green]Propagated {inherited_cnt:,} two-sided battle/campaign belligerent alignments[/] from parent war coalitions"
            )

            # Convert any remaining half-empty one-sided belligerent rows (where side_b is empty or side_a is empty)
            # into honest 'participant' alignments so no conflict displays a broken one-sided Versus table
            cur.execute("""
                WITH one_sided AS (
                    SELECT conflict_id
                    FROM conflict_belligerents
                    GROUP BY conflict_id
                    HAVING (COUNT(*) FILTER (WHERE side = 'side_a') > 0 AND COUNT(*) FILTER (WHERE side = 'side_b') = 0)
                        OR (COUNT(*) FILTER (WHERE side = 'side_b') > 0 AND COUNT(*) FILTER (WHERE side = 'side_a') = 0)
                )
                UPDATE conflict_belligerents cb
                SET side = 'participant'
                FROM one_sided os
                WHERE cb.conflict_id = os.conflict_id
                  AND cb.side IN ('side_a', 'side_b')
                  AND NOT EXISTS (
                      SELECT 1 FROM conflict_belligerents ex
                      WHERE ex.conflict_id = cb.conflict_id
                        AND ex.polity_id = cb.polity_id
                        AND ex.side = 'participant'
                  )
            """)
            demoted_one_sided = cur.rowcount
            if demoted_one_sided:
                console.log(f"[green]Normalized {demoted_one_sided:,} incomplete single-sided actor entries to 'participant'[/]")

            # Ensure parent conflict canonical casualties are never lower than their deadliest child engagement
            cur.execute("""
                WITH max_children AS (
                    SELECT parent_conflict_id AS pid, MAX(casualties_best) AS max_child_cas
                    FROM conflicts
                    WHERE parent_conflict_id IS NOT NULL AND casualties_best IS NOT NULL
                    GROUP BY parent_conflict_id
                )
                UPDATE conflicts p
                SET casualties_best = GREATEST(COALESCE(p.casualties_best, 0), mc.max_child_cas),
                    casualties_high = CASE
                        WHEN p.casualties_high IS NOT NULL THEN GREATEST(p.casualties_high, mc.max_child_cas)
                        ELSE p.casualties_high
                    END
                FROM max_children mc
                WHERE p.id = mc.pid
                  AND p.casualties_best IS NOT NULL
                  AND p.casualties_best < mc.max_child_cas
            """)

        conn.commit()
    console.log("[bold green]Updated PostGIS conflict hierarchy successfully![/]")

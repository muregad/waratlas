from __future__ import annotations

import psycopg
from rich.console import Console
from rich.table import Table

console = Console()


def run_audit(db_url: str) -> None:
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE geom_point IS NOT NULL) AS with_point,
                    COUNT(*) FILTER (WHERE geom_theater IS NOT NULL) AS with_theater,
                    COUNT(*) FILTER (WHERE parent_conflict_id IS NOT NULL) AS linked_children,
                    COUNT(*) FILTER (WHERE array_length(source_codes, 1) > 1) AS multi_source,
                    MIN(start_year), MAX(end_year)
                FROM conflicts
            """)
            total, with_pt, with_th, children, multi, min_yr, max_yr = cur.fetchone()

            cur.execute("SELECT COUNT(*) FROM polities")
            pol_cnt = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM estimates_and_claims")
            est_cnt = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM conflict_relations")
            rel_cnt = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*), COUNT(DISTINCT snapshot_year) FROM historical_borders")
            hb_cnt, hb_snaps = cur.fetchone()

            console.rule("[bold cyan]WarAtlas Data Coverage & Provenance Audit")
            console.print(
                f"Total Canonical Conflicts: [bold green]{total:,}[/]  |  "
                f"Span: [bold]{min_yr} to {max_yr}[/]  |  "
                f"Georeferenced: [bold]{with_pt:,}[/]  |  "
                f"Theaters: [bold]{with_th:,}[/]"
            )
            console.print(
                f"Linked Child Battles/Campaigns: [bold]{children:,}[/]  |  "
                f"Multi-Source Reconciled: [bold]{multi:,}[/]  |  "
                f"Polities: [bold]{pol_cnt:,}[/]  |  "
                f"Estimates: [bold]{est_cnt:,}[/]  |  "
                f"Causal Edges: [bold]{rel_cnt:,}[/]"
            )
            console.print(
                f"Historical Border Polygons: [bold]{hb_cnt:,}[/] across [bold]{hb_snaps}[/] time snapshots\n"
            )

            tbl_era = Table(title="Coverage by Historical Era")
            tbl_era.add_column("Era")
            tbl_era.add_column("Conflicts", justify="right")
            tbl_era.add_column("Wars", justify="right")
            tbl_era.add_column("Battles/Sieges", justify="right")
            cur.execute("""
                SELECT era, COUNT(*),
                       COUNT(*) FILTER (WHERE granularity = 'war'),
                       COUNT(*) FILTER (WHERE granularity IN ('battle', 'siege'))
                FROM conflicts
                GROUP BY era
                ORDER BY MIN(start_year)
            """)
            for r in cur.fetchall():
                tbl_era.add_row(str(r[0]), f"{r[1]:,}", f"{r[2]:,}", f"{r[3]:,}")
            console.print(tbl_era)

            tbl_src = Table(title="Provenance by Source")
            tbl_src.add_column("Source Code")
            tbl_src.add_column("Conflicts Contributed", justify="right")
            cur.execute("""
                SELECT s, COUNT(*) FROM conflicts, unnest(source_codes) s
                GROUP BY s ORDER BY 2 DESC
            """)
            for r in cur.fetchall():
                tbl_src.add_row(str(r[0]), f"{r[1]:,}")
            console.print(tbl_src)

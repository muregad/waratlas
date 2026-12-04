from __future__ import annotations

import os
from pathlib import Path

import typer
from rich.console import Console

from etl.audit import run_audit
from etl.geoclean import audit_and_fix_locations
from etl.hierarchy import reconcile_conflict_hierarchy
from etl.loader import load_to_postgis
from etl.resolve import resolve_entities
from etl.sources.borders import fetch_historical_borders
from etl.sources.brecke import fetch_brecke
from etl.sources.cow import fetch_cow
from etl.sources.enrichment import get_curated_backbone
from etl.sources.ucdp import fetch_ucdp
from etl.sources.wikidata import fetch_wikidata
from etl.summaries import enrich_all_summaries

app = typer.Typer(help="WarAtlas reproducible multi-source historical ETL pipeline.")
console = Console()

DEFAULT_DB_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://waratlas:waratlas_dev_pw@localhost:5433/waratlas",
)
PIPELINE_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PIPELINE_ROOT / "data" / "raw"
OVERRIDES_PATH = PIPELINE_ROOT / "config" / "overrides.yaml"


@app.command("run-all")
def run_all(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
    skip_wikidata: bool = typer.Option(False, help="Skip live Wikidata SPARQL extraction"),
    skip_borders: bool = typer.Option(False, help="Skip historical basemaps border download"),
) -> None:
    """Fetch all sources (Curated Backbone, COW, UCDP+BRD, Brecke, Wikidata, Historical Basemaps), resolve entities, and load PostGIS."""
    console.rule("[bold cyan]WarAtlas Full Historical ETL Pipeline")
    raw_records = get_curated_backbone()
    console.log(f"[green]Loaded {len(raw_records):,} curated landmark wars & decisive battles[/]")

    raw_records.extend(fetch_cow(RAW_DIR))
    raw_records.extend(fetch_ucdp(RAW_DIR))
    raw_records.extend(fetch_brecke(RAW_DIR))
    if not skip_wikidata:
        raw_records.extend(fetch_wikidata(RAW_DIR))

    resolved = resolve_entities(raw_records, overrides_path=OVERRIDES_PATH)
    borders = [] if skip_borders else fetch_historical_borders(RAW_DIR)

    load_to_postgis(db_url=db_url, dataset=resolved, border_records=borders, clean_reset=True)
    reconcile_conflict_hierarchy(db_url=db_url, raw_dir=RAW_DIR)
    audit_and_fix_locations(db_url=db_url)
    enrich_all_summaries(db_url=db_url, raw_dir=RAW_DIR)
    run_audit(db_url)


@app.command("link-hierarchy")
def link_hierarchy_cmd(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
) -> None:
    """Resolve full transitive Wikidata P361 chains & description links across all conflicts."""
    reconcile_conflict_hierarchy(db_url=db_url, raw_dir=RAW_DIR)
    run_audit(db_url)


@app.command("fix-locations")
def fix_locations_cmd(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
) -> None:
    """Audit and repair misplaced coordinates (coarse centroids, ocean outliers, polar points)."""
    audit_and_fix_locations(db_url=db_url)


@app.command("enrich-summaries")
def enrich_summaries_cmd(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
) -> None:
    """Expand brief historical summaries via batched Wikipedia extracts and structured context."""
    enrich_all_summaries(db_url=db_url, raw_dir=RAW_DIR)


@app.command("load-borders")
def load_borders_only(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
) -> None:
    """Fetch and load only historical political border snapshots into PostGIS."""
    borders = fetch_historical_borders(RAW_DIR)
    load_to_postgis(db_url=db_url, dataset=ResolvedDataset(), border_records=borders, clean_reset=False)


@app.command("audit")
def audit_cmd(
    db_url: str = typer.Option(DEFAULT_DB_URL, envvar="DATABASE_URL"),
) -> None:
    """Print data coverage and multi-source provenance audit report."""
    run_audit(db_url)


if __name__ == "__main__":
    app()

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import httpx
from rich.console import Console

console = Console()

# aourednik/historical-basemaps GeoJSON snapshots spanning 2000 BCE to 2010 CE
BASE_URL = "https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson"

# (snapshot_year, filename)
HISTORICAL_SNAPSHOTS: list[tuple[int, str]] = [
    (-2000, "world_bc2000.geojson"),
    (-1000, "world_bc1000.geojson"),
    (-500, "world_bc500.geojson"),
    (-323, "world_bc323.geojson"),
    (-200, "world_bc200.geojson"),
    (-1, "world_bc1.geojson"),
    (100, "world_100.geojson"),
    (400, "world_400.geojson"),
    (600, "world_600.geojson"),
    (800, "world_800.geojson"),
    (1000, "world_1000.geojson"),
    (1200, "world_1200.geojson"),
    (1279, "world_1279.geojson"),
    (1400, "world_1400.geojson"),
    (1492, "world_1492.geojson"),
    (1530, "world_1530.geojson"),
    (1600, "world_1600.geojson"),
    (1650, "world_1650.geojson"),
    (1715, "world_1715.geojson"),
    (1783, "world_1783.geojson"),
    (1815, "world_1815.geojson"),
    (1880, "world_1880.geojson"),
    (1914, "world_1914.geojson"),
    (1920, "world_1920.geojson"),
    (1938, "world_1938.geojson"),
    (1945, "world_1945.geojson"),
    (1960, "world_1960.geojson"),
    (1994, "world_1994.geojson"),
    (2010, "world_2010.geojson"),
]

MUTED_PALETTE = [
    "#5B7C99", "#8E6C88", "#6C8E7B", "#A67C52", "#7C6F99",
    "#4E8082", "#9E6A6A", "#7A8B5B", "#8D7D5B", "#5E739E",
    "#826470", "#59836D", "#9B7B5C", "#6A768C", "#8A6D53",
]

UNCLAIMED_LABELS = {"", "unclaimed", "unknown", "unclaimed / unknown", "null", "none", "antarctica", "?"}


def _stable_color(name: str) -> str:
    h = int(hashlib.md5(name.encode("utf-8")).hexdigest()[:8], 16)
    return MUTED_PALETTE[h % len(MUTED_PALETTE)]


def fetch_historical_borders(raw_dir: Path) -> list[dict[str, Any]]:
    borders_dir = raw_dir / "borders"
    borders_dir.mkdir(parents=True, exist_ok=True)

    records: list[dict[str, Any]] = []
    skipped_unclaimed = 0

    with httpx.Client(follow_redirects=True) as client:
        for idx, (snap_year, fname) in enumerate(HISTORICAL_SNAPSHOTS):
            cache_path = borders_dir / fname
            if not cache_path.exists():
                url = f"{BASE_URL}/{fname}"
                try:
                    console.log(f"[cyan]Fetching historical borders:[/] {fname}")
                    resp = client.get(url, timeout=30.0)
                    if resp.status_code == 200:
                        cache_path.write_bytes(resp.content)
                    else:
                        console.log(f"[yellow]Snapshot {fname} returned HTTP {resp.status_code}; skipping[/]")
                        continue
                except Exception as exc:
                    console.log(f"[yellow]Failed fetching {fname}: {exc}[/]")
                    continue

            try:
                fc = json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception:
                continue

            next_year = HISTORICAL_SNAPSHOTS[idx + 1][0] - 1 if idx + 1 < len(HISTORICAL_SNAPSHOTS) else 2030
            valid_from = snap_year
            valid_to = max(snap_year, next_year)

            for feat in fc.get("features", []):
                geom = feat.get("geometry")
                if not geom or geom.get("type") not in ("Polygon", "MultiPolygon"):
                    continue
                props = feat.get("properties") or {}
                raw_name = str(props.get("NAME") or props.get("SUBJECTO") or props.get("PARTOF") or "").strip()
                if raw_name.lower() in UNCLAIMED_LABELS:
                    skipped_unclaimed += 1
                    continue
                prec = props.get("BORDERPRECISION")
                try:
                    prec_int = int(prec) if prec is not None else 2
                except (ValueError, TypeError):
                    prec_int = 2

                records.append(
                    {
                        "snapshot_year": snap_year,
                        "valid_from": valid_from,
                        "valid_to": valid_to,
                        "polity_name": raw_name,
                        "border_precision": prec_int,
                        "color_hex": _stable_color(raw_name),
                        "geom_geojson": json.dumps(geom),
                    }
                )

    console.log(
        f"[bold green]Loaded {len(records):,} named historical border polygons across {len(HISTORICAL_SNAPSHOTS)} eras[/] "
        f"(filtered {skipped_unclaimed:,} unnamed/unclaimed fragments)"
    )
    return records

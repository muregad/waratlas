# WarAtlas

**A Provenance-Preserving Spatiotemporal Research Workbench & Multi-Source Knowledge Graph for Historical Armed Conflicts (3000 BCE – 2026 CE)**

[![PostgreSQL 16 + PostGIS 3.4](https://img.shields.io/badge/PostGIS-16%20%2F%203.4-336791?logo=postgresql&logoColor=white)](https://postgis.net/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19 + TypeScript](https://img.shields.io/badge/React%2019-TypeScript-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS v4 + Radix UI](https://img.shields.io/badge/UI-Tailwind%20v4%20%2B%20Radix-8B2E2E)](https://www.radix-ui.com/)
[![MapLibre GL + deck.gl](https://img.shields.io/badge/WebGL-MapLibre%20%2B%20deck.gl-396CB2)](https://maplibre.org/)
[![Martin MVT](https://img.shields.io/badge/Vector%20Tiles-Martin%20MVT-E04E39)](https://martin.maplibre.org/)
[![Code License: Apache-2.0](https://img.shields.io/badge/Code-Apache%202.0-blue.svg)](LICENSE)
[![Content License: CC BY-SA 4.0](https://img.shields.io/badge/Docs%20%26%20Prose-CC%20BY--SA%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-sa/4.0/)

![WarAtlas Historical Conflict Archive — Parchment Workbench](docs/screenshots/workbench_parchment.png)

---

## Overview

**WarAtlas** bridges quantitative political science & historical conflict catalogs (**Correlates of War**, **UCDP/PRIO + Battle-Related Deaths**, **Peter Brecke's Conflict Catalog**) and encyclopedic knowledge graphs (**Wikidata / Wikipedia**) with **time-synced historical political borders** (`2000 BCE – 2010 CE`) inside a museum-grade cartographic research workbench.

Rather than flattening disputed historiography into a single unattributed number on a modern basemap, WarAtlas preserves:

- **Multi-Source Provenance & Uncertainty**: Compares `low` / `best` / `high` fatality claims across independent datasets side-by-side on logarithmic scales with full scholarly citations.
- **Strict Conflict Hierarchies (`War → Theater/Campaign → Battle/Siege`)**: Prevents double-counting child engagements in corpus-wide mortality analytics while enabling one-click subtree isolation on the map.
- **Signed Astronomical `BCE`/`CE` Interval Indexing**: Uses PostgreSQL `int4range` GiST indexes alongside explicit dating precision (`exact`, `month`, `year`, `decade`, `century`, `circa`).
- **Auditable Cross-Source Entity Resolution**: Logs every deterministic and fuzzy spatiotemporal merge across ingested datasets in an inspectable audit trail.

---

## Platform Tour

### 1. "Archival Cartography" Dual-Theme Workbench

WarAtlas is built on a semantic design-token system (`Parchment` light and `Night Ink` dark) that drives the application shell, MapLibre raster/vector basemaps, deck.gl WebGL layers, ECharts analytical views, and Cytoscape network graphs from a single source of truth—meeting WCAG AAA primary text contrast in both themes.

| **Parchment** (Archival Daylight) | **Night Ink** (Cartographic Dark) |
| :---: | :---: |
| ![Parchment Workbench](docs/screenshots/workbench_parchment.png) | ![Night Ink Workbench](docs/screenshots/workbench_night_ink.png) |
| Sepia-toned basemap, tactile paper-grain panels, oxblood & brass accents, proportional facet bars, and era-weighted timeline (`3000 BCE – 2026 CE`). | High-contrast slate-ink canvas with luminous typology markers, historical border overlays, and live filter counts. |

---

### 2. Editorial Conflict Dossier & Historiographical Uncertainty

Selecting any war, campaign, battle, or siege opens a multi-tab **Conflict Dossier** (`Overview`, `Estimates`, `Actors`, `Battles`, `Causal DAG`) backed by a navigation history stack (`Index → Dossier → Back`), BibTeX citation copy, subtree map isolation, and an expandable two-column reading layout.

| **Subtree Isolation & Narrative Overview** | **Multi-Source Disagreement Dumbbell** |
| :---: | :---: |
| ![Dossier Overview](docs/screenshots/dossier_overview_parchment.png) | ![Estimates Dumbbell Chart](docs/screenshots/dossier_estimates_dumbbell.png) |
| Isolates *World War II* (`685` engagements), snaps world borders to `1938 CE`, and renders Markdown *Casus Belli* & aftermath narratives with log-scale fatality uncertainty. | Plots independent dataset estimates (`CURATED`, `COW`, `UCDP`) as `low–high` whiskers and `best` markers above a sticky provenance matrix. |

| **Expanded Wide Mode & Coalition Versus** | **Virtualized Campaign & Battle Stepper** |
| :---: | :---: |
| ![Wide Dossier Night Ink](docs/screenshots/dossier_wide_night_ink.png) | ![Chronological Battle Stepper](docs/screenshots/dossier_battles_stepper.png) |
| Expands into a 4-KPI editorial header and two-column layout pairing historical narrative with `Side A` vs. `Side B` belligerents and nested commanders. | Steps chronologically through `699` engagements (`[` / `]` or autoplay), flying the camera along numbered deck.gl campaign arcs. |

---

### 3. Instant Discovery, Corpus Analytics, Virtualized Index & Comparison

| **Command Palette (`⌘K` / `/`)** | **Corpus & Viewport Analytics** |
| :---: | :---: |
| ![Command Palette](docs/screenshots/command_palette.png) | ![Corpus Analytics](docs/screenshots/analytics_panel.png) |
| Search across `14,288` conflicts, jump to historical eras, open landmark dossiers, toggle map layers, or trigger workbench actions from the keyboard. | Non-double-counted mortality KPIs, century conflict frequency histograms, and typology breakdowns synced to active filters or the map viewport. |

| **Virtualized Matched Conflict Index** | **Side-by-Side Conflict Comparison** |
| :---: | :---: |
| ![Matched Conflict Index](docs/screenshots/index_panel.png) | ![Conflict Comparison Modal](docs/screenshots/compare_modal.png) |
| Browse and quick-filter up to `20,000` matched conflicts sorted by deadliest, oldest, newest, longest, or certainty—with bidirectional map marker hover sync. | Queue up to 4 conflicts into an aligned matrix with shared-ceiling logarithmic fatality bars, epistemic certainty scores, belligerents, and outcomes. |

---

## Key Capabilities & Keyboard Workflow

- **Resizing Multi-Column Cartographic Stage**: Opening left filters or right analytical/dossier panels dynamically resizes the MapLibre/deck.gl canvas via `ResizeObserver` rather than obscuring map regions beneath fixed overlays.
- **Time-Synced Historical Borders (MVT)**: Dynamic PostGIS `ST_AsMVT` vector tiles served via **Martin** across **29 chronological snapshots** (`2000 BCE – 2010 CE`, `11,234` polygons) with zoom-adaptive topology simplification (`0.3–0.5 ms` warm-cache latency).
- **Era-Aligned SVG Timeline & Documentary Playback**: Custom explicit bin edges (`GET /api/v1/conflicts/histogram?edges=...`) align histogram bars, clickable era bands, axis ticks, and pointer/keyboard brush handles 1:1 in both **Era Scale** and **Linear** modes, paired with variable-speed (`5y/s` – `150y/s`) chronological playback.
- **Faceted & Custom Spatial Polygon Filtering**: Combine granularity, typology, drivers, belligerents, log-scale fatality thresholds (`low` / `best` / `high`), certainty, duration, provenance source, full-text search, or **arbitrary hand-drawn map polygons** (`ST_Intersects`)—all persisted in shareable URLs.
- **Causal Lineage Network & Research Exports**: Explore recursive *Preceded By / Triggered / Escalated Into* conflict graphs in **Cytoscape.js**, and stream filtered datasets to **CSV, GeoJSON, JSON, or Apache Parquet** with academic citations.

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` or `/` | Open global search & command palette |
| `Space` | Play / pause historical timeline scrubber |
| `F` · `L` · `I` · `A` | Toggle **F**ilters · **L**ayers popover · Matched **I**ndex · **A**nalytics |
| `[` / `]` | Step to previous / next engagement in the Battle Stepper |
| `D` | Toggle custom spatial polygon drawing mode (`Enter` apply, `Backspace` undo) |
| `T` | Switch between **Parchment** (light) and **Night Ink** (dark) themes |
| `Esc` | Close active dialog, drawing mode, or pop right-panel navigation stack |
| `?` | Open keyboard shortcuts reference |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Sources["Upstream Historical & Academic Data"]
        S1["Wikidata SPARQL + Wikipedia"]
        S2["Correlates of War (v4.0 / v4.1)"]
        S3["UCDP/PRIO ACD + BRD (v24.1)"]
        S4["Brecke Conflict Catalog (1400–2000)"]
        S5["Historiographical Backbone"]
        S6["Historical Basemaps (29 Eras)"]
    end

    subgraph ETL["Python ETL & Entity Resolution (pipeline/)"]
        E1["Chunked Connectors + Local Cache"]
        E2["4-Stage Entity Resolution Engine"]
        E3["Geometry Validation + Audit Log"]
        E1 --> E2 --> E3
    end

    subgraph Core["Spatial-Temporal Data Layer"]
        PG[("PostgreSQL 16 + PostGIS 3.4")]
        RD[("Redis 7")]
    end

    subgraph Serving["API & Vector Tile Serving"]
        API["FastAPI + asyncpg + PyArrow (:8000)"]
        MVT["Martin Rust Tile Server (:3001)"]
    end

    subgraph UI["Archival Cartography Workbench (frontend/, :5173)"]
        W1["MapLibre GL JS + deck.gl Stage"]
        W2["Era-Aligned SVG Timeline + ECharts"]
        W3["Faceted + Polygon Filter Engine"]
        W4["Dossier + Cytoscape Causal DAG + cmdk"]
    end

    Sources --> E1
    E3 --> PG
    PG --> API
    PG --> MVT
    RD -.-> API
    API --> UI
    MVT --> W1
```

---

## Corpus Coverage & Data Sources

Running the reproducible pipeline (`make etl`) reconciles **16,178 raw source records** into **15,448 canonical georeferenced conflicts** (`2601 BCE – 2026 CE`, **730** cross-source merges across **425** multi-source conflicts), **7,697 parent-linked child battles/campaigns**, **3,876 historical polities** (with **68** regime-succession lineages), **1,518 commanders**, **2,459 provenance estimates**, **71 causal graph edges**, and **7,144 named historical border polygons**.

| Source | Temporal Horizon | Contributed Records | Role |
| :--- | :--- | ---: | :--- |
| **Wikidata & Wikipedia** | 2601 BCE – 2026 CE | 13,774 | Global wars, campaigns, battles, sieges, coordinates (`P625`), hierarchies (`P361`), participants & commanders (`P710`/`P4791`), causal edges (`P1542`/`P1478`) |
| **Brecke Conflict Catalog** | 1400 – 2000 CE | 1,295 | Pre-industrial & modern conflict catalog contributing `1,198` empirical total & military fatality series |
| **Correlates of War (COW)** | 1816 – 2007 CE | 581 | Inter-/intra-/extra-state typologies, initiator flags, outcomes, `TransTo` escalations, state & non-state combatant battle deaths |
| **UCDP/PRIO ACD + BRD v24.1** | 1946 – 2023 CE | 296 | Post-WWII conflict IDs, incompatibilities, multi-year rebel actors, and empirical `bd_low`/`bd_best`/`bd_high` battle deaths |
| **Historiographical Backbone** | 2500 BCE – 2026 CE | 65 | Multi-polygon war theaters, causal DAG edges, structured *Casus Belli* / aftermath, Clodfelter/White fatality ranges |
| **Historical Basemaps** | 2000 BCE – 2010 CE | 7,144 polygons | 29 chronological world border snapshots linked to canonical polities and served via Martin MVT |

| Historical Era | Conflicts | Wars | Battles & Sieges |
| :--- | ---: | ---: | ---: |
| Bronze Age & Early Antiquity (`< 1200 BCE`) | 10 | 4 | 6 |
| Classical Antiquity (`1200 BCE – 499 CE`) | 906 | 177 | 620 |
| Post-Classical & Medieval (`500 – 1499 CE`) | 2,704 | 404 | 2,048 |
| Early Modern (`1500 – 1788 CE`) | 3,418 | 735 | 2,425 |
| Long 19th Century (`1789 – 1913 CE`) | 4,283 | 966 | 3,016 |
| Modern & Contemporary (`1914 – 2026 CE`) | 4,127 | 1,271 | 2,234 |

---

## Repository Structure

```text
.
├── run.sh                      # One-command full-stack launcher (Docker + migrations + ETL + API + UI)
├── Makefile                    # Developer targets (start, up, down, logs, migrate, etl, etl-audit, backend, frontend)
├── docker-compose.yml          # PostgreSQL 16 / PostGIS 3.4 (:5433), Redis 7 (:6380), Martin v0.15 MVT (:3001)
├── docs/screenshots/           # High-DPI workbench, dossier, analytics & comparison screenshots
├── infra/
│   ├── postgres/init.sql       # PostGIS, pg_trgm, btree_gist, uuid-ossp bootstrap
│   └── martin/config.yaml      # PostGIS MVT function auto-discovery & tile cache config
├── backend/                    # FastAPI + asyncpg + Alembic + PyArrow exports + pytest suite
│   ├── alembic/versions/       # Canonical spatial-temporal schema & PostGIS MVT SQL functions
│   ├── app/routers/            # conflicts, polities, analytics, exports
│   ├── app/services/           # Dynamic parameterized SQL filter builder & streaming exporters
│   └── tests/test_api.py       # End-to-end API, histogram edge-binning & spatial query tests
├── pipeline/                   # Reproducible multi-source ETL, polity lineage & entity resolution
│   ├── config/overrides.yaml   # Human-in-the-loop alias merge overrides
│   └── etl/                    # wikidata, cow, ucdp, brecke, borders, enrichment, polities_norm, resolve, hierarchy, loader
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind v4 + Radix UI + WebGL stack
│   ├── .env.example            # Optional CARTO Basemaps API key config
│   └── src/
│       ├── components/ui/      # Accessible design-system primitives (Dialog, Chip, RangeBar, StatCard, etc.)
│       ├── features/           # Modular domains: map, timeline, dossier, filters, index, analytics, compare, export, command
│       ├── layout/             # App shell: TopBar, NavRail, RightPanel (with navigation stack), BrandMark
│       ├── theme/              # Cartographic data palettes & live CSS-token reader (useThemeTokens)
│       ├── store/              # Narrow-selector Zustand store + full URL query synchronization
│       └── hooks/              # TanStack Query orchestration, global hotkeys & list virtualization
└── paper/
    ├── waratlas_paper.tex      # Scientific paper (methodology, data model, empirical audit, benchmarks)
    └── references.bib          # Academic BibTeX bibliography
```

---

## Quick Start

### Prerequisites
- **Docker** & **Docker Compose**
- **uv** (Python package/runtime manager; provisions Python 3.12 automatically)
- **Node.js 22+** & **npm**

### 1. Optional Basemap Configuration
CARTO raster basemaps work out of the box. If you have an enterprise CARTO key, copy the template:

```bash
cp frontend/.env.example frontend/.env
# Edit frontend/.env and set VITE_CARTO_API_KEY=<your_key>
```

### 2. Launch the Full Stack in One Command

```bash
./run.sh
# or:
make start
```

`run.sh` automatically:
1. Starts PostgreSQL/PostGIS (`:5433`), Redis (`:6380`), and Martin (`:3001`) via Docker Compose.
2. Applies Alembic PostGIS schema migrations.
3. Runs the multi-source historical ETL on first boot (pass `./run.sh --etl` to force a refresh).
4. Launches the FastAPI research backend (`http://localhost:8000`) and React WebGL workbench (`http://localhost:5173`).

Press `Ctrl+C` to stop the backend and frontend; run `make down` to stop Docker services.

### Manual Step-by-Step Commands

```bash
make up          # Start Postgres/PostGIS, Redis, and Martin containers
make migrate     # Apply Alembic spatial-temporal migrations
make etl         # Run full multi-source ETL & print coverage audit
make etl-audit   # Print PostGIS data coverage & provenance audit
make backend     # Run FastAPI backend on :8000
make frontend    # Run Vite React workbench on :5173
```

---

## API & Vector Tile Reference

Interactive OpenAPI documentation is served at `http://localhost:8000/docs`.

| Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | Service health and live conflict / polity / historical border counts |
| `GET /api/v1/conflicts/map` | Georeferenced conflict payload optimized for deck.gl (supports all filters + `bbox` + `polygon_geojson`) |
| `GET /api/v1/conflicts` | Paginated, sortable conflict directory |
| `GET /api/v1/conflicts/suggest` | Trigram & prefix autocomplete for the search bar and `⌘K` command palette |
| `GET /api/v1/conflicts/facets` | Live facet counts across granularity, era, region, type, drivers, outcomes, scope, sources, and top polities |
| `GET /api/v1/conflicts/histogram` | Dynamic temporal volume & fatality histogram (supports custom `edges=` era-weighted bin boundaries) |
| `GET /api/v1/conflicts/{id_or_slug}` | Full conflict dossier (Markdown narratives, multi-source estimates, belligerents, commanders, child battles, theater GeoJSON) |
| `GET /api/v1/conflicts/{id}/causal-graph` | Recursive CTE traversal (`depth=1..4`) of causal & hierarchical conflict edges |
| `GET /api/v1/conflicts/compare?ids=...` | Side-by-side dossier comparison payload |
| `GET /api/v1/polities` & `/polities/{id}` | Historical polity directory and empire/state conflict biography |
| `GET /api/v1/analytics/summary` | Live filtered/viewport aggregations (century trends, typologies, top belligerents, deadliest top-level wars) |
| `GET /api/v1/exports?format=csv\|geojson\|json\|parquet` | Streaming research export of the active filter query with citation metadata |
| `GET http://localhost:3001/mvt_historical_borders/{z}/{x}/{y}?year={Y}` | Martin PostGIS MVT vector tiles of historical borders for any year $Y \in [-2000, 2026]$ |

---

## Testing & Verification

Run the backend end-to-end integration test suite (covering health, faceted search, custom polygon `ST_Intersects`, era-edge histograms, dossiers, recursive causal graphs, analytics, polities, border snapshots, and CSV/GeoJSON/Parquet exports):

```bash
cd backend && uv run pytest -v
```

Run the frontend unit tests (era time-scale math, panel navigation stack, and URL query state serialization), TypeScript check, and production bundle build:

```bash
cd frontend
npm run test
npm run typecheck
npm run build
```

---

## Scientific Paper & Citation

A full technical paper detailing the formal spatial-temporal data model, 4-stage entity resolution algorithm, zoom-adaptive MVT tiling, empirical reporting-bias audit, and latency benchmarks is included in [`paper/waratlas_paper.tex`](paper/waratlas_paper.tex) with [`paper/references.bib`](paper/references.bib).

Compile locally (requires a TeX distribution such as TeX Live):

```bash
cd paper && pdflatex waratlas_paper.tex && bibtex waratlas_paper && pdflatex waratlas_paper.tex && pdflatex waratlas_paper.tex
```

```bibtex
@misc{waratlas2026,
  title  = {WarAtlas: A Provenance-Preserving Spatiotemporal Research Workbench and Multi-Source Knowledge Graph for Recorded Historical Armed Conflicts (3000 BCE--2026 CE)},
  author = {WarAtlas Research Project},
  year   = {2026}
}
```

---

## License & Upstream Data Attribution

WarAtlas uses a dual code/content licensing model (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)):

- **Software Source Code** (`backend/`, `frontend/`, `pipeline/`, `infra/`, `Makefile`, `docker-compose.yml`, `run.sh`): Licensed under the **[Apache License, Version 2.0](LICENSE)** (`Apache-2.0`).
- **Documentation, Manuscript & Curated Prose** (`paper/`, `docs/`, `README.md`, `pipeline/etl/sources/enrichment.py`): Licensed under **[Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/)** (`CC BY-SA 4.0`).
- **Upstream Datasets** (fetched locally at runtime into git-ignored `pipeline/data/raw/`): Retain their original terms and scholarly citation requirements — **Wikidata** (`CC0 1.0`), **Wikipedia** (`CC BY-SA 4.0`), **UCDP/PRIO & UCDP BRD** (`CC BY 4.0`), **Correlates of War** & **Peter Brecke Conflict Catalog** (open academic research with attribution), and **`aourednik/historical-basemaps`** (`GPL-3.0`).

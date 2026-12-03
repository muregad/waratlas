# WarAtlas

**A Provenance-Preserving Spatiotemporal Research Workbench & Multi-Source Knowledge Graph for Historical Armed Conflicts (2600 BCE – 2026 CE)**

[![PostgreSQL 16 + PostGIS 3.4](https://img.shields.io/badge/PostGIS-16%20%2F%203.4-336791?logo=postgresql&logoColor=white)](https://postgis.net/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React 19 + TypeScript](https://img.shields.io/badge/React%2019-TypeScript-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![MapLibre GL + deck.gl](https://img.shields.io/badge/WebGL-MapLibre%20%2B%20deck.gl-396CB2)](https://maplibre.org/)
[![Martin MVT](https://img.shields.io/badge/Vector%20Tiles-Martin%20MVT-E04E39)](https://martin.maplibre.org/)

---

## Overview

**WarAtlas** bridges quantitative political science datasets (**Correlates of War**, **UCDP/PRIO**) and encyclopedic historical knowledge graphs (**Wikidata / Wikipedia**) with **time-synced historical political borders** (`2000 BCE – 2010 CE`) inside a single GPU-accelerated research workbench.

Rather than flattening disputed history into a single unattributed number on a modern basemap, WarAtlas preserves:
- **Multi-source provenance & uncertainty** (comparing low/best/high fatality estimates across datasets side-by-side with full citations),
- **Strict conflict hierarchies** (`War → Theater/Campaign → Battle/Siege`) to prevent double-counting in mortality analytics,
- **Signed astronomical BCE/CE interval indexing** (`int4range` GiST) with explicit dating precision (`exact`, `month`, `year`, `decade`, `century`, `circa`), and
- **Auditable entity resolution** logging every cross-source merge across all ingested datasets.

---

## Key Capabilities

- **GPU-Accelerated Multi-Layer Cartography**: MapLibre GL JS + deck.gl rendering scaled conflict markers, log-weighted fatality heatmaps, multi-polygon war theaters, chronological battle-sequence arcs, Mercator / 3D Globe projections, and Cartographic Dark / Physical Relief / Archival Voyager basemaps.
- **Time-Synced Historical Borders (MVT)**: Dynamic PostGIS `ST_AsMVT` vector tiles served via **Martin** across **29 chronological snapshots** (`2000 BCE – 2010 CE`, `11,234` polygons) with zoom-adaptive topology simplification (`0.3–0.5 ms` warm-cache latency).
- **Piecewise Era-Weighted & Linear Timeline**: Scrub single years or ranges across five millennia without compressing modern history into a sliver, backed by a live 110-bin ECharts conflict/fatality histogram and variable-speed historical playback.
- **Deep Faceted & Custom Spatial Polygon Filtering**: Filter across granularity, conflict type, causal drivers, belligerent polities, fatality tiers (`low / best / high`), duration, epistemic certainty threshold, provenance source, full-text/trigram search, or **draw any arbitrary polygon on the map** (`ST_Intersects`)—all synced to shareable URLs.
- **Expandable Research Dossier & Causal Graph**: Slide-over to full-screen inspector featuring *Casus Belli* & aftermath narratives, side-by-side multi-source estimate tables, polity cross-filtering, chronological **Spatial Battle Stepper**, and an interactive **Cytoscape.js Causal Network** (*Preceded By / Triggered / Part Of*).
- **Synchronized Analytics, Comparison & Data Export**: Live viewport-synced charts, 2–4 conflict side-by-side comparison modal, and one-click filtered exports in **CSV, GeoJSON, JSON, and Apache Parquet** bundled with BibTeX citations.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Sources["Upstream Historical & Academic Data"]
        S1["Wikidata SPARQL + Wikipedia"]
        S2["Correlates of War (v4.0 / v4.1)"]
        S3["UCDP/PRIO ACD (v24.1)"]
        S4["Historiographical Backbone"]
        S5["Historical Basemaps (29 Eras)"]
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

    subgraph UI["Research Workbench (frontend/, :5173)"]
        W1["MapLibre GL JS + deck.gl"]
        W2["Era-Weighted Timeline + ECharts"]
        W3["Faceted + Polygon Filter Engine"]
        W4["Expandable Dossier + Cytoscape DAG"]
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

Running the reproducible pipeline (`make etl`) reconciles **14,730 raw source records** into **14,288 canonical georeferenced conflicts** (`2600 BCE – 2026 CE`), **6,391 parent-linked child battles/campaigns**, **2,363 historical polities**, **954 provenance estimates**, and **11,234 historical border polygons**.

| Source | Temporal Horizon | Contributed Records | Role |
| :--- | :--- | ---: | :--- |
| **Wikidata & Wikipedia** | 2600 BCE – 2026 CE | 13,453 | Global wars, campaigns, battles, sieges, coordinates (`P625`), hierarchies (`P361`), participants (`P710`) |
| **Correlates of War (COW)** | 1816 – 2007 CE | 586 | Standardized inter-/intra-/extra-state typologies, initiator flags, outcomes, military battle deaths |
| **UCDP/PRIO ACD v24.1** | 1946 – 2023 CE | 277 | Post-WWII conflict IDs, intensity tiers, territorial/governmental incompatibilities |
| **Historiographical Backbone** | 2500 BCE – 2026 CE | 65 | Multi-polygon war theaters, causal DAG edges, structured *Casus Belli* / aftermath, low/best/high ranges |
| **Historical Basemaps** | 2000 BCE – 2010 CE | 11,234 polygons | 29 chronological world border snapshots served via Martin MVT |

| Historical Era | Conflicts | Wars | Battles & Sieges | Mean Certainty |
| :--- | ---: | ---: | ---: | ---: |
| Bronze Age & Early Antiquity (`< 1200 BCE`) | 11 | 5 | 6 | 0.505 |
| Classical Antiquity (`1200 BCE – 499 CE`) | 890 | 174 | 609 | 0.643 |
| Post-Classical & Medieval (`500 – 1499 CE`) | 2,548 | 300 | 1,998 | 0.778 |
| Early Modern (`1500 – 1788 CE`) | 2,928 | 342 | 2,344 | 0.914 |
| Long 19th Century (`1789 – 1913 CE`) | 3,897 | 653 | 2,931 | 0.919 |
| Modern & Contemporary (`1914 – 2026 CE`) | 4,014 | 1,205 | 2,181 | 0.928 |

---

## Repository Structure

```text
.
├── run.sh                      # One-command full-stack launcher (Docker + migrations + ETL + API + UI)
├── Makefile                    # Developer targets (start, up, down, migrate, etl, etl-audit, backend, frontend)
├── docker-compose.yml          # PostgreSQL 16 / PostGIS 3.4, Redis 7, Martin v0.15 MVT server
├── infra/
│   ├── postgres/init.sql       # PostGIS, pg_trgm, btree_gist, uuid-ossp bootstrap
│   └── martin/config.yaml      # PostGIS MVT function auto-discovery & 256MB cache config
├── backend/                    # FastAPI + asyncpg + Alembic + PyArrow exports + pytest suite
│   ├── alembic/versions/       # Canonical spatial-temporal schema & PostGIS MVT SQL functions
│   ├── app/routers/            # conflicts, polities, analytics, exports
│   ├── app/services/           # Dynamic parameterized SQL filter builder & streaming exporters
│   └── tests/test_api.py       # End-to-end API & spatial query integration tests
├── pipeline/                   # Reproducible multi-source ETL & 4-stage entity resolution
│   ├── config/overrides.yaml   # Human-in-the-loop alias merge overrides
│   └── etl/                    # wikidata, cow, ucdp, borders, enrichment, resolve, loader, audit
├── frontend/                   # React 19 + TypeScript + Vite + MapLibre + deck.gl + ECharts + Cytoscape
│   ├── .env.example            # Optional CARTO Basemaps API key config
│   └── src/components/         # MapCanvas, TimelineDock, FilterSidebar, ConflictDrawer, CausalGraphView, etc.
└── paper/
    ├── waratlas_paper.tex      # Rigorous scientific paper (methodology, data model, empirical audit, benchmarks)
    └── references.bib          # Academic BibTeX bibliography
```

---

## Quick Start

### Prerequisites
- **Docker** & **Docker Compose**
- **uv** (Python package/runtime manager, manages Python 3.12 automatically)
- **Node.js 22+** & **npm**

### 1. Optional Basemap Configuration
To remove CARTO watermark tiles on the Dark and Archival basemaps, copy the template and add your CARTO API key:

```bash
cp frontend/.env.example frontend/.env
# Edit frontend/.env and set VITE_CARTO_API_KEY=<your_key>
```

### 2. Launch Everything in One Command

```bash
./run.sh
# or:
make start
```

`run.sh` automatically:
1. Starts PostgreSQL/PostGIS, Redis, and Martin via Docker Compose.
2. Applies Alembic PostGIS schema migrations.
3. Runs the multi-source ETL automatically on first boot (pass `./run.sh --etl` to force a fresh ETL run).
4. Starts the FastAPI backend (`http://localhost:8000`) and React WebGL workbench (`http://localhost:5173`).

Press `Ctrl+C` to stop the backend and frontend; run `make down` to stop Docker containers.

### Manual Step-by-Step Commands

```bash
make up          # Start Postgres/PostGIS, Redis, Martin
make migrate     # Apply Alembic spatial-temporal migrations
make etl         # Run full multi-source ETL & print coverage audit
make etl-audit   # Print PostGIS data coverage & provenance audit
make backend     # Run FastAPI backend on :8000
make frontend    # Run Vite React frontend on :5173
```

---

## API & Vector Tile Reference

Interactive OpenAPI documentation is available at `http://localhost:8000/docs`.

| Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | Service health and live conflict / polity / historical border counts |
| `GET /api/v1/conflicts/map` | Georeferenced conflict payload optimized for deck.gl (supports all filters + `bbox` + `polygon_geojson`) |
| `GET /api/v1/conflicts` | Paginated, sortable conflict directory |
| `GET /api/v1/conflicts/facets` | Live facet counts across granularity, era, region, type, drivers, outcomes, scope, sources, and top polities |
| `GET /api/v1/conflicts/histogram` | Dynamic $N$-bin temporal volume & fatality histogram (ignoring active brush window for context) |
| `GET /api/v1/conflicts/{id_or_slug}` | Full expandable conflict dossier (narratives, multi-source estimates, belligerents, commanders, child battles, theater GeoJSON) |
| `GET /api/v1/conflicts/{id}/causal-graph` | Recursive CTE traversal (`depth=1..4`) of causal & hierarchical conflict edges |
| `GET /api/v1/conflicts/compare?ids=...` | Side-by-side dossier comparison for up to 6 conflicts |
| `GET /api/v1/polities` & `/polities/{id}` | Historical polity directory and empire/state conflict biography |
| `GET /api/v1/analytics/summary` | Live filtered/viewport aggregations (century trends, typologies, top belligerents, deadliest top-level wars) |
| `GET /api/v1/exports?format=csv\|geojson\|json\|parquet` | Streaming research export of the exact active filter query with BibTeX metadata |
| `GET http://localhost:3001/mvt_historical_borders/{z}/{x}/{y}?year={Y}` | Martin PostGIS MVT vector tiles of historical borders for any year $Y \in [-2000, 2026]$ |

---

## Testing & Verification

Run the backend end-to-end integration test suite (covering health, faceted search, custom polygon `ST_Intersects`, dossiers, recursive causal graphs, analytics, polities, border snapshots, and CSV/GeoJSON/Parquet exports):

```bash
cd backend && uv run pytest -v
```

Verify the frontend TypeScript & production bundle build:

```bash
cd frontend && npm run build
```

---

## Scientific Paper & Citation

A full technical paper detailing the formal spatial-temporal data model, 4-stage entity resolution algorithm, zoom-adaptive MVT tiling, empirical reporting-bias audit, and latency benchmarks is included in [`paper/waratlas_paper.tex`](paper/waratlas_paper.tex) with [`paper/references.bib`](paper/references.bib).

Compile locally (requires a TeX distribution such as TeX Live or Overleaf):

```bash
cd paper && pdflatex waratlas_paper.tex && bibtex waratlas_paper && pdflatex waratlas_paper.tex && pdflatex waratlas_paper.tex
```

```bibtex
@misc{waratlas2026,
  title  = {WarAtlas: A Provenance-Preserving Spatiotemporal Research Workbench and Multi-Source Knowledge Graph for Recorded Historical Armed Conflicts (2600 BCE--2026 CE)},
  author = {WarAtlas Research Project},
  year   = {2026}
}
```

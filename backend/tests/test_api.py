from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_health_and_core_endpoints():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.get("/api/health")
            assert r.status_code == 200
            body = r.json()
            assert body["status"] == "ok"
            assert body["conflicts"] > 0

            # Map payload with BCE–Present interval
            r_map = await client.get("/api/v1/conflicts/map", params={"start_year": -3000, "end_year": 2026})
            assert r_map.status_code == 200
            assert r_map.json()["total"] > 0

            # Facets & Histogram
            r_fac = await client.get("/api/v1/conflicts/facets")
            assert r_fac.status_code == 200
            assert len(r_fac.json()["eras"]) >= 4

            r_hist = await client.get("/api/v1/conflicts/histogram", params={"bins": 40})
            assert r_hist.status_code == 200
            assert len(r_hist.json()["bins"]) > 10

            # Landmark dossier + causal graph
            r_dos = await client.get("/api/v1/conflicts/second-world-war")
            assert r_dos.status_code == 200
            dos = r_dos.json()
            assert dos["name"] == "World War II"
            assert len(dos["belligerents"]) >= 4
            assert len(dos["estimates"]) >= 1
            assert dos["theater_geojson"] is not None

            r_graph = await client.get("/api/v1/conflicts/first-world-war/causal-graph")
            assert r_graph.status_code == 200
            assert len(r_graph.json()["nodes"]) >= 3

            # Analytics summary
            r_ana = await client.get("/api/v1/analytics/summary")
            assert r_ana.status_code == 200
            assert r_ana.json()["total_conflicts"] > 0

            # Spatial polygon filter (Western Europe box)
            poly = '{"type":"Polygon","coordinates":[[[-5,42],[15,42],[15,54],[-5,54],[-5,42]]]}'
            r_poly = await client.get("/api/v1/conflicts/map", params={"polygon_geojson": poly})
            assert r_poly.status_code == 200
            assert r_poly.json()["total"] > 0

            # Polities directory & historical border snapshots
            r_pol = await client.get("/api/v1/polities", params={"limit": 20})
            assert r_pol.status_code == 200
            assert len(r_pol.json()) > 5

            r_hb = await client.get("/api/v1/borders/snapshots")
            assert r_hb.status_code == 200
            assert len(r_hb.json()["snapshots"]) >= 10

            # Research exports (CSV, GeoJSON, Parquet)
            for fmt in ("csv", "geojson", "parquet"):
                r_exp = await client.get("/api/v1/exports", params={"format": fmt, "limit": 50})
                assert r_exp.status_code == 200
                assert len(r_exp.content) > 20

from __future__ import annotations

import csv
import io
import json
from typing import Any

import pyarrow as pa
import pyarrow.parquet as pq


def rows_to_csv(rows: list[dict[str, Any]]) -> bytes:
    buf = io.StringIO()
    if not rows:
        return b""
    fieldnames = list(rows[0].keys())
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for r in rows:
        clean = {
            k: ("; ".join(map(str, v)) if isinstance(v, list) else v)
            for k, v in r.items()
        }
        writer.writerow(clean)
    return buf.getvalue().encode("utf-8")


def rows_to_geojson(rows: list[dict[str, Any]], metadata: dict[str, Any]) -> bytes:
    features: list[dict[str, Any]] = []
    for r in rows:
        lon = r.get("lon")
        lat = r.get("lat")
        geom = (
            {"type": "Point", "coordinates": [lon, lat]}
            if lon is not None and lat is not None
            else None
        )
        props = {k: v for k, v in r.items() if k not in ("lon", "lat")}
        features.append({"type": "Feature", "geometry": geom, "properties": props})
    fc = {
        "type": "FeatureCollection",
        "metadata": metadata,
        "features": features,
    }
    return json.dumps(fc, ensure_ascii=False, indent=2).encode("utf-8")


def rows_to_json(rows: list[dict[str, Any]], metadata: dict[str, Any]) -> bytes:
    payload = {
        "metadata": metadata,
        "count": len(rows),
        "records": rows,
    }
    return json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")


def rows_to_parquet(rows: list[dict[str, Any]]) -> bytes:
    if not rows:
        table = pa.table({"id": pa.array([], type=pa.string())})
    else:
        columns: dict[str, list[Any]] = {k: [] for k in rows[0].keys()}
        for r in rows:
            for k, v in r.items():
                if isinstance(v, list):
                    columns[k].append("; ".join(map(str, v)))
                else:
                    columns[k].append(v)
        table = pa.table(columns)
    sink = io.BytesIO()
    pq.write_table(table, sink, compression="snappy")
    return sink.getvalue()

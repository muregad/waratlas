#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

RUN_ETL=false
for arg in "$@"; do
  case "$arg" in
    --etl) RUN_ETL=true ;;
    --help|-h)
      echo "Usage: ./run.sh [--etl]"
      echo "  --etl    Force re-running the historical ETL pipeline before starting"
      exit 0
      ;;
  esac
done

echo "==> [1/5] Starting PostgreSQL/PostGIS, Redis, and Martin tile server..."
docker compose up -d postgres redis

echo "==> Waiting for PostgreSQL/PostGIS to be healthy..."
until docker exec waratlas_postgres pg_isready -U waratlas -d waratlas >/dev/null 2>&1; do
  sleep 1
done

echo "==> [2/5] Applying PostGIS database migrations..."
(cd backend && uv run alembic upgrade head)

echo "==> Ensuring Martin MVT tile server is running..."
docker compose up -d martin

CONFLICT_COUNT="$(docker exec waratlas_postgres psql -U waratlas -d waratlas -tAc "SELECT COUNT(*) FROM conflicts;" 2>/dev/null || echo "0")"
if [[ "$RUN_ETL" == "true" || "${CONFLICT_COUNT:-0}" -eq 0 ]]; then
  echo "==> [3/5] Running multi-source historical ETL pipeline..."
  (cd pipeline && uv run waratlas-etl run-all)
else
  echo "==> [3/5] Database already populated ($CONFLICT_COUNT conflicts). Skipping ETL (pass --etl to refresh)."
fi

cleanup() {
  echo ""
  echo "==> Shutting down backend & frontend..."
  [[ -n "${BACKEND_PID:-}" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  [[ -n "${FRONTEND_PID:-}" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "==> [4/5] Starting FastAPI research backend on http://localhost:8000 ..."
(cd backend && uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload) &
BACKEND_PID=$!

echo "==> [5/5] Starting React WebGL workbench on http://localhost:5173 ..."
(cd frontend && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "=============================================================="
echo "  WarAtlas is running!"
echo "  - Workbench UI:  http://localhost:5173"
echo "  - API Docs:      http://localhost:8000/docs"
echo "  - Vector Tiles:  http://localhost:3001/catalog"
echo "  Press Ctrl+C to stop backend & frontend."
echo "=============================================================="
echo ""

wait "$BACKEND_PID" "$FRONTEND_PID"

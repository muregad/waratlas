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
# Remove stale containers if the project folder was moved/renamed from another Compose project
for cname in waratlas_postgres waratlas_redis waratlas_martin; do
  if docker ps -a --format '{{.Names}}' | grep -qx "$cname"; then
    proj="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$cname" 2>/dev/null || true)"
    workdir="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$cname" 2>/dev/null || true)"
    if [[ "$proj" != "waratlas" || "$workdir" != "$ROOT_DIR" ]]; then
      echo "    Removing stale container $cname (old path: ${workdir:-unknown})..."
      docker rm -f "$cname" >/dev/null 2>&1 || true
    fi
  fi
done

# Preserve existing PostGIS data if migrating from the old 'to_be_decided' folder name
if docker volume inspect to_be_decided_pgdata >/dev/null 2>&1 && ! docker volume inspect waratlas_pgdata >/dev/null 2>&1; then
  echo "    Migrating existing PostGIS data volume (to_be_decided_pgdata -> waratlas_pgdata)..."
  docker volume create waratlas_pgdata >/dev/null
  docker run --rm -v to_be_decided_pgdata:/from:ro -v waratlas_pgdata:/to alpine sh -c "cp -a /from/. /to/"
fi

docker compose up -d postgres redis

echo "==> Waiting for PostgreSQL/PostGIS to be healthy..."
until docker exec waratlas_postgres pg_isready -U waratlas -d waratlas >/dev/null 2>&1; do
  sleep 1
done

# Auto-heal Python virtualenvs if the directory was moved (fixes stale script shebangs)
if [[ -d "backend/.venv" ]] && ! (cd backend && uv run alembic --version >/dev/null 2>&1); then
  echo "    Rebuilding backend/.venv after folder move..."
  rm -rf backend/.venv
  (cd backend && uv sync)
fi
if [[ -d "pipeline/.venv" ]] && ! (cd pipeline && uv run waratlas-etl --help >/dev/null 2>&1); then
  echo "    Rebuilding pipeline/.venv after folder move..."
  rm -rf pipeline/.venv
  (cd pipeline && uv sync)
fi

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

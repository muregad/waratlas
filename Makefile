.PHONY: start up down logs migrate etl etl-audit backend frontend test

start:
	./run.sh

up:
	docker compose up -d

down:
	docker compose down

logs:
	docker compose logs -f

migrate:
	cd backend && uv run alembic upgrade head

etl:
	cd pipeline && uv run waratlas-etl run-all

etl-audit:
	cd pipeline && uv run waratlas-etl audit

backend:
	cd backend && uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

frontend:
	cd frontend && npm run dev

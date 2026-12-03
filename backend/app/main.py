from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import ORJSONResponse

from app.config import settings
from app.db import close_db, get_pool, init_db
from app.routers import analytics, conflicts, exports, polities


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    await init_db()
    yield
    await close_db()


app = FastAPI(
    title="WarAtlas — Historical Conflicts Research & Visualization API",
    version="1.0.0",
    default_response_class=ORJSONResponse,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(conflicts.router)
app.include_router(polities.router)
app.include_router(analytics.router)
app.include_router(exports.router)


@app.get("/api/health", tags=["health"])
async def health() -> dict[str, object]:
    pool = get_pool()
    async with pool.acquire() as conn:
        conflict_count = await conn.fetchval("SELECT COUNT(*) FROM conflicts")
        border_count = await conn.fetchval("SELECT COUNT(*) FROM historical_borders")
        polity_count = await conn.fetchval("SELECT COUNT(*) FROM polities")
    return {
        "status": "ok",
        "conflicts": int(conflict_count or 0),
        "polities": int(polity_count or 0),
        "historical_border_polygons": int(border_count or 0),
        "martin_url": settings.martin_url,
    }

from __future__ import annotations

import asyncpg
import redis.asyncio as aioredis

from app.config import settings

_pool: asyncpg.Pool | None = None
_redis: aioredis.Redis | None = None


async def init_db() -> None:
    global _pool, _redis
    _pool = await asyncpg.create_pool(
        dsn=settings.database_url,
        min_size=4,
        max_size=24,
        command_timeout=30,
    )
    try:
        _redis = aioredis.from_url(settings.redis_url, decode_responses=False)
        await _redis.ping()
    except Exception:
        _redis = None


async def close_db() -> None:
    global _pool, _redis
    if _pool is not None:
        await _pool.close()
        _pool = None
    if _redis is not None:
        await _redis.aclose()
        _redis = None


def get_pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database pool not initialized")
    return _pool


def get_redis() -> aioredis.Redis | None:
    return _redis

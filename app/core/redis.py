from __future__ import annotations

from redis.asyncio import Redis, from_url

from app.core.config import settings

_client: Redis | None = None


def get_redis_client() -> Redis:
    global _client
    if _client is None:
        _client = from_url(settings.REDIS_URL, decode_responses=True)
    return _client


async def close_redis_client() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


async def redis_healthcheck() -> bool:
    try:
        client = get_redis_client()
        return bool(await client.ping())
    except Exception:  # noqa: BLE001 - health checks must never raise
        return False

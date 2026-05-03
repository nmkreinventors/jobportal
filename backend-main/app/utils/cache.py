"""
Redis-backed cache utilities.

Design:
- get_redis() returns a shared Redis connection-pool client, or None when
  REDIS_URL is not configured (falls back to the caller's in-process cache).
- cache_get / cache_set / cache_delete are thin wrappers that swallow all
  Redis errors so a Redis outage never takes down the API.
- The module is imported lazily so tests that don't configure REDIS_URL work
  without a running Redis instance.
"""
import json
import logging
from typing import Any

from ..config import settings

logger = logging.getLogger(__name__)

_redis_client = None


def get_redis():
    """
    Return a Redis client or None.

    The client is created once per process (connection-pool backed).
    Returns None if REDIS_URL is not configured.
    """
    global _redis_client
    if _redis_client is not None:
        return _redis_client
    if not settings.REDIS_URL:
        return None
    try:
        import redis  # noqa: PLC0415

        _redis_client = redis.Redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
            retry_on_timeout=True,
            health_check_interval=30,
        )
        _redis_client.ping()  # fail fast if URL is wrong
        logger.info("Redis connected: %s", settings.REDIS_URL.split("@")[-1])
    except Exception as exc:
        logger.warning("Redis unavailable — falling back to in-process cache: %s", exc)
        _redis_client = None
    return _redis_client


def cache_get(key: str) -> Any | None:
    """Return a cached value or None (on cache miss *or* Redis error)."""
    client = get_redis()
    if client is None:
        return None
    try:
        raw = client.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception as exc:
        logger.warning("Redis GET error for '%s': %s", key, exc)
        return None


def cache_set(key: str, value: Any, ttl: int = 300) -> None:
    """Store a JSON-serialisable value with a TTL (seconds)."""
    client = get_redis()
    if client is None:
        return
    try:
        client.setex(key, ttl, json.dumps(value, default=str))
    except Exception as exc:
        logger.warning("Redis SET error for '%s': %s", key, exc)


def cache_delete(key: str) -> None:
    """Invalidate a cache key."""
    client = get_redis()
    if client is None:
        return
    try:
        client.delete(key)
    except Exception as exc:
        logger.warning("Redis DELETE error for '%s': %s", key, exc)


def cache_delete_pattern(pattern: str) -> None:
    """Delete all keys matching a glob pattern (use sparingly — O(N) scan)."""
    client = get_redis()
    if client is None:
        return
    try:
        keys = client.keys(pattern)
        if keys:
            client.delete(*keys)
    except Exception as exc:
        logger.warning("Redis pattern-delete error for '%s': %s", pattern, exc)

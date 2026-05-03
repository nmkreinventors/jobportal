"""
Database layer with read-replica routing.

Write DB (DATABASE_URL):
  All INSERT / UPDATE / DELETE operations go here.
  Also the default for all operations when no read replica is configured.

Read replica (DATABASE_URL_READ):
  SELECT-only traffic routed here when DATABASE_URL_READ is set.
  Typical setup: RDS Multi-AZ with a reader endpoint.
  Falls back to the write DB when not configured.

Usage in route handlers:
  - get_db()       -> write session (default — safe for all operations)
  - get_read_db()  -> read-only session (use for expensive SELECT-only endpoints)
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

from .config import settings

# ── Write engine ────────────────────────────────────────────────────────────────
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,           # drop stale connections before use
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT,
    pool_recycle=settings.DB_POOL_RECYCLE,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

# ── Read engine (read replica) ─────────────────────────────────────────────────
_read_url = settings.DATABASE_URL_READ or settings.DATABASE_URL

_read_engine = create_engine(
    _read_url,
    pool_pre_ping=True,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT,
    pool_recycle=settings.DB_POOL_RECYCLE,
)

ReadSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=_read_engine,
)

Base = declarative_base()


# ── FastAPI dependency: write session ──────────────────────────────────────────

def get_db():
    """Yield a write-capable DB session. Use for all mutating operations."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ── FastAPI dependency: read session ───────────────────────────────────────────

def get_read_db():
    """
    Yield a read-only DB session routed to the read replica.

    Use this for expensive SELECT-only endpoints (job listings, candidate search,
    admin dashboards) to offload read traffic from the primary DB instance.

    Do NOT use this session for INSERT / UPDATE / DELETE — those must go through
    get_db() to reach the primary instance.
    """
    db = ReadSessionLocal()
    try:
        yield db
    finally:
        db.close()

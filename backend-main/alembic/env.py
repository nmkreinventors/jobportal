"""
Alembic environment configuration.

Reads DATABASE_URL from pydantic-settings (respects .env file).
Supports both online (live DB) and offline (SQL script generation) modes.

Usage:
  # Apply all pending migrations
  alembic upgrade head

  # Rollback one migration
  alembic downgrade -1

  # Auto-generate a new migration from model changes
  alembic revision --autogenerate -m "add index on applications"

  # Print SQL without running it (dry-run)
  alembic upgrade head --sql
"""
from logging.config import fileConfig

from sqlalchemy import engine_from_config, pool
from alembic import context

# ── Load app settings and models ───────────────────────────────────────────────
# Models must be imported so their metadata is populated for autogenerate.
import sys
import os

# Allow running alembic from the project root
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.config import settings  # noqa: E402
from app.db import Base  # noqa: E402
import app.models  # noqa: E402, F401  — registers all ORM models on Base.metadata

# ── Alembic config ─────────────────────────────────────────────────────────────
config = context.config

# Override sqlalchemy.url with the value from pydantic-settings
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)

# Set up Python logging from alembic.ini [loggers] section
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


# ── Offline mode (generates SQL script, no live DB needed) ────────────────────

def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


# ── Online mode (connects to the live DB) ─────────────────────────────────────

def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,  # don't pool during migrations
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

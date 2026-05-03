"""
FastAPI application entry point — production-ready for millions of users.

Scaling features:
- Redis-backed rate limiting: counters are shared across all ECS tasks.
  Falls back to in-process memory when REDIS_URL is not configured.
- Structured JSON logging: compatible with CloudWatch Logs Insights queries.
- /health endpoint: verifies DB + Redis liveness for ALB / ECS health checks.
- CORS configured from ALLOWED_ORIGINS env var.
- Global 500 handler: never leaks stack traces to clients.
"""
import logging
import logging.config

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from sqlalchemy import text

from .config import settings
from .db import SessionLocal, engine
from . import models

# ── Routers ────────────────────────────────────────────────────────────────────
from .auth_api import router as auth_router
from .jops_api import router as jobs_router
from .candidate_api import router as candidate_router
from .recruiter_api import router as recruiter_router
from .application_api import router as application_router
from .interview_api import router as interview_router
from .interviewer_api import router as interviewer_router
from .notification_api import router as notification_router
from .resume_api import router as resume_router
from .skills_api import router as skills_router
from .admin_api import router as admin_router
from .job_description_api import router as job_descriptions_router
from .job_application_forms_api import router as job_application_forms_router
from .job_share_api import router as job_share_router

# ── Logging ────────────────────────────────────────────────────────────────────
if settings.LOG_JSON:
    # JSON format for CloudWatch Logs Insights (production)
    logging.config.dictConfig(
        {
            "version": 1,
            "disable_existing_loggers": False,
            "formatters": {
                "json": {
                    "()": "pythonjsonlogger.jsonlogger.JsonFormatter",
                    "format": "%(asctime)s %(levelname)s %(name)s %(message)s",
                }
            },
            "handlers": {
                "console": {
                    "class": "logging.StreamHandler",
                    "formatter": "json",
                }
            },
            "root": {"level": "INFO", "handlers": ["console"]},
        }
    )
else:
    # Human-readable format for local development
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

logger = logging.getLogger(__name__)

# ── Startup migrations ─────────────────────────────────────────────────────────
def _run_migrations():
    """Add new columns to existing tables without dropping data (idempotent)."""
    migrations = [
        # candidate_profiles table
        "ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS youtube_url VARCHAR(500)",
        "ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS blog_url VARCHAR(500)",
        "ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS certifications_data JSON",
        # recruiters table
        "ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS bio TEXT",
        "ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR(500)",
        "ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS profile_picture VARCHAR(500)",
        # interviews — multiple rounds + feedback
        "ALTER TABLE interviews ADD COLUMN IF NOT EXISTS round_number INTEGER NOT NULL DEFAULT 1",
        "ALTER TABLE interviews ADD COLUMN IF NOT EXISTS feedback TEXT",
        "ALTER TABLE interviews ADD COLUMN IF NOT EXISTS notes TEXT",
        "ALTER TABLE interviews ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ",
        # applications — AI scoring + recruiter scratch pad
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS ai_score FLOAT",
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS ai_score_reason TEXT",
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS recruiter_notes TEXT",
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS ai_strengths TEXT",
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS ai_gaps TEXT",
        "ALTER TABLE applications ADD COLUMN IF NOT EXISTS ai_overall_assessment TEXT",
    ]
    with engine.connect() as conn:
        for stmt in migrations:
            try:
                conn.execute(text(stmt))
            except Exception as exc:
                logger.warning("Migration skipped (%s): %s", stmt.split()[5], exc)
        conn.commit()

def _merge_companies_by_domain():
    """
    Merge recruiters (and their jobs) that share the same email domain into
    one canonical Company row.  Fixes the case where each recruiter signup
    created a separate Company, preventing teammates from seeing each other.
    Idempotent — safe to run on every startup.
    """
    from collections import defaultdict
    from .models import Recruiter, Job

    with SessionLocal() as db:
        # Load all recruiters together with their user rows
        recruiters = (
            db.query(Recruiter)
            .join(Recruiter.user)
            .all()
        )

        # Group by lowercase email domain
        domain_groups: dict[str, list] = defaultdict(list)
        for r in recruiters:
            if r.user and r.user.email and "@" in r.user.email:
                domain = r.user.email.split("@")[1].lower()
                domain_groups[domain].append(r)

        for domain, group in domain_groups.items():
            if len(group) <= 1:
                continue  # nothing to merge

            # Use the lexicographically smallest company_id as canonical
            canonical_id = min(str(r.company_id) for r in group)

            for r in group:
                if str(r.company_id) == canonical_id:
                    continue
                old_id = r.company_id
                r.company_id = canonical_id
                # Also re-point any jobs that still reference the old company
                db.query(Job).filter(Job.company_id == old_id, Job.recruiter_id == r.id).update(
                    {"company_id": canonical_id}, synchronize_session=False
                )
                logger.info(
                    "Merged company for recruiter %s (domain=%s, old=%s → new=%s)",
                    r.user.email, domain, old_id, canonical_id,
                )

        db.commit()


# ── Rate limiter ───────────────────────────────────────────────────────────────
# Use Redis storage when available so limits are shared across ECS tasks.
# Without Redis, each task has its own counter — limits are per-process only.
def _build_limiter() -> Limiter:
    if settings.REDIS_URL:
        try:
            logger.info("SlowAPI using Redis rate-limit storage")
            return Limiter(
                key_func=get_remote_address,
                default_limits=["200/minute"],
                storage_uri=settings.REDIS_URL,
            )
        except Exception as exc:
            logger.warning("Redis unavailable for rate-limit storage, using in-memory: %s", exc)
    return Limiter(key_func=get_remote_address, default_limits=["200/minute"])


limiter = _build_limiter()

# ── Create tables + run column migrations ──────────────────────────────────────
if settings.ENVIRONMENT != "production":
    models.Base.metadata.create_all(bind=engine)

_run_migrations()
_merge_companies_by_domain()

# ── App ────────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Recruitment Portal API",
    version="1.0.0",
    docs_url="/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url="/redoc" if settings.ENVIRONMENT != "production" else None,
)

# Attach rate limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

# CORS — restrict origins in production via ALLOWED_ORIGINS env var
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.ALLOWED_ORIGINS.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ────────────────────────────────────────────────────────────────────
app.include_router(auth_router)
app.include_router(jobs_router)
app.include_router(candidate_router)
app.include_router(application_router)
app.include_router(interview_router)
app.include_router(interviewer_router)
app.include_router(notification_router)
app.include_router(resume_router)
app.include_router(skills_router)
app.include_router(admin_router)
app.include_router(job_descriptions_router)
app.include_router(job_application_forms_router)
app.include_router(job_share_router)
app.include_router(recruiter_router)


# ── Health check ───────────────────────────────────────────────────────────────

@app.get("/health", tags=["Health"])
def health_check():
    """
    Liveness probe used by ALB / ECS.
    Verifies DB and (optionally) Redis connections before returning 200.
    """
    checks: dict = {}
    ok = True

    # DB check
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        checks["db"] = "ok"
    except Exception as exc:
        logger.error("Health check DB failure: %s", exc)
        checks["db"] = "unavailable"
        ok = False
    finally:
        db.close()

    # Redis check (only when configured)
    if settings.REDIS_URL:
        from .utils.cache import get_redis  # noqa: PLC0415

        client = get_redis()
        if client:
            try:
                client.ping()
                checks["redis"] = "ok"
            except Exception as exc:
                logger.warning("Health check Redis failure: %s", exc)
                checks["redis"] = "unavailable"
                # Redis failure is a warning, not fatal — app can still serve
        else:
            checks["redis"] = "unavailable"

    status_code = 200 if ok else 503
    return JSONResponse(
        status_code=status_code,
        content={"status": "ok" if ok else "degraded", **checks},
    )


# ── Global exception handler ───────────────────────────────────────────────────

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception on %s %s: %s", request.method, request.url, exc)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal error occurred. Please try again later."},
    )

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ── Environment ───────────────────────────────────────────────────────────
    ENVIRONMENT: str = "development"   # "development" | "production"
    LOG_JSON: bool = False             # True = JSON logs (CloudWatch); False = text (local dev)

    # ── Database ─────────────────────────────────────────────────────────────
    DATABASE_URL: str

    # Read replica (RDS reader endpoint). Falls back to DATABASE_URL when empty.
    DATABASE_URL_READ: str = ""

    # DB connection pool (tune per deployment size)
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 40
    DB_POOL_TIMEOUT: int = 30
    DB_POOL_RECYCLE: int = 1800  # recycle connections every 30 min

    # ── Redis ─────────────────────────────────────────────────────────────────
    # Used for: shared JWKS cache, rate-limit counters across ECS tasks.
    # Leave empty to fall back to in-process memory (single-task only).
    REDIS_URL: str = ""

    # ── AWS Core ─────────────────────────────────────────────────────────────
    AWS_REGION: str = "ap-south-1"
    AWS_ACCESS_KEY_ID: str
    AWS_SECRET_ACCESS_KEY: str

    # ── S3 ───────────────────────────────────────────────────────────────────
    AWS_S3_BUCKET: str
    S3_BUCKET_NAME: str  # kept for backwards compat (same bucket)
    AWS_S3_PROFILE_PICTURES_PREFIX: str = "profile-pictures"
    AWS_S3_RESUMES_PREFIX: str = "resumes"

    # ── Cognito ──────────────────────────────────────────────────────────────
    COGNITO_USER_POOL_ID: str
    COGNITO_CLIENT_ID: str

    # ── SES ──────────────────────────────────────────────────────────────────
    SES_SENDER_EMAIL: str

    # ── SNS (optional – events silently skipped when blank) ──────────────────
    SNS_TOPIC_ARN: str = ""

    # ── SQS email queue (optional) ────────────────────────────────────────────
    # When set, send_email() enqueues to SQS instead of calling SES directly.
    # A Lambda consumer (or ECS worker) reads from the queue and calls SES.
    # Leave empty to call SES directly (suitable for low-volume / dev).
    SQS_EMAIL_QUEUE_URL: str = ""

    # ── App ──────────────────────────────────────────────────────────────────
    PORTAL_URL: str = "http://localhost:8501"
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://localhost:8501"

    # ── AI services ───────────────────────────────────────────────────────────
    # URL of the resume-scoring Lambda/API. Set in .env to enable the Score Candidate feature.
    AI_SCORE_URL: str = ""

    # ── JWKS cache TTL in seconds ─────────────────────────────────────────────
    JWKS_CACHE_TTL: int = 3600

    # ── File upload limits ────────────────────────────────────────────────────
    MAX_RESUMES_PER_USER: int = 10
    MAX_FILE_SIZE_BYTES: int = 5 * 1024 * 1024  # 5 MB

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",  # ignore unknown env vars
    )


settings = Settings()

"""
Cognito-based authentication.

JWKS caching strategy (for horizontal scaling):
  1. Try Redis (shared across all ECS tasks) — fast, cluster-wide invalidation.
  2. Fall back to process-local TTLCache (single task, no Redis required).

This means JWKS is fetched at most once per JWKS_CACHE_TTL seconds across the
entire fleet, not once per ECS task.
"""
import logging
import threading

import requests
from cachetools import TTLCache
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import ExpiredSignatureError, JWTError, jwt
from pydantic import EmailStr
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import CandidateProfile, Company, Recruiter, User, UserRole
from .utils.aws import get_cognito
from .utils.cache import cache_delete, cache_get, cache_set

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/complete-login")

# ── In-process JWKS fallback (used when Redis is unavailable) ─────────────────
_local_jwks_cache: TTLCache = TTLCache(maxsize=1, ttl=settings.JWKS_CACHE_TTL)
_local_jwks_lock = threading.Lock()

_JWKS_URL = (
    f"https://cognito-idp.{settings.AWS_REGION}.amazonaws.com/"
    f"{settings.COGNITO_USER_POOL_ID}/.well-known/jwks.json"
)
_JWKS_CACHE_KEY = f"jwks:{settings.COGNITO_USER_POOL_ID}"


def _fetch_jwks_from_cognito() -> dict:
    resp = requests.get(_JWKS_URL, timeout=5)
    resp.raise_for_status()
    return resp.json()


def _fetch_jwks() -> dict:
    """
    Return JWKS keys.

    Lookup order:
      1. Redis (shared across ECS fleet, TTL = JWKS_CACHE_TTL).
      2. Process-local TTLCache (fallback when Redis is unavailable).
      3. Cognito JWKS endpoint (populates both caches).
    """
    # ── Try Redis first ────────────────────────────────────────────────────────
    cached = cache_get(_JWKS_CACHE_KEY)
    if cached is not None:
        return cached

    # ── Fall back to in-process cache ─────────────────────────────────────────
    with _local_jwks_lock:
        if "jwks" in _local_jwks_cache:
            return _local_jwks_cache["jwks"]

        # ── Fetch from Cognito and populate both caches ────────────────────────
        jwks = _fetch_jwks_from_cognito()
        _local_jwks_cache["jwks"] = jwks
        cache_set(_JWKS_CACHE_KEY, jwks, ttl=settings.JWKS_CACHE_TTL)
        return jwks


def _invalidate_jwks_cache() -> None:
    """Force a JWKS refresh on the next call (used on unknown kid)."""
    cache_delete(_JWKS_CACHE_KEY)
    with _local_jwks_lock:
        _local_jwks_cache.clear()


# ── Token decoder ──────────────────────────────────────────────────────────────

def decode_cognito_token(token: str) -> dict:
    if not token:
        raise HTTPException(status_code=401, detail="Missing token")
    try:
        jwks = _fetch_jwks()
        header = jwt.get_unverified_header(token)
        key = next((k for k in jwks["keys"] if k["kid"] == header["kid"]), None)

        if key is None:
            # Cognito may have rotated keys — invalidate cache and retry once
            _invalidate_jwks_cache()
            jwks = _fetch_jwks()
            key = next((k for k in jwks["keys"] if k["kid"] == header["kid"]), None)

        if key is None:
            raise HTTPException(status_code=401, detail="Unknown token signing key")

        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=settings.COGNITO_CLIENT_ID,
            issuer=(
                f"https://cognito-idp.{settings.AWS_REGION}.amazonaws.com/"
                f"{settings.COGNITO_USER_POOL_ID}"
            ),
        )
    except ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired. Please login again.")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Unexpected auth error: %s", exc)
        raise HTTPException(status_code=401, detail="Authentication failed")


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.post("/complete-login")
def complete_login(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    payload = decode_cognito_token(token)
    sub = payload["sub"]
    email = payload["email"]
    role_str = payload.get("custom:role", "user")

    user = db.query(User).filter(User.cognito_sub == sub).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
        if user:
            user.cognito_sub = sub
        else:
            user = User(
                cognito_sub=sub,
                email=email,
                full_name=payload.get("custom:full_name", email),
                role=UserRole(role_str),
                is_active=True,
            )
            db.add(user)
        db.commit()
        db.refresh(user)

    # Always sync role from Cognito — Cognito is the source of truth.
    # This fixes recruiter accounts that were previously created with the wrong role.
    if user.role != UserRole(role_str):
        logger.info(
            "Updating role for user %s: %s → %s", user.email, user.role, role_str
        )
        user.role = UserRole(role_str)
        db.commit()
        db.refresh(user)

    recruiter_id = None

    if user.role == UserRole.user:
        if not db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first():
            db.add(CandidateProfile(user_id=user.id))
            db.commit()

    if user.role == UserRole.recruiter:
        recruiter = db.query(Recruiter).filter(Recruiter.user_id == user.id).first()
        if not recruiter:
            # Reuse an existing company if another recruiter from the same email
            # domain already registered — avoids creating isolated Company rows
            # for teammates at the same organisation.
            company_id = None
            if "@" in user.email:
                email_domain = user.email.split("@")[1].lower()
                existing = (
                    db.query(Recruiter)
                    .join(Recruiter.user)
                    .filter(User.email.ilike(f"%@{email_domain}"))
                    .first()
                )
                if existing:
                    company_id = existing.company_id

            if company_id is None:
                company = Company(
                    name=payload.get("custom:company_name", "Unknown"),
                    industry=payload.get("custom:industry"),
                    website=payload.get("custom:website"),
                    location=payload.get("custom:location"),
                )
                db.add(company)
                db.commit()
                db.refresh(company)
                company_id = company.id

            recruiter = Recruiter(
                user_id=user.id,
                company_id=company_id,
                designation=payload.get("custom:designation"),
            )
            db.add(recruiter)
            db.commit()
            db.refresh(recruiter)
        recruiter_id = recruiter.id

    return {
        "user_id": str(user.id),
        "role": user.role.value,
        "recruiter_id": str(recruiter_id) if recruiter_id else None,
        "full_name": user.full_name,
        "email": user.email,
    }


@router.post("/forgot-password")
def forgot_password(data: dict):
    email = data.get("email")
    if not email:
        raise HTTPException(status_code=400, detail="Email required")
    try:
        get_cognito().forgot_password(ClientId=settings.COGNITO_CLIENT_ID, Username=email)
    except Exception:
        pass  # Never reveal whether an email exists
    return {"message": "If the email exists, a reset code has been sent"}


@router.post("/confirm-reset-password")
def confirm_reset_password(email: EmailStr, confirmation_code: str, new_password: str):
    try:
        get_cognito().confirm_forgot_password(
            ClientId=settings.COGNITO_CLIENT_ID,
            Username=email,
            ConfirmationCode=confirmation_code,
            Password=new_password,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"message": "Password reset successful"}


# ── Shared dependency helpers ──────────────────────────────────────────────────
# These are kept here so existing routers that import from .auth_api still work.
# New code should import from .api.deps instead.

def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload.get("sub")).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive")
    return user


def get_current_candidate(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    user = get_current_user(token, db)
    if user.role != UserRole.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Candidate access only")
    return user


def get_current_recruiter(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Recruiter:
    user = get_current_user(token, db)
    if user.role != UserRole.recruiter:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Recruiter access only")
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == user.id).first()
    if not recruiter:
        raise HTTPException(status_code=404, detail="Recruiter profile not found")
    return recruiter

"""
Shared FastAPI dependencies.

Import these in route handlers instead of duplicating auth logic.
Every dependency here decodes the Cognito token exactly once and
returns a typed model object — no raw token manipulation in routers.
"""
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth_api import decode_cognito_token, oauth2_scheme
from ..db import get_db
from ..models import CandidateProfile, Recruiter, User, UserRole


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_cognito_token(token)
    sub = payload.get("sub")
    user = db.query(User).filter(User.cognito_sub == sub).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive")
    return user


def get_current_candidate(
    current_user: User = Depends(get_current_user),
) -> User:
    if current_user.role != UserRole.user:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Candidate access only",
        )
    return current_user


def get_current_recruiter(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Recruiter:
    if current_user.role != UserRole.recruiter:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Recruiter access only",
        )
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == current_user.id).first()
    if not recruiter:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recruiter profile not found")
    return recruiter


def get_current_admin(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> User:
    """
    Admin guard.  Currently any recruiter has admin access.
    Add a dedicated is_admin flag to User when a separate admin role is needed.
    """
    if current_user.role != UserRole.recruiter:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin (recruiter) access only",
        )
    return current_user

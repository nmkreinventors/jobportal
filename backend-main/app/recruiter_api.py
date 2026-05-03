"""
Recruiter profile API.
GET/PUT /recruiter/profile — read and update recruiter's own profile details.
POST /recruiter/profile-picture — upload a profile picture.
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .auth_api import decode_cognito_token, oauth2_scheme
from .db import get_db
from .models import Recruiter, User, UserRole
from .utils.s3 import upload_profile_picture, generate_presigned_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/recruiter", tags=["Recruiter"])


def _get_recruiter(db: Session, token: str) -> tuple[User, Recruiter]:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()
    if not user or user.role != UserRole.recruiter:
        raise HTTPException(status_code=403, detail="Recruiter access only")
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == user.id).first()
    if not recruiter:
        raise HTTPException(status_code=404, detail="Recruiter profile not found")
    return user, recruiter


def _profile_dict(user: User, recruiter: Recruiter) -> dict:
    pic_url = None
    if recruiter.profile_picture:
        try:
            pic_url = generate_presigned_url(recruiter.profile_picture)
        except Exception:
            pass
    return {
        "full_name": user.full_name,
        "email": user.email,
        "phone_number": user.phone_number,
        "designation": recruiter.designation,
        "bio": recruiter.bio,
        "linkedin_url": recruiter.linkedin_url,
        "profile_picture_url": pic_url,
        "company_name": recruiter.company.name if recruiter.company else None,
        "company_industry": recruiter.company.industry if recruiter.company else None,
        "company_website": recruiter.company.website if recruiter.company else None,
        "company_location": recruiter.company.location if recruiter.company else None,
    }


class RecruiterProfileUpdate(BaseModel):
    phone_number: Optional[str] = None
    designation: Optional[str] = None
    bio: Optional[str] = None
    linkedin_url: Optional[str] = None


@router.get("/profile")
def get_profile(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter(db, token)
    return _profile_dict(user, recruiter)


@router.put("/profile")
def update_profile(
    payload: RecruiterProfileUpdate,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter(db, token)
    data = payload.model_dump(exclude_unset=True)

    if "phone_number" in data:
        user.phone_number = data.pop("phone_number")
    for key, value in data.items():
        if hasattr(recruiter, key):
            setattr(recruiter, key, value)

    db.commit()
    db.refresh(user)
    db.refresh(recruiter)
    return _profile_dict(user, recruiter)


@router.post("/profile-picture")
def upload_profile_pic(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter(db, token)

    allowed = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG or WebP images allowed")

    s3_key = upload_profile_picture(file.file, file.filename or "profile.jpg", str(recruiter.id))
    recruiter.profile_picture = s3_key
    db.commit()

    return {"profile_picture_url": generate_presigned_url(s3_key)}

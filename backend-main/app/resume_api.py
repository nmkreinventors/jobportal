"""
Resume API.

Fixes from code review:
- Null-dereference crash in delete_resume fixed (checks resume exists before S3/DB ops).
- Null-dereference in update_tags fixed.
- Race condition in set_primary_resume fixed (fetch before clearing).
- Centralised S3 client used — no module-level boto3.client() call.
- Background task used for the post-upload SES confirmation email.
- get_current_user_from_token deduplication — reuses get_current_user from auth_api.
"""
import io
import logging
from datetime import datetime
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from .auth_api import get_current_user, oauth2_scheme
from .config import settings
from .db import get_db
from .email_utils import send_email
from .models import CandidateProfile, Resume, User
from .pdf_text import extract_text_from_pdf
from .utils.aws import get_s3

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/resume", tags=["Resume"])

ALLOWED_TYPES = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def _get_profile(db: Session, user: User) -> CandidateProfile:
    """Return the candidate profile, creating it on first use."""
    if user.candidate_profile:
        return user.candidate_profile
    profile = CandidateProfile(user_id=user.id)
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def _presigned_get(s3_key: str, expires: int = 3600) -> str:
    return get_s3().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.S3_BUCKET_NAME, "Key": s3_key},
        ExpiresIn=expires,
    )


# ── Upload ─────────────────────────────────────────────────────────────────────

@router.post("/upload")
def upload_resume(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)

    resume_count = db.query(Resume).filter(Resume.candidate_id == profile.id).count()
    if resume_count >= settings.MAX_RESUMES_PER_USER:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {settings.MAX_RESUMES_PER_USER} resumes allowed",
        )

    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="Invalid file type. Use PDF or Word.")

    file.file.seek(0, 2)
    size = file.file.tell()
    file.file.seek(0)
    if size == 0 or size > settings.MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=400, detail="File must be between 1 byte and 5 MB")

    # Read into memory so we can both upload to S3 and extract text
    file_bytes = file.file.read()

    ext = file.filename.rsplit(".", 1)[-1]
    s3_key = f"resumes/{profile.id}/{uuid4()}.{ext}"

    get_s3().upload_fileobj(
        io.BytesIO(file_bytes),
        settings.S3_BUCKET_NAME,
        s3_key,
        ExtraArgs={"ContentType": file.content_type},
    )

    # Extract text for PDF resumes so scoring can use actual resume content
    parsed_text = None
    if file.content_type == "application/pdf":
        try:
            parsed_text = extract_text_from_pdf(io.BytesIO(file_bytes)) or None
        except Exception as exc:
            logger.warning("PDF text extraction failed for %s: %s", file.filename, exc)

    resume = Resume(
        candidate_id=profile.id,
        resume_s3_key=s3_key,
        original_filename=file.filename,
        display_name=file.filename,
        file_size=size,
        content_type=file.content_type,
        is_primary=False,
        parsed_text=parsed_text,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)

    # Confirmation email is non-critical — send in background
    background_tasks.add_task(
        send_email,
        current_user.email,
        "Resume Uploaded",
        "Your resume has been uploaded successfully.",
    )

    return {"message": "Uploaded", "resume_id": str(resume.id)}


# ── List ───────────────────────────────────────────────────────────────────────

@router.get("/my-resumes")
def my_resumes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)

    resumes = (
        db.query(Resume)
        .filter(Resume.candidate_id == profile.id)
        .order_by(Resume.uploaded_at.desc())
        .all()
    )

    return {
        "resumes": [
            {
                "resume_id": str(r.id),
                "filename": r.original_filename,
                "display_name": r.display_name,
                "tags": r.tags,
                "uploaded_at": str(r.uploaded_at),
                "is_primary": r.is_primary,
                "share_count": r.share_count,
                "last_accessed_at": str(r.last_accessed_at) if r.last_accessed_at else None,
            }
            for r in resumes
        ]
    }


# ── Preview / download (presigned URL) ────────────────────────────────────────

@router.get("/access/{resume_id}")
def access_resume(
    resume_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)

    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.candidate_id == profile.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    resume.share_count += 1
    resume.last_accessed_at = datetime.utcnow()
    db.commit()

    return {"url": _presigned_get(resume.resume_s3_key)}


# ── Rename ─────────────────────────────────────────────────────────────────────

@router.patch("/rename/{resume_id}")
def rename_resume(
    resume_id: str,
    name: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)
    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.candidate_id == profile.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    resume.display_name = name
    db.commit()
    return {"message": "Renamed"}


# ── Tags ───────────────────────────────────────────────────────────────────────

@router.patch("/tags/{resume_id}")
def update_tags(
    resume_id: str,
    tags: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)
    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.candidate_id == profile.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")  # was missing

    resume.tags = tags
    db.commit()
    return {"message": "Tags updated"}


# ── Set primary ────────────────────────────────────────────────────────────────

@router.post("/set-primary/{resume_id}")
def set_primary_resume(
    resume_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)

    # Verify target exists BEFORE resetting all resumes (fixes race condition)
    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.candidate_id == profile.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    db.query(Resume).filter(Resume.candidate_id == profile.id).update({"is_primary": False})
    resume.is_primary = True
    db.commit()
    return {"message": "Primary resume updated"}


# ── Delete ─────────────────────────────────────────────────────────────────────

@router.delete("/delete/{resume_id}")
def delete_resume(
    resume_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = _get_profile(db, current_user)

    resume = db.query(Resume).filter(
        Resume.id == resume_id,
        Resume.candidate_id == profile.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")  # was crashing here

    # Delete from S3 first; if S3 fails, DB record is kept (safe to retry)
    try:
        get_s3().delete_object(Bucket=settings.S3_BUCKET_NAME, Key=resume.resume_s3_key)
    except Exception as exc:
        logger.error("S3 delete failed for key %s: %s", resume.resume_s3_key, exc)
        raise HTTPException(status_code=500, detail="Failed to delete file from storage")

    db.delete(resume)
    db.commit()
    return {"message": "Deleted"}

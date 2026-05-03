from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import Optional
from uuid import UUID

from .db import get_db
from .models import Application, ApplicationStatus, CandidateProfile, Job, Recruiter, SavedJob, User, UserRole
from .schemas import JobCreate, JobRead, JobUpdate
from .auth_api import oauth2_scheme, decode_cognito_token

router = APIRouter(prefix="/jobs", tags=["Jobs"])


def _job_dict(j: "Job") -> dict:
    """Serialize a Job ORM row to a dict with all card-level fields."""
    return {
        "job_id": str(j.id),
        "title": j.title,
        "description": j.description,
        "location": j.location,
        "min_experience": j.min_experience,
        "max_experience": j.max_experience,
        "salary_min": j.salary_min,
        "salary_max": j.salary_max,
        "employment_type": j.employment_type,
        "status": j.status,
        "is_active": j.is_active,
        "created_at": j.created_at,
        "skills": [js.skill.name for js in j.job_skills] if j.job_skills else [],
    }


# =====================================================
# HELPER – GET CURRENT RECRUITER
# =====================================================
def get_current_recruiter(
    db: Session,
    token: str,
) -> Recruiter:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()

    if not user or user.role != UserRole.recruiter:
        raise HTTPException(403, "Only recruiters allowed")

    recruiter = db.query(Recruiter).filter(
        Recruiter.user_id == user.id
    ).first()

    if not recruiter:
        raise HTTPException(404, "Recruiter profile not found")

    return recruiter


# =====================================================
# CREATE JOB (RECRUITER ONLY)
# =====================================================
@router.post("/", response_model=JobRead, status_code=status.HTTP_201_CREATED)
def create_job(
    data: JobCreate,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    job = Job(
        recruiter_id=recruiter.id,
        company_id=recruiter.company_id,
        title=data.title,
        description=data.description,
        location=data.location,
        min_experience=data.min_experience,
        max_experience=data.max_experience,
        salary_min=data.salary_min,
        salary_max=data.salary_max,
        employment_type=data.employment_type,
    )

    db.add(job)
    db.commit()
    db.refresh(job)
    return job


# =====================================================
# READ MY JOBS (RECRUITER ONLY)
# =====================================================
@router.get("/my")
def get_my_jobs(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    jobs = (
        db.query(Job)
        .filter(Job.recruiter_id == recruiter.id)
        .order_by(Job.created_at.desc())
        .all()
    )

    return [_job_dict(job) for job in jobs]


# =====================================================
# UNARCHIVE JOB
# =====================================================
@router.put("/{job_id}/unarchive")
def unarchive_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    job = db.query(Job).filter(
        Job.id == job_id,
        Job.recruiter_id == recruiter.id,
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    job.is_active = True
    db.commit()

    return {"message": "Job unarchived successfully"}


# =====================================================
# READ ALL JOBS (PUBLIC)
# =====================================================
@router.get("/", response_model=list[JobRead])
def get_all_jobs(db: Session = Depends(get_db)):
    return db.query(Job).filter(Job.is_active == True).all()


# =====================================================
# RECRUITER DASHBOARD STATS
# =====================================================
@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    from .models import JobShare  # noqa: PLC0415

    recruiter = get_current_recruiter(db, token)

    # ── All jobs in the same company ──────────────────
    all_company_rows = (
        db.query(Job)
        .filter(Job.company_id == recruiter.company_id)
        .order_by(Job.created_at.desc())
        .all()
    )

    owned_ids = {recruiter.id}
    owned_jobs  = [_job_dict(j) for j in all_company_rows if j.recruiter_id == recruiter.id]
    other_jobs  = [_job_dict(j) for j in all_company_rows if j.recruiter_id != recruiter.id]

    # Keep shared_jobs as a subset for backward-compat (explicitly shared)
    shared_job_ids = set(
        row[0]
        for row in db.query(JobShare.job_id)
        .filter(JobShare.shared_with_recruiter_id == recruiter.id)
        .all()
    )
    shared_jobs = [d for d in other_jobs if d["job_id"] in {str(i) for i in shared_job_ids}]

    # ── Aggregate counts (company-wide) ───────────────
    total_applications = (
        db.query(func.count(Application.id))
        .join(Job, Job.id == Application.job_id)
        .filter(Job.company_id == recruiter.company_id)
        .scalar()
    )
    new_applications = (
        db.query(func.count(Application.id))
        .join(Job, Job.id == Application.job_id)
        .filter(
            Job.company_id == recruiter.company_id,
            Application.status == ApplicationStatus.applied,
        )
        .scalar()
    )
    shortlisted = (
        db.query(func.count(Application.id))
        .join(Job, Job.id == Application.job_id)
        .filter(
            Job.company_id == recruiter.company_id,
            Application.status == ApplicationStatus.shortlisted,
        )
        .scalar()
    )

    return {
        "owned_jobs": owned_jobs,
        "other_company_jobs": other_jobs,
        "shared_jobs": shared_jobs,
        "total_jobs": len(all_company_rows),
        "active_jobs": sum(1 for j in all_company_rows if j.is_active),
        "total_applications": total_applications,
        "new_applications": new_applications,
        "shortlisted": shortlisted,
    }


# =====================================================
# SEARCH JOBS (PUBLIC)
# =====================================================
@router.get("/search")
def search_jobs(
    keyword: Optional[str] = None,
    location: Optional[str] = None,
    min_experience: Optional[int] = None,
    db: Session = Depends(get_db),
):
    from sqlalchemy import or_

    q = db.query(Job).filter(Job.is_active == True)

    if keyword:
        like = f"%{keyword}%"
        q = q.filter(or_(Job.title.ilike(like), Job.description.ilike(like)))

    if location:
        q = q.filter(Job.location.ilike(f"%{location}%"))

    if min_experience is not None:
        q = q.filter(Job.min_experience <= min_experience)

    jobs = q.order_by(Job.created_at.desc()).all()
    return [_job_dict(j) for j in jobs]


# =====================================================
# SAVE / UNSAVE HELPERS — must be defined before routes that use them
# =====================================================
def _get_candidate(token: str, db: Session):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()
    if not user:
        raise HTTPException(403, "Not authenticated")
    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first()
    if not profile:
        raise HTTPException(403, "Candidate profile not found")
    return profile


# =====================================================
# GET SAVED JOB IDs (CANDIDATE) — must be before /{job_id}
# =====================================================
@router.get("/saved")
def get_saved_jobs(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    candidate = _get_candidate(token, db)
    rows = db.query(SavedJob).filter(SavedJob.candidate_id == candidate.id).all()
    return [str(r.job_id) for r in rows]


# =====================================================
# READ JOB BY ID (PUBLIC)
# =====================================================
@router.get("/{job_id}", response_model=JobRead)
def get_job_by_id(job_id: UUID, db: Session = Depends(get_db)):
    job = db.query(Job).filter(
        Job.id == job_id,
        Job.is_active == True
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    return job


# =====================================================
# UPDATE JOB (RECRUITER ONLY)
# =====================================================
@router.put("/{job_id}", response_model=JobRead)
def update_job(
    job_id: UUID,
    data: JobUpdate,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    job = db.query(Job).filter(
        Job.id == job_id,
        Job.recruiter_id == recruiter.id,
        Job.is_active == True
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    for key, value in data.model_dump(exclude_unset=True).items():
        setattr(job, key, value)

    db.commit()
    db.refresh(job)
    return job


# =====================================================
# ARCHIVE JOB (SOFT DELETE — sets is_active = False)
# =====================================================
@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    job = db.query(Job).filter(
        Job.id == job_id,
        Job.recruiter_id == recruiter.id,
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    job.is_active = False
    db.commit()


# =====================================================
# PERMANENT DELETE JOB (HARD DELETE — removes all data)
# =====================================================
@router.delete("/{job_id}/permanent", status_code=status.HTTP_204_NO_CONTENT)
def permanent_delete_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    recruiter = get_current_recruiter(db, token)

    job = db.query(Job).filter(
        Job.id == job_id,
        Job.recruiter_id == recruiter.id,
    ).first()

    if not job:
        raise HTTPException(404, "Job not found")

    db.delete(job)   # cascades to applications, interviews, job_skills, saved_jobs
    db.commit()


# =====================================================
# SAVE / UNSAVE JOB  (candidate)
# =====================================================
@router.post("/{job_id}/save", status_code=status.HTTP_201_CREATED)
def save_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    candidate = _get_candidate(token, db)
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(404, "Job not found")
    existing = db.query(SavedJob).filter(
        SavedJob.candidate_id == candidate.id,
        SavedJob.job_id == job_id,
    ).first()
    if existing:
        return {"message": "Already saved"}
    db.add(SavedJob(candidate_id=candidate.id, job_id=job_id))
    db.commit()
    return {"message": "Job saved"}


@router.delete("/{job_id}/save", status_code=status.HTTP_200_OK)
def unsave_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    candidate = _get_candidate(token, db)
    deleted = db.query(SavedJob).filter(
        SavedJob.candidate_id == candidate.id,
        SavedJob.job_id == job_id,
    ).delete()
    db.commit()
    if not deleted:
        raise HTTPException(404, "Saved job not found")
    return {"message": "Job unsaved"}




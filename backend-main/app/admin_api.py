"""
Admin API.

Fixes from code review:
- N+1 query in job_performance replaced with a single aggregated SQL query.
- Missing imports for recruiter_assigned / send_email added.
- Eager loading added to upcoming_interviews and recent_resumes.
- Pagination added to all list endpoints.
- BackgroundTasks used for email sends in auto_assign_applications.
- Auth guard is a reusable helper — no more copy-paste per route.
"""
import logging
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from .auth_api import decode_cognito_token, oauth2_scheme
from .db import get_db
from .email_templates import recruiter_assigned
from .email_utils import send_email
from .models import (
    Application, CandidateProfile, Interview, Job,
    JobShare, Recruiter, Resume, User, UserRole,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["Admin"])


# ── Auth guard ─────────────────────────────────────────────────────────────────

def _require_recruiter(db: Session, token: str) -> tuple[User, Recruiter]:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()
    if not user or user.role != UserRole.recruiter:
        raise HTTPException(status_code=403, detail="Recruiter access only")
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == user.id).first()
    if not recruiter:
        raise HTTPException(status_code=403, detail="Recruiter profile not found")
    return user, recruiter


# ── Applications per job (all jobs) ───────────────────────────────────────────

@router.get("/applications-per-job")
def applications_per_job(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    # Single aggregated query — avoids N+1 per job
    rows = (
        db.query(
            Job.id.label("job_id"),
            Job.title.label("job_title"),
            func.count(Application.id).label("applications"),
        )
        .outerjoin(Application, Job.id == Application.job_id)
        .group_by(Job.id, Job.title)
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {"job_id": r.job_id, "job_title": r.job_title, "applications": r.applications}
        for r in rows
    ]


# ── Applications per job (recruiter's own + shared jobs) ──────────────────────

@router.get("/recruiter/applications-per-job")
def recruiter_applications_per_job(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _, recruiter = _require_recruiter(db, token)

    rows = (
        db.query(
            Job.id.label("job_id"),
            Job.title.label("job_title"),
            func.count(Application.id).label("applications"),
        )
        .outerjoin(Application, Job.id == Application.job_id)
        .filter(
            or_(
                Job.recruiter_id == recruiter.id,
                Job.id.in_(
                    db.query(JobShare.job_id).filter(
                        JobShare.shared_with_recruiter_id == recruiter.id
                    )
                ),
            )
        )
        .group_by(Job.id, Job.title)
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {"job_id": r.job_id, "job_title": r.job_title, "applications": r.applications}
        for r in rows
    ]


# ── Application status summary ─────────────────────────────────────────────────

@router.get("/application-status-summary")
def application_status_summary(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _, recruiter = _require_recruiter(db, token)

    rows = (
        db.query(Application.status, func.count(Application.id))
        .join(Job, Application.job_id == Job.id)
        .filter(
            or_(
                Job.recruiter_id == recruiter.id,
                Job.id.in_(
                    db.query(JobShare.job_id).filter(
                        JobShare.shared_with_recruiter_id == recruiter.id
                    )
                ),
            )
        )
        .group_by(Application.status)
        .all()
    )

    return {s: count for s, count in rows}


# ── Upcoming interviews ────────────────────────────────────────────────────────

@router.get("/upcoming-interviews")
def upcoming_interviews(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    interviews = (
        db.query(Interview)
        .options(
            joinedload(Interview.application)
            .joinedload(Application.candidate)
            .joinedload(CandidateProfile.user),
            joinedload(Interview.application).joinedload(Application.job),
        )
        .filter(Interview.scheduled_at >= datetime.utcnow())
        .order_by(Interview.scheduled_at)
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {
            "candidate": i.application.candidate.user.full_name,
            "job_title": i.application.job.title,
            "scheduled_at": i.scheduled_at,
            "meeting_link": i.meeting_link,
        }
        for i in interviews
    ]


# ── Recent resumes ─────────────────────────────────────────────────────────────

@router.get("/recent-resumes")
def recent_resumes(
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    resumes = (
        db.query(Resume)
        .options(
            joinedload(Resume.candidate).joinedload(CandidateProfile.user),
        )
        .order_by(Resume.uploaded_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {
            "candidate": r.candidate.user.full_name,
            "filename": r.original_filename,
            "uploaded_at": r.uploaded_at,
        }
        for r in resumes
    ]


# ── Candidates needing action ──────────────────────────────────────────────────

@router.get("/candidates-needing-action")
def candidates_needing_action(
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    rows = (
        db.query(
            User.full_name.label("candidate_name"),
            Job.title.label("job_title"),
            Application.status,
            func.date_part("day", func.now() - Application.applied_at).label("days_pending"),
        )
        .join(CandidateProfile, CandidateProfile.id == Application.candidate_id)
        .join(User, User.id == CandidateProfile.user_id)
        .join(Job, Job.id == Application.job_id)
        .filter(Application.status.in_(["applied", "shortlisted", "interview"]))
        .order_by((func.now() - Application.applied_at).desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {
            "candidate_name": r.candidate_name,
            "job_title": r.job_title,
            "status": r.status,
            "days_pending": int(r.days_pending),
        }
        for r in rows
    ]


# ── Job performance ────────────────────────────────────────────────────────────

@router.get("/job-performance")
def job_performance(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    # Single aggregated query — fixes N+1 from original implementation
    rows = (
        db.query(
            Job.id.label("job_id"),
            Job.title.label("job_title"),
            func.count(Application.id).label("applications"),
        )
        .outerjoin(Application, Application.job_id == Job.id)
        .group_by(Job.id, Job.title)
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {"job_id": r.job_id, "job_title": r.job_title, "applications": r.applications}
        for r in rows
    ]


# ── Bulk assign applications ───────────────────────────────────────────────────

@router.post("/assign-applications")
def assign_applications(
    payload: dict,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, main_recruiter = _require_recruiter(db, token)

    job = db.query(Job).filter(Job.id == payload.get("job_id")).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    from .application_api import _job_is_accessible
    if not _job_is_accessible(db, job, main_recruiter):
        raise HTTPException(status_code=403, detail="Not authorized to assign candidates for this job")

    for item in payload.get("assignments", []):
        app = db.query(Application).filter(
            Application.id == item.get("application_id"),
            Application.job_id == job.id,
        ).first()
        if not app:
            continue
        target = db.query(Recruiter).filter(
            Recruiter.id == item.get("recruiter_id"),
            Recruiter.company_id == main_recruiter.company_id,
        ).first()
        if not target:
            continue
        app.assigned_recruiter_id = target.id
        app.assigned_by = user.id
        app.assigned_at = datetime.utcnow()

    db.commit()
    return {"message": "Applications assigned successfully"}


# ── Auto-assign applications (round-robin) ────────────────────────────────────

@router.post("/auto-assign/{job_id}")
def auto_assign_applications(
    job_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    admin_user, admin_recruiter = _require_recruiter(db, token)

    recruiters = (
        db.query(Recruiter)
        .filter(Recruiter.company_id == admin_recruiter.company_id)
        .all()
    )
    if not recruiters:
        raise HTTPException(status_code=400, detail="No recruiters found in company")

    applications = (
        db.query(Application)
        .options(
            joinedload(Application.candidate).joinedload(CandidateProfile.user),
            joinedload(Application.job),
        )
        .filter(
            Application.job_id == job_id,
            Application.assigned_recruiter_id == None,
        )
        .order_by(Application.applied_at)
        .all()
    )
    if not applications:
        return {"message": "No unassigned applications"}

    email_tasks = []
    for index, app in enumerate(applications):
        recruiter = recruiters[index % len(recruiters)]
        app.assigned_recruiter_id = recruiter.id
        app.assigned_by = admin_user.id
        app.assigned_at = datetime.utcnow()
        subject, body = recruiter_assigned(app.job.title)
        email_tasks.append((app.candidate.user.email, subject, body))

    db.commit()

    # Send emails in background so they don't block the response
    for email, subject, body in email_tasks:
        background_tasks.add_task(send_email, email, subject, body)

    return {"message": f"Auto-assigned {len(applications)} applications"}


# ── Company recruiters list ────────────────────────────────────────────────────

@router.get("/recruiters")
def get_company_recruiters(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _, recruiter = _require_recruiter(db, token)

    recruiters = (
        db.query(Recruiter)
        .options(joinedload(Recruiter.user))
        .filter(Recruiter.company_id == recruiter.company_id)
        .all()
    )

    return [{"id": str(r.id), "full_name": r.user.full_name, "email": r.user.email} for r in recruiters]


# ── Single application assign ──────────────────────────────────────────────────

@router.put("/assign-application/{application_id}")
def assign_single_application(
    application_id: UUID,
    recruiter_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter_profile = _require_recruiter(db, token)

    application = db.query(Application).filter(Application.id == application_id).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    job = db.query(Job).filter(Job.id == application.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    is_owner = job.recruiter_id == recruiter_profile.id
    is_assigned = application.assigned_recruiter_id == recruiter_profile.id
    if not is_owner and not is_assigned:
        raise HTTPException(status_code=403, detail="Only job owner or assigned recruiter can reassign")

    target = db.query(Recruiter).filter(
        Recruiter.id == recruiter_id,
        Recruiter.company_id == recruiter_profile.company_id,
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target recruiter not found")

    application.assigned_recruiter_id = recruiter_id
    application.assigned_by = user.id
    application.assigned_at = datetime.utcnow()
    db.commit()

    return {
        "message": "Application assigned successfully",
        "application_id": application.id,
        "assigned_to": recruiter_id,
    }

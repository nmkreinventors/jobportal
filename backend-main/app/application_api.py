"""
Application API.

Fixes from code review:
- /apply now actually creates an Application (was returning debug stub).
- All print() debug statements removed.
- Interview.job_id (non-existent column) fixed in permanent_delete_job.
- Duplicate application check added.
- resume fallback to candidate's primary resume when no resume_id/file given.
- Pagination added to list endpoints.
- Emails/notifications moved to BackgroundTasks so they don't block responses.
- Boto3 client removed — uses centralised utils/aws.py instead.
- Auth pattern uses shared dependency helpers from auth_api.
"""
import io
import json
import logging
import requests as _requests
from datetime import datetime
from uuid import UUID, uuid4

from fastapi import (
    APIRouter, BackgroundTasks, Body, Depends, File, Form,
    HTTPException, Query, UploadFile, status,
)
from sqlalchemy.orm import Session, joinedload

from .auth_api import decode_cognito_token, get_current_user, oauth2_scheme
from .config import settings
from .db import get_db
from .models import (
    Application, ApplicationStatus, CandidateProfile, Interview,
    Job, JobApplicationAnswer, JobShare, Notification, Recruiter,
    Resume, User, UserRole,
)
from .notification_publisher import publish_event
from .pdf_text import extract_text_from_pdf
from .schemas import ApplyRequest
from .utils.aws import get_s3

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/applications", tags=["Applications"])

ALLOWED_RESUME_TYPES = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


# ── Helper ─────────────────────────────────────────────────────────────────────

def _get_recruiter_or_403(db: Session, token: str) -> tuple[User, Recruiter]:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.recruiter,
    ).first()
    if not user:
        raise HTTPException(status_code=403, detail="Recruiter access only")
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == user.id).first()
    if not recruiter:
        raise HTTPException(status_code=404, detail="Recruiter profile not found")
    return user, recruiter


def _job_is_accessible(db: Session, job: Job, recruiter: Recruiter) -> bool:
    """True if recruiter owns the job, is in the same company, or it was shared with them."""
    if job.recruiter_id == recruiter.id:
        return True
    if job.company_id == recruiter.company_id:
        return True
    return bool(
        db.query(JobShare).filter(
            JobShare.job_id == job.id,
            JobShare.shared_with_recruiter_id == recruiter.id,
        ).first()
    )


# ── 1. CANDIDATE — APPLY FOR JOB ───────────────────────────────────────────────

@router.post("/apply", status_code=status.HTTP_201_CREATED)
def apply_for_job(
    body: ApplyRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    token_data = decode_cognito_token(token)

    # 1. Validate candidate
    user = db.query(User).filter(
        User.cognito_sub == token_data["sub"],
        User.role == UserRole.user,
    ).first()
    if not user:
        raise HTTPException(status_code=403, detail="Only candidates can apply")

    # 2. Get or create candidate profile
    candidate = user.candidate_profile
    if not candidate:
        candidate = CandidateProfile(user_id=user.id)
        db.add(candidate)
        db.commit()
        db.refresh(candidate)

    # 3. Validate job
    job = db.query(Job).filter(Job.id == body.job_id, Job.is_active == True).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or inactive")

    # 4. Duplicate application check
    if db.query(Application).filter(
        Application.job_id == body.job_id,
        Application.candidate_id == candidate.id,
    ).first():
        raise HTTPException(status_code=400, detail="You have already applied for this job")

    # 5. Resolve resume
    resume_to_use: Resume | None = None

    if body.resume_id:
        resume_to_use = db.query(Resume).filter(
            Resume.id == body.resume_id,
            Resume.candidate_id == candidate.id,
        ).first()
        if not resume_to_use:
            raise HTTPException(status_code=404, detail="Resume not found for this candidate")

    else:
        # Fall back to primary resume, then any resume
        resume_to_use = (
            db.query(Resume)
            .filter(Resume.candidate_id == candidate.id)
            .order_by(Resume.is_primary.desc(), Resume.uploaded_at.desc())
            .first()
        )
        if not resume_to_use:
            raise HTTPException(
                status_code=400,
                detail="Please upload a resume before applying",
            )

    # 6. Create application
    application = Application(
        job_id=job.id,
        candidate_id=candidate.id,
        resume_id=resume_to_use.id,
        status=ApplicationStatus.applied,
    )
    db.add(application)
    db.commit()
    db.refresh(application)

    # 7. Save form answers
    for ans in body.answers:
        q_id = ans.question_id
        if q_id:
            db.add(JobApplicationAnswer(
                    application_id=application.id,
                    question_id=q_id,
                    answer=str(ans.answer),
                ))
        db.commit()

    # 8. In-app notification (fast — stays synchronous)
    db.add(Notification(
        user_id=user.id,
        title="Application Submitted",
        message=f"Your application for '{job.title}' has been submitted.",
    ))
    db.commit()

    # 9. SNS event (non-blocking, gracefully skipped when not configured)
    background_tasks.add_task(
        publish_event,
        "APPLICATION_SUBMITTED",
        {
            "email": user.email,
            "candidate_name": user.full_name,
            "job_title": job.title,
            "application_id": str(application.id),
        },
    )

    return {
        "message": "Application submitted successfully",
        "application_id": str(application.id),
    }


# ── 2. CANDIDATE — MY APPLICATIONS ────────────────────────────────────────────

@router.get("/my")
def my_applications(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()
    if not user or user.role != UserRole.user:
        raise HTTPException(status_code=403, detail="Not a candidate")

    candidate = user.candidate_profile
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate profile not found")

    applications = (
        db.query(Application)
        .options(
            joinedload(Application.job).joinedload(Job.company),
            joinedload(Application.resume),
            joinedload(Application.interview),
        )
        .filter(Application.candidate_id == candidate.id)
        .order_by(Application.applied_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {
            "application_id": app.id,
            "job_id": str(app.job_id),
            "job_title": app.job.title,
            "company_name": app.job.company.name if app.job.company else None,
            "status": app.status,
            "applied_at": app.applied_at,
            "candidate_notes": app.candidate_notes,
            "resume": {
                "resume_id": app.resume.id if app.resume else None,
                "file_name": app.resume.original_filename if app.resume else None,
                "content_type": app.resume.content_type if app.resume else None,
                "uploaded_at": app.resume.uploaded_at if app.resume else None,
            },
            "job_description": app.job.description,
            "job_location": app.job.location,
            "min_experience": app.job.min_experience,
            "max_experience": app.job.max_experience,
            "salary_min": app.job.salary_min,
            "salary_max": app.job.salary_max,
            "scheduled_at": app.interview.scheduled_at if app.interview else None,
            "interview_type": app.interview.interview_type if app.interview else None,
        }
        for app in applications
    ]


# ── 3. RECRUITER — VIEW APPLICANTS FOR A JOB ──────────────────────────────────

@router.get("/job/{job_id}")
def view_applicants_for_job(
    job_id: UUID,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.recruiter,
    ).first()
    if not user or not user.recruiter_profile:
        raise HTTPException(status_code=403, detail="Recruiter only")

    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    recruiter = user.recruiter_profile
    if not _job_is_accessible(db, job, recruiter):
        raise HTTPException(status_code=403, detail="Not authorized to view applicants")

    from sqlalchemy import or_
    applications = (
        db.query(Application)
        .options(
            joinedload(Application.candidate).joinedload(CandidateProfile.user),
            joinedload(Application.interview),
            joinedload(Application.interviews),
            joinedload(Application.assigned_recruiter).joinedload(Recruiter.user),
        )
        .filter(
            Application.job_id == job_id,
            # Hide candidates assigned to a different recruiter
            or_(
                Application.assigned_recruiter_id == None,
                Application.assigned_recruiter_id == recruiter.id,
            ),
        )
        .order_by(Application.applied_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    # Mark unviewed applications as viewed (batch commit)
    updated = False
    for app in applications:
        if app.viewed_at is None:
            app.viewed_at = datetime.utcnow()
            db.add(Notification(
                user_id=app.candidate.user.id,
                title="Application Viewed",
                message=f"Your application for '{job.title}' has been viewed by the recruiter.",
            ))
            updated = True
    if updated:
        db.commit()

    def _interview_round_dict(iv) -> dict:
        return {
            "interview_id": str(iv.id),
            "round_number": iv.round_number,
            "interview_type": iv.interview_type,
            "scheduled_at": iv.scheduled_at,
            "status": iv.status,
            "meeting_link": iv.meeting_link,
            "location": iv.location,
            "notes": iv.notes,
            "feedback": iv.feedback,
            "completed_at": iv.completed_at,
            "interviewers": [{"id": str(i.id), "name": i.name} for i in iv.interviewers],
        }

    return {
        "job_id": str(job.id),
        "job_title": job.title,
        "is_shared_job": job.recruiter_id != recruiter.id,
        "applicants": [
            {
                "application_id": app.id,
                "candidate_name": app.candidate.user.full_name,
                "candidate_email": app.candidate.user.email,
                "candidate_id": app.candidate.id,
                "candidate_phone": app.candidate.user.phone_number,
                "status": app.status,
                "applied_at": app.applied_at,
                "recruiter_notes": app.recruiter_notes,
                "ai_score": app.ai_score,
                "ai_score_reason": app.ai_score_reason,
                "ai_strengths": app.ai_strengths,
                "ai_gaps": app.ai_gaps,
                "ai_overall_assessment": app.ai_overall_assessment,
                "scheduled_at": app.interview.scheduled_at if app.interview else None,
                "interview_rounds": [_interview_round_dict(iv) for iv in (app.interviews or [])],
                "assigned_recruiter_id": str(app.assigned_recruiter_id) if app.assigned_recruiter_id else None,
                "assigned_recruiter_name": app.assigned_recruiter.user.full_name if app.assigned_recruiter else None,
            }
            for app in applications
        ],
    }


# ── 4. RECRUITER — UPDATE APPLICATION STATUS ──────────────────────────────────

@router.put("/{application_id}/status")
def update_application_status(
    application_id: UUID,
    status: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter_or_403(db, token)

    application = db.query(Application).filter(Application.id == application_id).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    job = db.query(Job).filter(Job.id == application.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not _job_is_accessible(db, job, recruiter):
        raise HTTPException(status_code=403, detail="Not allowed to update this application")

    status_clean = status.strip().lower()
    allowed = [s.value for s in ApplicationStatus]
    if status_clean not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {allowed}")

    previous_status = application.status
    application.status = ApplicationStatus(status_clean)

    db.add(Notification(
        user_id=application.candidate.user.id,
        title="Application Status Updated",
        message=f"Your application for '{job.title}' is now '{status_clean}'.",
    ))
    db.commit()
    db.refresh(application)

    background_tasks.add_task(
        publish_event,
        "APPLICATION_STATUS_UPDATED",
        {
            "email": application.candidate.user.email,
            "candidate_name": application.candidate.user.full_name,
            "job_title": job.title,
            "new_status": status_clean,
            "previous_status": previous_status.value,
            "application_id": str(application.id),
        },
    )

    return {
        "message": "Application status updated successfully",
        "application_id": str(application.id),
        "previous_status": previous_status,
        "new_status": application.status,
    }


# ── 5. RECRUITER — REASSIGN APPLICATION ───────────────────────────────────────

@router.put("/{application_id}/reassign")
def reassign_application(
    application_id: UUID,
    new_recruiter_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter_or_403(db, token)

    app = db.query(Application).filter(Application.id == application_id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")

    job = db.query(Job).filter(Job.id == app.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if not _job_is_accessible(db, job, recruiter):
        raise HTTPException(status_code=403, detail="Not authorized")

    app.assigned_recruiter_id = new_recruiter_id
    app.assigned_by = user.id
    app.assigned_at = datetime.utcnow()
    db.commit()
    db.refresh(app)

    background_tasks.add_task(
        publish_event,
        "APPLICATION_REASSIGNED",
        {
            "email": app.candidate.user.email,
            "candidate_name": app.candidate.user.full_name,
            "job_title": job.title,
            "application_id": str(app.id),
        },
    )

    return {"message": "Application reassigned successfully"}


# ── 6. RECRUITER — MY ASSIGNED APPLICATIONS ───────────────────────────────────

@router.get("/assigned")
def my_assigned_applications(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.recruiter,
    ).first()
    if not user or not user.recruiter_profile:
        raise HTTPException(status_code=403, detail="Recruiter only")

    recruiter = user.recruiter_profile

    apps = (
        db.query(Application)
        .options(
            joinedload(Application.candidate).joinedload(CandidateProfile.user),
            joinedload(Application.job),
        )
        .filter(Application.assigned_recruiter_id == recruiter.id)
        .order_by(Application.assigned_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    return [
        {
            "application_id": app.id,
            "candidate_name": app.candidate.user.full_name,
            "candidate_email": app.candidate.user.email,
            "job_title": app.job.title,
            "status": app.status,
            "assigned_at": app.assigned_at,
        }
        for app in apps
    ]


# ── 7. CANDIDATE — WITHDRAW APPLICATION ────────────────────────────────────────

@router.delete("/{application_id}/withdraw", status_code=status.HTTP_204_NO_CONTENT)
def withdraw_application(
    application_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.user,
    ).first()
    if not user or not user.candidate_profile:
        raise HTTPException(status_code=403, detail="Candidate only")

    application = db.query(Application).filter(
        Application.id == application_id,
        Application.candidate_id == user.candidate_profile.id,
    ).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    db.delete(application)
    db.commit()


# ── 8. CANDIDATE — SAVE NOTES ─────────────────────────────────────────────────

@router.put("/{application_id}/candidate-notes")
def save_candidate_notes(
    application_id: UUID,
    notes: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.user,
    ).first()
    if not user or not user.candidate_profile:
        raise HTTPException(status_code=403, detail="Candidate only")

    application = db.query(Application).filter(
        Application.id == application_id,
        Application.candidate_id == user.candidate_profile.id,
    ).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    application.candidate_notes = notes
    db.commit()
    return {"message": "Notes saved successfully"}


# ── 9. RECRUITER — SCRATCH PAD (recruiter notes) ──────────────────────────────

@router.put("/{application_id}/recruiter-notes")
def save_recruiter_notes(
    application_id: UUID,
    notes: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    user, recruiter = _get_recruiter_or_403(db, token)

    application = db.query(Application).filter(Application.id == application_id).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    application.recruiter_notes = notes
    db.commit()
    return {"message": "Notes saved"}


# ── 10. RECRUITER — AI CANDIDATE SCORING ──────────────────────────────────────

_LLM_SCORE_URL = "https://2dm9qpcv02.execute-api.us-east-1.amazonaws.com/default/getLLMResponse"


@router.post("/{application_id}/ai-score")
def score_candidate(
    application_id: UUID,
    body: dict = Body(default={}),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    import json as _json

    user, recruiter = _get_recruiter_or_403(db, token)

    application = (
        db.query(Application)
        .options(
            joinedload(Application.candidate).joinedload(CandidateProfile.user),
            joinedload(Application.candidate).joinedload(CandidateProfile.skills),
            joinedload(Application.candidate).joinedload(CandidateProfile.educations),
            joinedload(Application.candidate).joinedload(CandidateProfile.experiences),
            joinedload(Application.job),
            joinedload(Application.resume),
        )
        .filter(Application.id == application_id)
        .first()
    )
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    # Return cached score if already computed and not a refresh
    if application.ai_score is not None and not body.get("refresh"):
        return {
            "match_score": application.ai_score,
            "strengths": _json.loads(application.ai_strengths or "[]"),
            "gaps": _json.loads(application.ai_gaps or "[]"),
            "overall_assessment": application.ai_overall_assessment or "",
            "scored_candidate_name": application.candidate.user.full_name,
            "resume_source": "cached",
            "resume_filename": (
                (application.resume.display_name or application.resume.original_filename)
                if application.resume else None
            ),
        }

    job = application.job
    candidate = application.candidate

    # ── Build CANDIDATE_PROFILE section ───────────────────────────────────────
    # relationship is candidate.skills (CandidateSkill); each has .skill.name
    skills = [s.skill.name for s in (candidate.skills or []) if s.skill]

    edu_lines = []
    for e in (candidate.educations or []):
        parts = []
        if e.degree:
            parts.append(e.degree)
        if e.field_of_study:
            parts.append(f"in {e.field_of_study}")
        if e.institution:
            parts.append(f"from {e.institution}")
        years = f"({e.start_year}–{e.end_year or 'Present'})" if e.start_year else ""
        edu_lines.append(" ".join(parts + ([years] if years else [])))

    exp_lines = []
    for ex in (candidate.experiences or []):
        # Field is 'role', not 'job_title'
        role = ex.role or ""
        company = ex.company_name or ""
        start = ex.start_date.strftime("%Y-%m") if ex.start_date else ""
        end = ex.end_date.strftime("%Y-%m") if ex.end_date else ("Present" if ex.is_current else "")
        period = f"({start}–{end})" if start else ""
        line = f"{role} at {company} {period}".strip()
        if ex.description:
            line += f": {ex.description[:200]}"
        exp_lines.append(line)

    candidate_profile_text = f"""Name: {candidate.user.full_name}
Headline: {candidate.resume_headline or 'N/A'}
Summary: {candidate.profile_summary or 'N/A'}
Total Experience: {candidate.total_experience or 0} years
Location: {candidate.current_location or 'N/A'}
Skills: {', '.join(skills) if skills else 'N/A'}
Education:
{chr(10).join(f'  - {e}' for e in edu_lines) if edu_lines else '  N/A'}
Work Experience:
{chr(10).join(f'  - {e}' for e in exp_lines) if exp_lines else '  N/A'}"""

    # ── Resume text ───────────────────────────────────────────────────────────
    def _extract_from_s3(resume_obj: Resume) -> str | None:
        """Fetch PDF from S3, extract text, and cache it back to DB."""
        if resume_obj.content_type != "application/pdf":
            return None
        try:
            buf = io.BytesIO()
            get_s3().download_fileobj(settings.S3_BUCKET_NAME, resume_obj.resume_s3_key, buf)
            buf.seek(0)
            text = extract_text_from_pdf(buf) or None
            if text:
                resume_obj.parsed_text = text
                db.commit()
            return text
        except Exception as exc:
            logger.warning("S3 text extraction failed for resume %s: %s", resume_obj.id, exc)
            return None

    resume_text = "N/A"
    resume_source = "none"
    resume_filename = None

    # Prefer the resume attached to this application
    app_resume = application.resume
    if app_resume:
        text = app_resume.parsed_text or _extract_from_s3(app_resume)
        if text:
            resume_text = text
            resume_source = "application_resume"
            resume_filename = app_resume.display_name or app_resume.original_filename

    # Fall back to candidate's primary / most-recent resume
    if resume_source == "none":
        primary = db.query(Resume).filter(
            Resume.candidate_id == candidate.id,
        ).order_by(Resume.is_primary.desc(), Resume.uploaded_at.desc()).first()
        if primary:
            text = primary.parsed_text or _extract_from_s3(primary)
            if text:
                resume_text = text
                resume_source = "profile_primary_resume"
                resume_filename = primary.display_name or primary.original_filename

    # ── Job description ───────────────────────────────────────────────────────
    job_desc = f"Title: {job.title}\nLocation: {job.location or 'N/A'}\nExperience: {job.min_experience}–{job.max_experience} yrs\n"
    if job.description:
        job_desc += f"\n{job.description}"

    # ── Full prompt ───────────────────────────────────────────────────────────
    prompt = f"""You are an expert technical recruiter and hiring evaluator.

Your task:
Given three inputs:
1. Candidate Profile Details
2. Candidate Resume Content
3. Job Description

Carefully analyze how well the candidate fits the job requirements.

Evaluation Rules:
- Compare skills, experience, responsibilities, tools, technologies, and domain knowledge.
- Identify both strong matches and clear gaps.
- Consider recency, depth, and relevance of experience.
- Do NOT hallucinate or assume missing information.
- Base your evaluation ONLY on the provided inputs.

Output Format (MUST be valid JSON):
{{
  "match_score": "<score between 0 and 100>",
  "strengths": [
      "<reason 1>",
      "<reason 2>",
      "<reason 3>"
  ],
  "gaps": [
      "<gap 1>",
      "<gap 2>",
      "<gap 3>"
  ],
  "overall_assessment": "<2–3 sentence summary explaining the score>"
}}

Scoring Guidelines:
- 90–100: Excellent match; candidate meets most core and preferred requirements.
- 70–89: Good match; candidate meets core requirements but has some gaps.
- 50–69: Partial match; candidate meets some requirements but lacks several key skills.
- Below 50: Weak match; candidate does not meet core requirements.

CANDIDATE_PROFILE:
{candidate_profile_text}

RESUME:
{resume_text}

JOB_DESCRIPTION:
{job_desc}"""

    logger.info("AI scoring: calling %s", _LLM_SCORE_URL)
    try:
        resp = _requests.post(
            _LLM_SCORE_URL,
            json={"prompt": prompt},
            headers={"Content-Type": "application/json"},
            timeout=90,
        )
        resp.raise_for_status()
        raw_text = resp.text
        logger.info("AI scoring: HTTP %s — first 500 chars: %s", resp.status_code, raw_text[:500])
    except _requests.exceptions.Timeout:
        logger.error("AI scoring timed out")
        raise HTTPException(status_code=504, detail="AI scoring timed out — try again")
    except _requests.exceptions.RequestException as exc:
        logger.error("AI scoring HTTP call failed: %s", exc)
        raise HTTPException(status_code=502, detail=f"AI scoring HTTP call failed: {exc}")

    # ── Parse the LLM response ────────────────────────────────────────────────
    import re as _re

    def _unwrap(value):
        """Unwrap any of: direct dict, Lambda proxy {body:...}, raw JSON string,
        or markdown-fenced JSON string."""
        if isinstance(value, dict):
            return _unwrap(value["body"]) if "body" in value else value
        if isinstance(value, str):
            cleaned = _re.sub(r"^```(?:json)?\s*", "", value.strip(), flags=_re.IGNORECASE)
            cleaned = _re.sub(r"\s*```\s*$", "", cleaned)
            try:
                return _unwrap(_json.loads(cleaned))
            except Exception:
                pass
        return {}

    try:
        parsed = _unwrap(raw_text)
        if not parsed:
            logger.error("AI scoring: could not parse response — raw=%s", raw_text[:500])
            raise ValueError("LLM response could not be parsed as JSON")

        match_score = float(parsed.get("match_score", 0) or 0)
        strengths = parsed.get("strengths", [])
        gaps = parsed.get("gaps", [])
        overall = parsed.get("overall_assessment", "")
    except Exception as exc:
        logger.error("AI scoring parse error: %s — raw=%s", exc, raw_text[:500])
        raise HTTPException(status_code=500, detail=f"Failed to parse AI score response: {exc}")

    # ── Persist to DB (non-blocking — return score even if save fails) ────────
    try:
        application.ai_score = match_score
        application.ai_score_reason = overall
        application.ai_strengths = _json.dumps(strengths)
        application.ai_gaps = _json.dumps(gaps)
        application.ai_overall_assessment = overall
        db.commit()
    except Exception as exc:
        logger.error("AI scoring DB save failed: %s", exc)
        db.rollback()

    return {
        "match_score": match_score,
        "strengths": strengths,
        "gaps": gaps,
        "overall_assessment": overall,
        "scored_candidate_name": candidate.user.full_name,
        "resume_source": resume_source,
        "resume_filename": resume_filename,
    }


# ── 8. RECRUITER — PERMANENTLY DELETE A JOB ───────────────────────────────────
# Note: cascade deletes on Job → Application → Interview handle cleanup.

@router.delete("/{job_id}/permanent", status_code=204)
def permanent_delete_job(
    job_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recruiter = db.query(Recruiter).filter(Recruiter.user_id == current_user.id).first()
    if not recruiter:
        raise HTTPException(status_code=403, detail="Not authorized")

    job = db.query(Job).filter(
        Job.id == job_id,
        Job.recruiter_id == recruiter.id,
    ).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # db.delete() triggers ORM cascade: Job → Applications → Interviews
    db.delete(job)
    db.commit()

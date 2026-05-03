"""
Interview API — full multi-round interview management.

Changes from v1:
- schedule_interview now creates a new round instead of deleting the old one.
- cancel_interview no longer forces application status to "rejected".
  The recruiter controls the application status independently.
- reschedule_interview accepts ISO datetime with or without seconds.
- New endpoints: list rounds, update interview, add feedback, mark completed.
- Email proxy endpoint to avoid browser CORS when calling the AI Lambda.
"""
import json
import logging
import re
from datetime import datetime, date
from uuid import UUID

import httpx
from fastapi import APIRouter, BackgroundTasks, Body, Depends, HTTPException

from .auth_api import decode_cognito_token, oauth2_scheme
from .calendar_utils import generate_interview_ics
from .config import settings
from .db import get_db
from .email_utils import get_resume_bytes, send_email, send_email_with_attachment
from .models import (
    Application, ApplicationStatus, Interview, InterviewInterviewer,
    InterviewSlot, User, UserRole,
)
from .notification_utils import create_notification
from .schemas import ScheduleInterviewRequest

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/interviews", tags=["Interviews"])

LLM_EMAIL_URL = "https://2dm9qpcv02.execute-api.us-east-1.amazonaws.com/default/getLLMResponse"


def _parse_llm_json(text: str) -> dict | None:
    """
    Robustly parse a JSON object from raw LLM output using multiple strategies:
    1. Direct json.loads
    2. raw_decode — stops at end of first valid JSON value, ignores trailing text
    3. Fix invalid \\' escape sequences, then retry 1 & 2
    4. Repair truncated JSON by closing at the last complete element
    5. Regex extraction of question/ideal_answer pairs (handles truncated responses)
    """
    decoder = json.JSONDecoder()

    def _try_parse(s: str) -> dict | None:
        try:
            return json.loads(s)
        except json.JSONDecodeError:
            pass
        try:
            obj, _ = decoder.raw_decode(s)
            return obj
        except json.JSONDecodeError:
            return None

    # Strategy 1+2: direct and trailing-text-tolerant parse
    result = _try_parse(text)
    if result is not None:
        return result

    # Strategy 3: fix invalid \' escape then retry
    fixed = text.replace("\\'", "'")
    result = _try_parse(fixed)
    if result is not None:
        return result

    # Strategy 4: repair truncated JSON — find last complete array element "}" and
    # close the array + object so the JSON becomes valid
    for candidate in (text, fixed):
        # Find position of the last '}' that closes a question object
        last_brace = candidate.rfind('\n    }')
        if last_brace == -1:
            last_brace = candidate.rfind('\n  }')
        if last_brace != -1:
            repaired = candidate[:last_brace + 6].rstrip(',') + '\n  ]\n}'
            result = _try_parse(repaired)
            if result is not None:
                return result

    # Strategy 5: regex extraction — pull every complete question/ideal_answer pair
    # directly from the raw text (works even when outer JSON never closes)
    _Q = re.compile(
        r'"question"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"ideal_answer"\s*:\s*"((?:[^"\\]|\\.)*)"',
        re.DOTALL,
    )
    questions = []
    for m in _Q.finditer(text):
        def _unescape(s: str) -> str:
            return s.replace('\\"', '"').replace('\\n', '\n').replace('\\\\', '\\')
        questions.append({"question": _unescape(m.group(1)), "ideal_answer": _unescape(m.group(2))})

    if questions:
        logger.info("Extracted %d questions via regex fallback", len(questions))
        return {"questions": questions}

    return None


# ── Auth helpers ───────────────────────────────────────────────────────────────

def _require_recruiter(db: Session, token: str) -> User:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.recruiter,
    ).first()
    if not user:
        raise HTTPException(status_code=403, detail="Only recruiters can perform this action")
    return user


def _require_candidate(db: Session, token: str) -> User:
    payload = decode_cognito_token(token)
    user = db.query(User).filter(
        User.cognito_sub == payload["sub"],
        User.role == UserRole.user,
    ).first()
    if not user:
        raise HTTPException(status_code=403, detail="Only candidates can perform this action")
    return user


def _parse_datetime(value: str) -> datetime:
    """Parse ISO datetime; tolerate missing seconds (HH:MM)."""
    # Append :00 if only HH:MM is provided
    if re.search(r'T\d{2}:\d{2}$', value):
        value = value + ":00"
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid datetime format. Use ISO 8601 (e.g. 2026-03-13T10:53:00).")


def _interview_to_dict(iv: Interview) -> dict:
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
        "created_at": iv.created_at,
        "interviewers": [{"id": str(i.id), "name": i.name, "email": i.email} for i in iv.interviewers],
    }


# ── Background email tasks ─────────────────────────────────────────────────────

def _send_interview_emails(
    candidate_email: str,
    candidate_name: str,
    job_title: str,
    interview_type: str,
    scheduled_at: datetime | None,
    meeting_link: str | None,
    location: str | None,
    resume_s3_key: str | None,
    resume_filename: str | None,
    interviewer_emails: list[str],
    ics_bytes: bytes,
    custom_subject: str | None = None,
    custom_body: str | None = None,
):
    try:
        logger.info(
            "Sending interview email | to=%s interviewers=%s subject_custom=%s",
            candidate_email, interviewer_emails, bool(custom_subject),
        )
        subject = custom_subject or f"Interview Scheduled - {job_title}"
        body = custom_body or (
            f"Hi {candidate_name},\n\n"
            f"Your interview has been scheduled.\n\n"
            f"Job Role: {job_title}\n"
            f"Interview Type: {interview_type.title()}\n"
            f"Date & Time: {scheduled_at}\n\n"
            f"Meeting Details:\n{meeting_link or location or 'N/A'}\n\n"
            f"Calendar invite is attached.\n\nRegards,\nRecruitment Team"
        )
        resume_bytes: bytes | None = None
        if resume_s3_key:
            try:
                resume_bytes = get_resume_bytes(resume_s3_key)
            except Exception as exc:
                logger.warning("Could not fetch resume for interview email: %s", exc)

        all_recipients = [candidate_email] + interviewer_emails
        for recipient in all_recipients:
            try:
                send_email_with_attachment(recipient, subject, body, ics_bytes, "interview.ics")
                logger.info("Interview email sent to %s", recipient)
            except Exception as exc:
                logger.error("Failed to send interview email to %s: %s", recipient, exc)

        # Send resume separately to all recipients (non-critical)
        if resume_bytes and resume_filename:
            for recipient in all_recipients:
                try:
                    send_email_with_attachment(recipient, subject, body, resume_bytes, resume_filename)
                except Exception as exc:
                    logger.warning("Failed to send resume attachment to %s: %s", recipient, exc)

    except Exception as exc:
        logger.error("_send_interview_emails crashed unexpectedly: %s", exc, exc_info=True)


def _send_reschedule_emails(
    candidate_email: str,
    candidate_name: str,
    job_title: str,
    interview_type: str,
    new_dt: datetime,
    meeting_link: str | None,
    location: str | None,
    interviewer_emails: list[str],
    ics_bytes: bytes,
):
    subject = f"Interview Rescheduled - {job_title}"
    body = (
        f"Hi {candidate_name},\n\n"
        f'Your interview for "{job_title}" has been rescheduled.\n\n'
        f"Interview Type: {interview_type.title()}\n"
        f"New Date & Time: {new_dt.strftime('%d %b %Y, %I:%M %p')}\n\n"
        + (f"Meeting Link: {meeting_link}\n" if meeting_link else "")
        + (f"Location: {location}\n" if location else "")
        + "\nThe updated calendar invite is attached.\n\nRegards,\nRecruitment Team"
    )
    for email in [candidate_email] + interviewer_emails:
        send_email_with_attachment(email, subject, body, ics_bytes, "interview.ics")


def _send_slot_confirmation_emails(
    candidate_email: str,
    candidate_name: str,
    job_title: str,
    interview_type: str,
    scheduled_at: datetime,
    resume_s3_key: str | None,
    resume_filename: str | None,
    interviewer_emails: list[str],
    ics_bytes: bytes,
):
    subject = f"Interview Confirmed - {job_title}"
    body = (
        f"Hi {candidate_name},\n\n"
        f"Your interview slot has been confirmed.\n\n"
        f"Job Role: {job_title}\n"
        f"Interview Type: {interview_type.title()}\n"
        f"Date & Time: {scheduled_at}\n\n"
        f"Calendar invite is attached.\n\nRegards,\nRecruitment Team"
    )
    resume_bytes: bytes | None = None
    if resume_s3_key:
        try:
            resume_bytes = get_resume_bytes(resume_s3_key)
        except Exception as exc:
            logger.warning("Could not fetch resume for slot confirmation email: %s", exc)
    if resume_bytes and resume_filename:
        send_email_with_attachment(candidate_email, subject, body, resume_bytes, resume_filename)
    send_email_with_attachment(candidate_email, subject, body, ics_bytes, "interview.ics")
    for email in interviewer_emails:
        send_email_with_attachment(email, subject, body, ics_bytes, "interview.ics")


# ── List all interview rounds for an application ───────────────────────────────

@router.get("/rounds/{application_id}")
def list_interview_rounds(
    application_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)
    rounds = (
        db.query(Interview)
        .filter(Interview.application_id == application_id)
        .order_by(Interview.round_number)
        .all()
    )
    return [_interview_to_dict(iv) for iv in rounds]


# ── Schedule interview (new round) ─────────────────────────────────────────────

@router.post("/schedule")
def schedule_interview(
    payload: ScheduleInterviewRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    application = db.query(Application).filter(
        Application.id == payload.application_id
    ).first()
    if not application:
        raise HTTPException(status_code=404, detail="Application not found")

    # Determine next round number
    existing_rounds = (
        db.query(Interview)
        .filter(Interview.application_id == application.id)
        .count()
    )
    round_number = existing_rounds + 1

    interview = Interview(
        application_id=application.id,
        interview_type=payload.interview_type,
        meeting_link=payload.meeting_link,
        location=payload.location,
        scheduled_at=payload.scheduled_at if payload.schedule_mode == "direct" else None,
        status="scheduled",
        round_number=round_number,
    )
    db.add(interview)
    application.status = ApplicationStatus.interview
    db.commit()
    db.refresh(interview)

    for interviewer_id in payload.interviewer_ids:
        db.add(InterviewInterviewer(
            interview_id=interview.id,
            interviewer_id=interviewer_id,
        ))
    db.commit()
    db.refresh(interview)

    create_notification(
        db,
        application.candidate.user.id,
        "Interview Scheduled",
        f"Round {round_number} interview for '{application.job.title}' has been scheduled.",
    )

    if payload.schedule_mode == "direct" and interview.scheduled_at:
        resume = application.resume
        ics_bytes = generate_interview_ics(
            title=f"Interview Round {round_number} - {application.job.title}",
            description=(
                f"Interview Type: {interview.interview_type}\n"
                f"Meeting: {interview.meeting_link or interview.location or 'N/A'}"
            ),
            start_time=interview.scheduled_at,
        ).encode("utf-8")
        background_tasks.add_task(
            _send_interview_emails,
            candidate_email=application.candidate.user.email,
            candidate_name=application.candidate.user.full_name,
            job_title=application.job.title,
            interview_type=interview.interview_type,
            scheduled_at=interview.scheduled_at,
            meeting_link=interview.meeting_link,
            location=interview.location,
            resume_s3_key=resume.resume_s3_key if resume else None,
            resume_filename=resume.original_filename if resume else None,
            interviewer_emails=[i.email for i in interview.interviewers],
            ics_bytes=ics_bytes,
            custom_subject=payload.email_subject or None,
            custom_body=payload.email_body or None,
        )

    return {
        "message": "Interview scheduled successfully",
        "interview_id": str(interview.id),
        "round_number": round_number,
    }


# ── Update interview (edit time / type / link / interviewers) ──────────────────

@router.put("/update/{interview_id}")
def update_interview(
    interview_id: UUID,
    body: dict = Body(...),
    background_tasks: BackgroundTasks = None,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    if "scheduled_at" in body and body["scheduled_at"]:
        interview.scheduled_at = _parse_datetime(body["scheduled_at"])
        interview.status = "rescheduled"
    if "interview_type" in body:
        interview.interview_type = body["interview_type"]
    if "meeting_link" in body:
        interview.meeting_link = body["meeting_link"]
    if "location" in body:
        interview.location = body["location"]
    if "notes" in body:
        interview.notes = body["notes"]

    # Update interviewers if provided
    if "interviewer_ids" in body:
        db.query(InterviewInterviewer).filter(
            InterviewInterviewer.interview_id == interview_id
        ).delete()
        for iid in body["interviewer_ids"]:
            db.add(InterviewInterviewer(interview_id=interview_id, interviewer_id=iid))

    db.commit()
    db.refresh(interview)

    # Send reschedule emails if time changed
    if "scheduled_at" in body and body["scheduled_at"] and background_tasks:
        ics_bytes = generate_interview_ics(
            title=f"Interview Round {interview.round_number} - {interview.application.job.title}",
            description="Interview updated",
            start_time=interview.scheduled_at,
        ).encode("utf-8")
        background_tasks.add_task(
            _send_reschedule_emails,
            candidate_email=interview.application.candidate.user.email,
            candidate_name=interview.application.candidate.user.full_name,
            job_title=interview.application.job.title,
            interview_type=interview.interview_type,
            new_dt=interview.scheduled_at,
            meeting_link=interview.meeting_link,
            location=interview.location,
            interviewer_emails=[i.email for i in interview.interviewers],
            ics_bytes=ics_bytes,
        )

    return _interview_to_dict(interview)


# ── Reschedule interview (legacy endpoint — kept for backward compat) ───────────

@router.put("/reschedule/{application_id}")
def reschedule_interview(
    application_id: UUID,
    new_scheduled_at: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    # Get the latest active interview for this application
    interview = (
        db.query(Interview)
        .filter(
            Interview.application_id == application_id,
            Interview.status != "cancelled",
        )
        .order_by(Interview.round_number.desc())
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="No active interview found")

    new_dt = _parse_datetime(new_scheduled_at)
    interview.scheduled_at = new_dt
    interview.status = "rescheduled"
    db.commit()
    db.refresh(interview)

    create_notification(
        db,
        interview.application.candidate.user.id,
        "Interview Rescheduled",
        f"Your interview for '{interview.application.job.title}' has been rescheduled to "
        f"{new_dt.strftime('%d %b %Y, %I:%M %p')}.",
    )

    ics_bytes = generate_interview_ics(
        title=f"Interview - {interview.application.job.title}",
        description="Interview rescheduled",
        start_time=new_dt,
    ).encode("utf-8")

    background_tasks.add_task(
        _send_reschedule_emails,
        candidate_email=interview.application.candidate.user.email,
        candidate_name=interview.application.candidate.user.full_name,
        job_title=interview.application.job.title,
        interview_type=interview.interview_type,
        new_dt=new_dt,
        meeting_link=interview.meeting_link,
        location=interview.location,
        interviewer_emails=[i.email for i in interview.interviewers],
        ics_bytes=ics_bytes,
    )

    return {"message": "Interview rescheduled successfully"}


# ── Add / update feedback on a specific round ──────────────────────────────────

@router.put("/feedback/{interview_id}")
def save_interview_feedback(
    interview_id: UUID,
    body: dict = Body(...),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    interview.feedback = body.get("feedback", interview.feedback)
    interview.notes = body.get("notes", interview.notes)
    db.commit()
    return {"message": "Feedback saved"}


# ── Mark interview as completed ────────────────────────────────────────────────

@router.put("/complete/{interview_id}")
def complete_interview(
    interview_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    interview.status = "completed"
    interview.completed_at = datetime.utcnow()
    db.commit()
    return {"message": "Interview marked as completed"}


# ── Cancel interview ───────────────────────────────────────────────────────────

def _cancel_interview_by_id(*, interview_id: UUID, cancelled_by: str, db: Session):
    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    interview.status = "cancelled"
    db.commit()

    create_notification(
        db,
        interview.application.candidate.user.id,
        "Interview Cancelled",
        f"Your Round {interview.round_number} interview for "
        f"'{interview.application.job.title}' was cancelled by the {cancelled_by}.",
    )
    return {"message": f"Interview cancelled by {cancelled_by}"}


def _cancel_interview(*, application_id: UUID, cancelled_by: str, db: Session):
    """Legacy: cancel the latest active interview for an application."""
    interview = (
        db.query(Interview)
        .filter(
            Interview.application_id == application_id,
            Interview.status != "cancelled",
        )
        .order_by(Interview.round_number.desc())
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="No active interview found")
    return _cancel_interview_by_id(interview_id=interview.id, cancelled_by=cancelled_by, db=db)


@router.put("/cancel/{application_id}")
def cancel_interview_by_recruiter(
    application_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)
    return _cancel_interview(application_id=application_id, cancelled_by="recruiter", db=db)


@router.put("/cancel-round/{interview_id}")
def cancel_interview_round(
    interview_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)
    return _cancel_interview_by_id(interview_id=interview_id, cancelled_by="recruiter", db=db)


@router.put("/cancel-by-candidate/{application_id}")
def cancel_interview_by_candidate(
    application_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_candidate(db, token)
    return _cancel_interview(application_id=application_id, cancelled_by="candidate", db=db)


# ── Email generation proxy (avoids browser CORS) ──────────────────────────────

@router.post("/generate-email")
async def generate_email_proxy(
    body: dict = Body(...),
    token: str = Depends(oauth2_scheme),
):
    decode_cognito_token(token)  # auth check
    try:
        async with httpx.AsyncClient(timeout=120) as http_client:
            resp = await http_client.post(
                LLM_EMAIL_URL,
                json=body,
                headers={"Content-Type": "application/json"},
            )
            resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"Email generation service error: {exc.response.status_code}")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="LLM service timed out — try again")
    except Exception as exc:
        logger.warning("LLM proxy request failed: %s", exc)
        raise HTTPException(status_code=502, detail="Email generation service unavailable")

    raw = resp.text.strip()
    logger.info("LLM raw response length=%d preview=%r", len(raw), raw[:200])

    if not raw:
        raise HTTPException(status_code=502, detail="Empty response from LLM service")

    # Strip markdown code fences anywhere in the response (```json ... ```)
    raw = re.sub(r"^```(?:json|JSON)?\s*\n?", "", raw)
    raw = re.sub(r"\n?```\s*$", "", raw)
    raw = raw.strip()

    parsed = _parse_llm_json(raw)
    if parsed is None:
        logger.warning("LLM response could not be parsed (full):\n%s", raw)
        raise HTTPException(status_code=502, detail="LLM returned non-JSON response")

    # API Gateway Lambda proxy integration wraps the real payload in
    # {"statusCode": 200, "body": "<json-string-or-dict>"}
    if isinstance(parsed, dict) and "body" in parsed and "statusCode" in parsed:
        inner = parsed["body"]
        if isinstance(inner, str):
            try:
                parsed = json.loads(inner)
            except json.JSONDecodeError:
                parsed = {"text": inner}
        else:
            parsed = inner

    return parsed


# ── Interview slots ────────────────────────────────────────────────────────────

@router.post("/slots/{interview_id}")
def add_interview_slots(
    interview_id: UUID,
    interview_date: date,
    slots: list[dict] = Body(...),
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    _require_recruiter(db, token)

    interview = db.query(Interview).filter(Interview.id == interview_id).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    interview.slots.clear()

    for slot in slots:
        start_dt = datetime.combine(
            interview_date,
            datetime.strptime(slot["start_time"], "%H:%M").time(),
        )
        end_dt = datetime.combine(
            interview_date,
            datetime.strptime(slot["end_time"], "%H:%M").time(),
        )
        db.add(InterviewSlot(
            interview_id=interview.id,
            start_time=start_dt,
            end_time=end_dt,
        ))

    db.commit()

    candidate = interview.application.candidate.user
    job = interview.application.job

    send_email(
        to_email=candidate.email,
        subject=f"Select Interview Slot - {job.title}",
        body=(
            f"Hi {candidate.full_name},\n\n"
            f"You have been shortlisted for the position of {job.title}.\n\n"
            f"The recruiter has shared multiple interview time slots.\n"
            f"Please log in to the portal and select one convenient slot.\n\n"
            f"{settings.PORTAL_URL}/my-applications\n\n"
            f"Interview Type: {interview.interview_type.title()}\n\n"
            "Regards,\nRecruitment Team"
        ),
    )

    return {"message": "Interview slots sent to candidate"}


@router.get("/slots/{application_id}")
def get_interview_slots(
    application_id: UUID,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    payload = decode_cognito_token(token)
    user = db.query(User).filter(User.cognito_sub == payload["sub"]).first()
    if not user or user.role != UserRole.user:
        raise HTTPException(status_code=403, detail="Only candidates allowed")

    interview = db.query(Interview).filter(
        Interview.application_id == application_id
    ).first()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    return [
        {
            "slot_id": str(slot.id),
            "start_time": slot.start_time,
            "end_time": slot.end_time,
            "is_selected": slot.is_selected,
        }
        for slot in interview.slots
    ]


@router.put("/slots/select/{slot_id}")
def select_interview_slot(
    slot_id: UUID,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
):
    candidate_user = _require_candidate(db, token)

    slot = db.query(InterviewSlot).filter(InterviewSlot.id == slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    interview = slot.interview
    application = interview.application

    if interview.scheduled_at:
        raise HTTPException(status_code=400, detail="Interview already confirmed")

    db.query(InterviewSlot).filter(
        InterviewSlot.interview_id == interview.id
    ).update({"is_selected": False})
    slot.is_selected = True
    interview.scheduled_at = slot.start_time
    db.commit()
    db.refresh(interview)

    resume = application.resume
    ics_bytes = generate_interview_ics(
        title=f"Interview - {application.job.title}",
        description=(
            f"Interview Type: {interview.interview_type}\n"
            f"Meeting: {interview.meeting_link or interview.location or 'N/A'}"
        ),
        start_time=interview.scheduled_at,
    ).encode("utf-8")

    background_tasks.add_task(
        _send_slot_confirmation_emails,
        candidate_email=candidate_user.email,
        candidate_name=candidate_user.full_name,
        job_title=application.job.title,
        interview_type=interview.interview_type,
        scheduled_at=interview.scheduled_at,
        resume_s3_key=resume.resume_s3_key if resume else None,
        resume_filename=resume.original_filename if resume else None,
        interviewer_emails=[i.email for i in interview.interviewers],
        ics_bytes=ics_bytes,
    )

    return {"message": "Interview slot confirmed successfully"}

"""
Email utilities using AWS SES (with optional SQS queuing).

Dispatch strategy:
  1. When SQS_EMAIL_QUEUE_URL is set: push a job to SQS.
     A separate worker (Lambda or ECS task) reads the queue and calls SES.
     This fully decouples email I/O from the API and provides automatic retries.

  2. When SQS_EMAIL_QUEUE_URL is empty: call SES directly (sync).
     Always call these functions from FastAPI BackgroundTasks — never inline
     in a request handler, as SES calls block the thread.

Both paths share the same function signatures so callers need not change.
"""
import logging
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from botocore.exceptions import ClientError

from .config import settings
from .utils.aws import get_s3, get_ses
from .utils.queue import enqueue_email

logger = logging.getLogger(__name__)


# ── Simple text email ──────────────────────────────────────────────────────────

def send_email(to_email: str, subject: str, body: str) -> None:
    """Send a plain-text email via SQS (if configured) or directly via SES."""
    if enqueue_email(to_email, subject, body):
        return  # handed off to SQS worker

    # Direct SES path
    try:
        get_ses().send_email(
            Source=settings.SES_SENDER_EMAIL,
            Destination={"ToAddresses": [to_email]},
            Message={
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {"Text": {"Data": body, "Charset": "UTF-8"}},
            },
        )
        logger.info("Email sent to %s | subject: %s", to_email, subject)
    except ClientError as exc:
        logger.error("SES send_email failed to %s: %s", to_email, exc)
        raise


# ── Email with in-memory attachment ───────────────────────────────────────────

def send_email_with_attachment(
    to_email: str,
    subject: str,
    body: str,
    file_bytes: bytes,
    filename: str,
) -> None:
    """Send an email with a binary attachment via SES raw email."""
    msg = MIMEMultipart()
    msg["From"] = settings.SES_SENDER_EMAIL
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain", "utf-8"))

    attachment = MIMEApplication(file_bytes)
    attachment.add_header("Content-Disposition", "attachment", filename=filename)
    msg.attach(attachment)

    try:
        get_ses().send_raw_email(
            Source=settings.SES_SENDER_EMAIL,
            Destinations=[to_email],
            RawMessage={"Data": msg.as_string()},
        )
        logger.info("Email+attachment sent to %s | file: %s", to_email, filename)
    except ClientError as exc:
        logger.error("SES send_raw_email failed to %s: %s", to_email, exc)
        raise


# ── S3 helpers ─────────────────────────────────────────────────────────────────

def get_resume_bytes(s3_key: str) -> bytes:
    """Download a file from S3 and return its raw bytes."""
    try:
        response = get_s3().get_object(
            Bucket=settings.S3_BUCKET_NAME,
            Key=s3_key,
        )
        return response["Body"].read()
    except ClientError as exc:
        logger.error("S3 get_object failed for key %s: %s", s3_key, exc)
        raise RuntimeError(f"Failed to fetch file from S3: {exc}") from exc


def get_file_bytes_from_s3(s3_key: str) -> bytes:
    """Alias kept for backwards compatibility."""
    return get_resume_bytes(s3_key)


# ── Convenience: fetch from S3 then send as attachment ────────────────────────

def send_email_with_s3_attachment(
    to_email: str,
    subject: str,
    body: str,
    s3_key: str,
    filename: str,
) -> None:
    """
    Fetch a file from S3 and send it as an email attachment.

    When SQS_EMAIL_QUEUE_URL is configured the s3_key is passed in the SQS
    message so the worker downloads the file — keeping large bytes out of the
    queue payload.
    """
    if enqueue_email(to_email, subject, body, s3_key=s3_key, filename=filename):
        return  # handed off to SQS worker

    # Direct path: download from S3 here and send inline
    file_bytes = get_resume_bytes(s3_key)
    send_email_with_attachment(to_email, subject, body, file_bytes, filename)

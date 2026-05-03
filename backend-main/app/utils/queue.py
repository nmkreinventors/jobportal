"""
SQS-based email queue.

When SQS_EMAIL_QUEUE_URL is configured, send_email() / send_email_with_s3_attachment()
push a JSON job onto the queue rather than calling SES directly.
A Lambda consumer (or separate ECS worker) reads from the queue and calls SES.

This fully decouples email I/O from the API request cycle, improving latency and
providing automatic retry / dead-letter handling via SQS.

If SQS_EMAIL_QUEUE_URL is empty the helpers return False and the callers fall back
to direct SES (suitable for local dev and low-volume deployments).
"""
import json
import logging

from ..config import settings
from .aws import get_sqs

logger = logging.getLogger(__name__)


def enqueue_email(
    to_email: str,
    subject: str,
    body: str,
    s3_key: str | None = None,
    filename: str | None = None,
) -> bool:
    """
    Push an email job onto the SQS queue.

    Returns True when the message was successfully enqueued, False when
    SQS is not configured or the send fails (caller should fall back to SES).
    """
    if not settings.SQS_EMAIL_QUEUE_URL:
        return False

    payload: dict = {"to": to_email, "subject": subject, "body": body}
    if s3_key:
        payload["s3_key"] = s3_key
        payload["filename"] = filename or "attachment.pdf"

    try:
        get_sqs().send_message(
            QueueUrl=settings.SQS_EMAIL_QUEUE_URL,
            MessageBody=json.dumps(payload),
            # Group by recipient so messages for the same address are ordered
            # (only relevant for FIFO queues — ignored by standard queues).
            MessageGroupId=to_email[:128] if settings.SQS_EMAIL_QUEUE_URL.endswith(".fifo") else None,  # type: ignore[arg-type]
        )
        logger.info("Email job enqueued to SQS | to=%s subject=%s", to_email, subject)
        return True
    except Exception as exc:
        logger.error("SQS enqueue failed, will fall back to direct SES: %s", exc)
        return False

"""
SNS event publisher.

Publishes domain events to an AWS SNS topic so that downstream Lambda
consumers can handle email sending, webhooks, analytics, etc.

SNS_TOPIC_ARN is optional — if not configured the event is logged at DEBUG
level and silently skipped.  This lets the app run locally without AWS.
"""
import json
import logging

from botocore.exceptions import ClientError

from .config import settings

logger = logging.getLogger(__name__)


def publish_event(event_type: str, data: dict) -> None:
    """
    Publish a structured event to the configured SNS topic.

    Args:
        event_type: Machine-readable event name, e.g. "APPLICATION_STATUS_UPDATED".
        data:       Arbitrary JSON-serialisable payload.
    """
    if not settings.SNS_TOPIC_ARN:
        logger.debug("SNS_TOPIC_ARN not configured — skipping event: %s", event_type)
        return

    from .utils.aws import get_sns  # late import avoids circular dep at module load

    message = json.dumps({"event_type": event_type, "data": data}, default=str)

    try:
        get_sns().publish(
            TopicArn=settings.SNS_TOPIC_ARN,
            Message=message,
            Subject=event_type[:100],  # SNS subject max 100 chars
        )
        logger.info("SNS event published: %s", event_type)
    except ClientError as exc:
        # Never let a telemetry failure crash the request
        logger.error("SNS publish failed for event %s: %s", event_type, exc)

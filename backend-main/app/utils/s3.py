import uuid
import logging

from ..config import settings
from .aws import get_s3

logger = logging.getLogger(__name__)

BUCKET = settings.AWS_S3_BUCKET
PROFILE_PICTURES_PREFIX = settings.AWS_S3_PROFILE_PICTURES_PREFIX
RESUMES_PREFIX = settings.AWS_S3_RESUMES_PREFIX


def upload_profile_picture(file) -> str:
    ext = file.filename.rsplit(".", 1)[-1]
    key = f"{PROFILE_PICTURES_PREFIX}/{uuid.uuid4()}.{ext}"
    get_s3().upload_fileobj(
        file.file,
        BUCKET,
        key,
        ExtraArgs={"ContentType": file.content_type},
    )
    logger.info("Uploaded profile picture: %s", key)
    return key


def upload_resume(file) -> str:
    ext = file.filename.rsplit(".", 1)[-1]
    key = f"{RESUMES_PREFIX}/{uuid.uuid4()}.{ext}"
    get_s3().upload_fileobj(
        file.file,
        BUCKET,
        key,
        ExtraArgs={"ContentType": file.content_type},
    )
    logger.info("Uploaded resume: %s", key)
    return key


def delete_file(key: str) -> None:
    if not key:
        return
    get_s3().delete_object(Bucket=BUCKET, Key=key)
    logger.info("Deleted S3 object: %s", key)


def generate_presigned_url(key: str, expires_in: int = 3600) -> str:
    """Return a pre-signed GET URL for an S3 object."""
    return get_s3().generate_presigned_url(
        "get_object",
        Params={"Bucket": BUCKET, "Key": key},
        ExpiresIn=expires_in,
    )

"""
Centralized AWS client factory.

All boto3 clients are created once (via lru_cache) and reused across the
application, eliminating repeated credential lookups and connection setup.
Import get_s3 / get_ses / get_cognito / get_sns from here — never create
boto3 clients directly in route or utility modules.
"""
from functools import lru_cache

import boto3

from ..config import settings


def _make_client(service: str):
    return boto3.client(
        service,
        region_name=settings.AWS_REGION,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
    )


@lru_cache(maxsize=1)
def get_s3():
    return _make_client("s3")


@lru_cache(maxsize=1)
def get_ses():
    return _make_client("ses")


@lru_cache(maxsize=1)
def get_cognito():
    return _make_client("cognito-idp")


@lru_cache(maxsize=1)
def get_sns():
    return _make_client("sns")


@lru_cache(maxsize=1)
def get_sqs():
    return _make_client("sqs")

"""Public client configuration: the size limits only, never secrets."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from ..config import get_limits

router = APIRouter(prefix="/api", tags=["config"])


class PublicConfig(BaseModel):
    max_upload_mb: int
    max_source_mb: int


@router.get("/config", response_model=PublicConfig)
def public_config() -> PublicConfig:
    limits = get_limits()
    return PublicConfig(max_upload_mb=limits.MAX_UPLOAD_MB, max_source_mb=limits.MAX_SOURCE_MB)

"""FastAPI application entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import get_settings
from .db import make_session_factory
from .pipeline.recovery import mark_interrupted_summons
from .routers.auth import router as auth_router
from .routers.config import router as config_router
from .routers.events import router as events_router
from .routers.reports import router as reports_router
from .routers.summons import router as summons_router
from .schemas import ApiError

logger = logging.getLogger("seance")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Fail fast on missing/invalid configuration (Req 8.3).
    settings = get_settings()
    app.state.session_factory = make_session_factory(settings.database_url())
    # Req 10.5: Summons left in flight by a previous process are marked failed.
    count = mark_interrupted_summons(app.state.session_factory)
    if count:
        logger.info("Marked %d in-flight summon(s) as failed: interrupted", count)
    yield


app = FastAPI(title="Séance", lifespan=lifespan)
app.include_router(config_router)
app.include_router(auth_router)
app.include_router(summons_router)
app.include_router(events_router)
app.include_router(reports_router)


@app.exception_handler(ApiError)
async def api_error(_: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": exc.message},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    message = "The request is invalid."
    if request.url.path.startswith("/api/auth/"):
        message = _auth_validation_message(exc)
    return JSONResponse(
        status_code=422,
        content={"code": "invalid_request", "message": message},
    )


def _auth_validation_message(exc: RequestValidationError) -> str:
    """Field-level detail for the account forms. Never echoes submitted values
    (passwords): only the field name and the validator's fixed message."""
    parts: list[str] = []
    for err in exc.errors():
        loc = [str(p) for p in err.get("loc", ()) if p != "body"]
        field = ".".join(loc) or "body"
        msg = str(err.get("msg", "is invalid")).removeprefix("Value error, ")
        if err.get("type") == "missing":
            msg = "is required"
        parts.append(f"{field}: {msg}")
    return "Invalid request. " + "; ".join(dict.fromkeys(parts)) if parts else "The request is invalid."


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
    return JSONResponse(
        status_code=exc.status_code, content={"code": code, "message": str(exc.detail)}
    )


@app.exception_handler(Exception)
async def unhandled_error(_: Request, exc: Exception) -> JSONResponse:
    # Structured error, no stack trace or exception detail (Req 10.4).
    logger.error("Unhandled error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
    )

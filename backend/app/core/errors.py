"""Consistent API errors without leaking request values, database details or secrets."""

import logging
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError, IntegrityError

logger = logging.getLogger(__name__)


class AppError(HTTPException):
    """Typed domain/infrastructure failure with a stable machine-readable ``code``.

    Taxonomy (status -> code): 400 INVALID_REQUEST, 401 UNAUTHENTICATED,
    403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT, 429 RATE_LIMITED,
    503 DEPENDENCY_UNAVAILABLE / DATABASE_UNAVAILABLE, 500 INTERNAL. Messages are
    safe for clients; never put request values, SQL or provider bodies in them.
    It subclasses HTTPException so existing ``except HTTPException`` recovery
    paths (payment sagas, socket adapters) keep handling it.
    """

    status = 500
    code = "INTERNAL"
    default_message = "Internal server error"

    def __init__(self, message: str | None = None, *, headers: dict | None = None):
        self.message = message or self.default_message
        super().__init__(self.status, {"error": self.message, "code": self.code}, headers=headers)


class InvalidRequest(AppError):
    status, code, default_message = 400, "INVALID_REQUEST", "Invalid request"


class Unauthenticated(AppError):
    status, code, default_message = 401, "UNAUTHENTICATED", "Unauthorized"


class PermissionDenied(AppError):
    status, code, default_message = 403, "FORBIDDEN", "Forbidden"


class NotFound(AppError):
    status, code, default_message = 404, "NOT_FOUND", "Not found"


class Conflict(AppError):
    status, code, default_message = 409, "CONFLICT", "The request conflicts with an existing record"


class RateLimited(AppError):
    status, code, default_message = 429, "RATE_LIMITED", "Too many requests"


class DependencyUnavailable(AppError):
    status, code, default_message = 503, "DEPENDENCY_UNAVAILABLE", "A dependency is temporarily unavailable"


async def app_error(request: Request, exception: AppError):
    if exception.status >= 500:
        logger.warning("Request failed with %s", exception.code)
    return JSONResponse(
        {"error": exception.message, "code": exception.code},
        status_code=exception.status,
        headers=exception.headers,
    )


async def http_error(request: Request, exception: HTTPException):
    payload = exception.detail if isinstance(exception.detail, dict) else {"error": exception.detail}
    return JSONResponse(
        jsonable_encoder(payload), status_code=exception.status_code, headers=exception.headers
    )


async def validation_error(request: Request, exception: RequestValidationError):
    return JSONResponse(
        {
            "error": "Invalid request",
            "code": "INVALID_REQUEST",
            "details": [{"loc": item["loc"], "msg": item["msg"]} for item in exception.errors()],
        },
        status_code=400,
    )


async def conflict_error(request: Request, exception: IntegrityError):
    return JSONResponse({"error": "The request conflicts with an existing record", "code": "CONFLICT"}, status_code=409)


async def database_error(request: Request, exception: DBAPIError):
    logger.error("Database operation failed (%s)", type(exception).__name__)
    return JSONResponse(
        {"error": "Database temporarily unavailable", "code": "DATABASE_UNAVAILABLE"}, status_code=503
    )


async def malformed_error(request: Request, exception: ValueError):
    return JSONResponse({"error": "Invalid request", "code": "INVALID_REQUEST"}, status_code=400)


async def unexpected_error(request: Request, exception: Exception):
    logger.error("Request failed (%s)", type(exception).__name__)
    return JSONResponse({"error": "Internal server error", "code": "INTERNAL"}, status_code=500)


def register_error_handlers(application: FastAPI):
    for exception, handler in (
        (AppError, app_error),
        (HTTPException, http_error),
        (RequestValidationError, validation_error),
        (IntegrityError, conflict_error),
        (DBAPIError, database_error),
        (ValueError, malformed_error),
        (Exception, unexpected_error),
    ):
        application.add_exception_handler(exception, handler)

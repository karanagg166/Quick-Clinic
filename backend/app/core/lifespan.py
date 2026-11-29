"""Application startup validation and lifecycle for durable notification delivery."""

import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from .config import get_settings
from .observability import configure_logging
from app.infrastructure.database import engine

logger = logging.getLogger(__name__)


# Shutdown order: uvicorn stops accepting connections on SIGTERM and drains
# in-flight requests (--timeout-graceful-shutdown in the Dockerfile); only then does
# this lifespan exit, letting the outbox finish its current batch within the grace.
SHUTDOWN_GRACE_SECONDS = 10


async def deliver_pending_notifications(stop: asyncio.Event | None = None):
    from app.features.operations.outbox import dispatch_outbox

    stop = stop or asyncio.Event()
    while not stop.is_set():
        try:
            async with engine.connect() as database:
                await dispatch_outbox(database)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.error("Notification delivery will retry (%s)", type(exc).__name__)
        # Sleep one second, but wake immediately when shutdown begins.
        with suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), timeout=1)


async def stop_background(task: asyncio.Task, stop: asyncio.Event, grace: float) -> None:
    """Let the current outbox batch finish (its leases stay consistent), then cancel."""
    stop.set()
    try:
        await asyncio.wait_for(asyncio.shield(task), timeout=grace)
    except (TimeoutError, asyncio.CancelledError):
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


@asynccontextmanager
async def lifespan(application):
    settings = get_settings()
    configure_logging(settings.log_format or ("json" if settings.node_env == "production" else "text"),
                      settings.log_level)
    if len(settings.jwt_secret) < 32:
        raise RuntimeError("JWT_SECRET must contain at least 32 characters")
    if settings.node_env == "production" and not settings.backend_public_url.startswith("https://"):
        raise RuntimeError("BACKEND_PUBLIC_URL must use HTTPS in production")
    if settings.node_env == "production" and settings.document_storage_backend == "supabase":
        from app.infrastructure.object_storage import configuration, object_path

        configuration()
        object_path(settings.supabase_document_bucket, "configuration-check")
        object_path(settings.supabase_avatar_bucket, "configuration-check")
        if settings.supabase_document_bucket == settings.supabase_avatar_bucket:
            raise RuntimeError("Medical documents and avatars must use separate buckets")
    if (
        settings.node_env == "production"
        and os.environ.get("RENDER")
        and settings.document_storage_backend == "local"
    ):
        raise RuntimeError("Render requires durable cloud document storage")
    stop = asyncio.Event()
    task = asyncio.create_task(deliver_pending_notifications(stop))
    recovery_task = None
    if settings.node_env != "test":
        from app.features.documents.ingestion_jobs import recover_pending_ingestion_jobs

        async def _startup_recovery():
            try:
                await recover_pending_ingestion_jobs(limit=5)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Startup ingestion recovery skipped (%s)", type(exc).__name__)

        recovery_task = asyncio.create_task(_startup_recovery())
    try:
        yield
    finally:
        logger.info("Shutdown: stopping background work")
        await stop_background(task, stop, SHUTDOWN_GRACE_SECONDS)
        if recovery_task is not None:
            recovery_task.cancel()
            with suppress(asyncio.CancelledError):
                await recovery_task
        from app.infrastructure.realtime import shutdown

        await shutdown()
        await engine.dispose()

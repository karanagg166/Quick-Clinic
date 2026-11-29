"""Lease-based, ordered delivery of durable realtime notification intents."""

import asyncio
import logging
from datetime import timedelta
from uuid import uuid4

from sqlalchemy import and_, or_, select, update

from app.core.resilience import backoff_delay
from app.infrastructure.database import tables, utcnow

logger = logging.getLogger(__name__)

# Realtime pushes are ephemeral (the Notification row is the durable record), so an
# intent that keeps failing is parked after MAX_ATTEMPTS instead of blocking every
# newer intent for that recipient forever. Retries back off exponentially with
# jitter (2s, 4s, ... capped at 5 min) so a recovering Socket.IO/Redis is not stampeded.
MAX_ATTEMPTS = 10
RETRY_BASE_SECONDS = 2.0
RETRY_CAP_SECONDS = 300.0
DEAD_LETTER_ERROR = "Realtime delivery abandoned after repeated failures"


async def dispatch_outbox(db, limit=20):
    from app.infrastructure.realtime import publish_outbox

    outbox = tables["NotificationOutbox"]
    older = outbox.alias("older_outbox")
    now = utcnow()
    rows = (
        (
            await db.execute(
                select(outbox)
                .where(
                    outbox.c.status.in_(("PENDING", "PROCESSING", "FAILED")),
                    outbox.c.attempts < MAX_ATTEMPTS,
                    or_(outbox.c.leaseExpiresAt.is_(None), outbox.c.leaseExpiresAt <= now),
                    or_(outbox.c.nextAttemptAt.is_(None), outbox.c.nextAttemptAt <= now),
                    # One oldest undelivered intent per recipient prevents stale status replay
                    # from overtaking a newer update when multiple workers are active.
                    ~select(older.c.id)
                    .where(
                        older.c.targetUserId == outbox.c.targetUserId,
                        older.c.status != "DELIVERED",
                        older.c.attempts < MAX_ATTEMPTS,  # parked intents no longer block
                        or_(
                            older.c.createdAt < outbox.c.createdAt,
                            and_(older.c.createdAt == outbox.c.createdAt, older.c.id < outbox.c.id),
                        ),
                    )
                    .exists(),
                )
                .order_by(outbox.c.createdAt, outbox.c.id)
                .limit(limit)
                .with_for_update(skip_locked=True)
            )
        )
        .mappings()
        .all()
    )
    lease_owner = str(uuid4())
    ids = [row["id"] for row in rows]
    if not ids:
        return {"delivered": 0, "failed": 0}
    await db.execute(
        update(outbox)
        .where(outbox.c.id.in_(ids))
        .values(
            status="PROCESSING",
            leaseOwner=lease_owner,
            leaseExpiresAt=now + timedelta(seconds=30),
            attempts=outbox.c.attempts + 1,
            lastAttemptAt=now,
        )
    )
    await db.commit()
    result = {"delivered": 0, "failed": 0}
    for row in rows:
        try:
            await asyncio.wait_for(
                publish_outbox(row["channel"], row["targetUserId"], row["payload"]),
                timeout=5.0,
            )
            await db.execute(
                update(outbox)
                .where(outbox.c.id == row["id"], outbox.c.leaseOwner == lease_owner)
                .values(status="DELIVERED", deliveredAt=utcnow(), leaseOwner=None, leaseExpiresAt=None)
            )
            result["delivered"] += 1
        except Exception as exc:
            logger.error("Realtime outbox delivery failed for %s: %s", row["id"], type(exc).__name__)
            attempts = row["attempts"] + 1
            parked = attempts >= MAX_ATTEMPTS
            delay = backoff_delay(attempts, base=RETRY_BASE_SECONDS, cap=RETRY_CAP_SECONDS)
            await db.execute(
                update(outbox)
                .where(outbox.c.id == row["id"], outbox.c.leaseOwner == lease_owner)
                .values(
                    status="FAILED",
                    lastError=DEAD_LETTER_ERROR if parked else "Realtime delivery failed",
                    leaseOwner=None,
                    leaseExpiresAt=None,
                    nextAttemptAt=None if parked else utcnow() + timedelta(seconds=delay),
                )
            )
            result["failed"] += 1
        await db.commit()
    return result

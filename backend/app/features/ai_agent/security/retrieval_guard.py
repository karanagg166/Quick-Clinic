"""Hash and quarantine suspicious document chunks before prompt assembly."""

import hashlib
import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import get_settings
from app.infrastructure.database import tables

from ..interfaces import InjectionClassifier
from ..models.budget import CloudUnavailable
from .injection_guard import SIGNATURE_VERSION, classify_injection, deterministic_risk
from .pii import scan_pii

logger = logging.getLogger(__name__)
table = tables["ai_chunk_scan"]


async def assess_chunk(
    content: str, *, classifier: InjectionClassifier | None = None, require_cloud: bool = False,
) -> tuple[bool, float, bool]:
    """Return (allowed, risk score, cacheable) for one retrieved chunk without persistence.

    Unavailable classifiers fail closed and are not cacheable, so a later scan retries.
    """
    if deterministic_risk(content):
        return False, 1.0, True
    if classifier is not None:
        try:
            score = await classify_injection(scan_pii(content).redacted_text, classifier)
        except CloudUnavailable:
            return False, 0.0, False
        return score < get_settings().ai_injection_threshold, score, True
    if require_cloud:
        return False, 0.0, False
    # Local evidence snippets never become instructions or free-tier input.
    return True, 0.0, True


async def scan_chunk(
    db: AsyncConnection, content: str, *, classifier: InjectionClassifier | None = None,
    require_cloud: bool = False,
) -> tuple[bool, float]:
    settings = get_settings()
    digest = hashlib.sha256(content.encode()).hexdigest()
    # Cached verdicts are keyed by signature set, classifier and threshold, so a
    # tightened rule set rescans chunks that an older rule set allowed.
    version = (
        f"{classifier.version if classifier is not None else 'deterministic'}:"
        f"{SIGNATURE_VERSION}:{settings.ai_injection_threshold}"
    )
    stmt = select(table.c.verdict, table.c.score).where(
        table.c.chunk_hash == digest, table.c.prompt_guard_version == version,
    )
    try:
        async with db.begin_nested():
            existing = (await db.execute(stmt)).first()
            if existing is not None:
                return bool(existing[0]), float(existing[1])
    except SQLAlchemyError:
        pass

    verdict, score, cacheable = await assess_chunk(content, classifier=classifier, require_cloud=require_cloud)
    if not cacheable:
        return verdict, score

    try:
        async with db.begin_nested():
            statement: Any
            if db.dialect.name == "postgresql":
                from sqlalchemy.dialects.postgresql import insert as pg_insert
                statement = pg_insert(table)
            else:
                from sqlalchemy.dialects.sqlite import insert as sqlite_insert
                statement = sqlite_insert(table)
            await db.execute(statement.values(
                chunk_hash=digest, prompt_guard_version=version, verdict=verdict, score=score,
            ).on_conflict_do_nothing())
    except SQLAlchemyError:
        pass
    return verdict, score


async def filter_chunks(
    db: AsyncConnection, items: list[dict[str, Any]], *, classifier: InjectionClassifier | None = None,
    require_cloud: bool = False,
) -> list[dict[str, Any]]:
    result = []
    seen = set()
    for item in items:
        content = item["content"]
        digest = hashlib.sha256(content.encode()).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        allowed, score = await scan_chunk(db, content, classifier=classifier, require_cloud=require_cloud)
        if allowed:
            result.append(item)
        else:
            logger.warning("indirect_injection_blocked", extra={"risk_score": score})
    return result

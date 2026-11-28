"""Transactional invalidation for application writes that can change private answers."""

from collections.abc import Iterable

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection

from .database import tables


async def invalidate_private_answers(
    db: AsyncConnection,
    *,
    user_ids: Iterable[str] = (),
    patient_id: str | None = None,
    doctor_id: str | None = None,
) -> None:
    table = tables["ai_semantic_cache"]
    clauses = [table.c.user_id.in_(list(user_ids))]
    for model, identifier in (("Patient", patient_id), ("Doctor", doctor_id)):
        if identifier is not None:
            owners = tables[model]
            clauses.append(table.c.user_id.in_(select(owners.c.userId).where(owners.c.id == identifier)))
    from sqlalchemy import or_

    try:
        async with db.begin_nested():
            await db.execute(delete(table).where(table.c.scope == "private", or_(*clauses)))
    except SQLAlchemyError as exc:
        # Requests on a rolling deployment before the additive migration may
        # proceed. Any other database failure must roll back the owning write.
        if getattr(getattr(exc, "orig", None), "sqlstate", None) != "42P01":
            raise

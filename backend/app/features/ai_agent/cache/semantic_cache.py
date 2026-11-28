"""Role- and principal-scoped response cache with optional Redis aliases."""

from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import timedelta
from typing import Any, Literal
from uuid import UUID, uuid4

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import Float, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import get_settings
from app.infrastructure.database import tables, utcnow

from ..models.budget import CloudUnavailable
from ..models.providers import normalize_vector
from ..security.pii import scan_pii

CacheStatus = Literal["exact_hit", "semantic_hit", "miss", "bypassed"]
cache = tables["ai_semantic_cache"]


class SemanticCache:
    def __init__(self, db: AsyncConnection, redis: Redis | None = None):
        self.db = db
        self.redis = redis

    @staticmethod
    def exact_key(scope: str, role: str, user_id: str | None, prompt: str, corpus: str, query: str) -> str:
        key = hashlib.sha256(query.encode()).hexdigest()
        return f"qc:semcache:exact:{scope}:{role}:{user_id or '-'}:{prompt}:{corpus}:{key}"

    @staticmethod
    def can_cache(scope: str, role: str, user_id: str | None, query: str) -> bool:
        return (
            ((scope == "global" and user_id is None and not scan_pii(query).has_pii)
             or (scope == "private" and bool(user_id)))
            and role in {"patient", "doctor", "admin"}
        )

    async def get(
        self, *, scope: str, role: str, user_id: str | None, prompt: str,
        corpus: str, query: str, vector: list[float] | None,
    ) -> tuple[CacheStatus, dict[str, Any] | None]:
        if not self.can_cache(scope, role, user_id, query) or self.db.dialect.name != "postgresql":
            return "bypassed", None
        # Rows and Redis aliases are written with masked text, so look them up the same way.
        query = scan_pii(query).redacted_text
        stmt = select(cache).where(
            cache.c.scope == scope, cache.c.user_role == role, cache.c.user_id == user_id,
            cache.c.prompt_version == prompt, cache.c.corpus_version == corpus,
            cache.c.expires_at > utcnow(),
        )
        key = self.exact_key(scope, role, user_id, prompt, corpus, query)
        try:
            async with self.db.begin_nested():
                row = None
                if self.redis is not None:
                    try:
                        async with asyncio.timeout(0.05):
                            alias = await self.redis.get(key)
                        if alias:
                            identifier = str(UUID(alias.decode() if isinstance(alias, bytes) else alias))
                            row = (await self.db.execute(stmt.where(cache.c.id == identifier))).mappings().first()
                    except (RedisError, TimeoutError, UnicodeError, ValueError):
                        pass
                if row is None:
                    row = (await self.db.execute(stmt.where(
                        cache.c.query_text == query
                    ).order_by(cache.c.created_at.desc()).limit(1))).mappings().first()
                status: CacheStatus = "exact_hit"
                if row is None and vector is not None:
                    vector = normalize_vector(vector)
                    distance = cache.c.query_embedding.op("<=>", return_type=Float())(vector)
                    s = get_settings()
                    threshold = s.ai_cache_global_threshold if scope == "global" else s.ai_cache_private_threshold
                    row = (await self.db.execute(stmt.where(
                        distance <= 1 - threshold
                    ).order_by(distance).limit(1))).mappings().first()
                    status = "semantic_hit"
                if row is None or (row["scope"], row["user_role"], row["user_id"]) != (scope, role, user_id):
                    return "miss", None
                if status == "exact_hit" and row["query_text"] != query:
                    return "miss", None
                await self.db.execute(update(cache).where(cache.c.id == row["id"]).values(hit_count=cache.c.hit_count + 1))
                return status, row["response_payload"]
        except (SQLAlchemyError, CloudUnavailable, ValueError):
            return "bypassed", None

    async def put(
        self, *, scope: str, role: str, user_id: str | None, prompt: str,
        corpus: str, query: str, vector: list[float], payload: dict[str, Any],
    ) -> None:
        if not self.can_cache(scope, role, user_id, query) or self.db.dialect.name != "postgresql":
            return
        query = scan_pii(query).redacted_text
        serialized = json.dumps(payload, ensure_ascii=False)
        if scope == "global" and (scan_pii(serialized).has_pii or payload.get("citations")):
            return
        s = get_settings()
        ttl = s.ai_cache_global_ttl if scope == "global" else s.ai_cache_private_ttl
        identifier = str(uuid4())
        try:
            async with self.db.begin_nested():
                await self.db.execute(cache.insert().values(
                    id=identifier, scope=scope, user_id=user_id, user_role=role, query_text=query,
                    query_embedding=normalize_vector(vector), response_payload=payload, prompt_version=prompt,
                    corpus_version=corpus, expires_at=utcnow() + timedelta(seconds=ttl),
                ))
        except (SQLAlchemyError, CloudUnavailable, ValueError):
            return
        if self.redis is not None:
            try:
                async with asyncio.timeout(0.05):
                    await self.redis.set(self.exact_key(scope, role, user_id, prompt, corpus, query), identifier, ex=ttl)
            except (RedisError, TimeoutError):
                pass

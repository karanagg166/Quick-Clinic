"""Exercise real pgvector and Redis fallback across isolated principals."""

from redis.exceptions import ConnectionError

from app.features.ai_agent.cache.semantic_cache import SemanticCache
from app.infrastructure.agent_cache import invalidate_private_answers


class RedisFake:
    lookup = None
    unavailable = False

    async def get(self, key):
        if self.unavailable:
            raise ConnectionError("test Redis unavailable")
        return self.lookup

    async def set(self, key, value, ex):
        self.lookup = value


async def test_postgres_semantic_hits_exact_alias_and_invalidation(pg_engine):
    redis = RedisFake()
    async with pg_engine.begin() as db:
        cache = SemanticCache(db, redis)
        vector = [1.0] + [0.0] * 767
        args = dict(scope="private", role="patient", user_id="case-a", prompt="p1", corpus="v1",
                    query="explain lab units", vector=vector)
        await cache.put(**args, payload={"answer": "a scoped reply"})
        assert redis.lookup
        assert await cache.get(**args) == ("exact_hit", {"answer": "a scoped reply"})
        redis.unavailable = True
        assert await cache.get(**(args | {"query": "what do the lab units mean"})) == (
            "semantic_hit", {"answer": "a scoped reply"},
        )
        for edit in ({"user_id": "case-b"}, {"role": "doctor"}, {"prompt": "p2"}, {"corpus": "v2"}):
            assert await cache.get(**(args | edit)) == ("miss", None)
        assert await cache.get(**(args | {"scope": "not_cacheable"})) == ("bypassed", None)
        await invalidate_private_answers(db, user_ids=("case-a",))
        assert await cache.get(**args) == ("miss", None)


async def test_postgres_additive_migration_creates_rls_and_hnsw(pg_engine):
    from pathlib import Path
    from uuid import uuid4

    from sqlalchemy import text

    migrations = Path(__file__).resolve().parents[2] / "alembic/versions"
    sql = (migrations / "0003_ai_guardrail_cache.sql").read_text()
    schema = f"cache_rehearsal_{uuid4().hex}"
    async with pg_engine.connect() as db:
        async with db.begin():
            await db.execute(text(f"CREATE SCHEMA {schema}"))
            await db.execute(text(f"SET LOCAL search_path TO {schema}, public"))
            for statement in sql.split(";"):
                if statement.strip():
                    await db.execute(text(statement))
            assert (await db.execute(text(
                "SELECT relrowsecurity FROM pg_class JOIN pg_namespace n ON n.oid = relnamespace "
                "WHERE n.nspname = :schema AND relname = 'ai_semantic_cache'"
            ), {"schema": schema})).scalar_one()
            assert "USING hnsw" in (await db.execute(text(
                "SELECT indexdef FROM pg_indexes WHERE schemaname = :schema "
                "AND indexname = 'ai_semantic_cache_embedding_hnsw'"
            ), {"schema": schema})).scalar_one()
            await db.rollback()

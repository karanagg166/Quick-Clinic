"""SQLAlchemy mappings retain existing PostgreSQL names and data; never create tables at startup."""

import json
from collections.abc import AsyncIterator, Mapping
from datetime import datetime
from pathlib import Path
from uuid import uuid4
from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum,
    Float,
    Index,
    Integer,
    MetaData,
    String,
    Text,
    Uuid,
    Table,
    UniqueConstraint,
    ForeignKey,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.types import UserDefinedType
from fastapi import HTTPException
from app.core import clock as clinic_clock
from app.core.config import get_settings


class VectorType(UserDefinedType):
    """pgvector column on PostgreSQL; JSON float list on SQLite tests."""

    cache_ok = True

    def __init__(self, dim: int = 384):
        self.dim = dim

    def get_col_spec(self, **kw) -> str:
        return f"vector({self.dim})"

    def bind_processor(self, dialect):
        if dialect.name == "sqlite":
            return lambda value: json.dumps(value) if value is not None else None

        def process(value):
            if value is None or isinstance(value, str):
                return value
            return "[" + ",".join(str(float(x)) for x in value) + "]"

        return process

    def result_processor(self, dialect, coltype):
        if dialect.name == "sqlite":
            return lambda value: json.loads(value) if isinstance(value, str) else value

        def process(value):
            if value is None or isinstance(value, list):
                return value
            if isinstance(value, str):
                return [float(x) for x in value.strip("[]").split(",") if x.strip()]
            return list(value)

        return process


@compiles(VectorType, "sqlite")
def _compile_vector_sqlite(element: VectorType, compiler, **kw) -> str:
    return "TEXT"


def new_id() -> str:
    return "c" + uuid4().hex


def utcnow() -> datetime:
    # Prisma PostgreSQL DateTime uses timestamp without timezone, containing UTC.
    return clinic_clock.now_utc().replace(tzinfo=None)


schema = json.loads(Path(__file__).with_name("schema.json").read_text())
metadata = MetaData()
tables: dict[str, Table] = {}
for name, model in schema["models"].items():
    columns = []
    for field in model["fields"]:
        kind = field["type"]
        types = {
            "String": String,
            "Int": Integer,
            "Float": Float,
            "Boolean": Boolean,
            "DateTime": Date if field["date"] else DateTime,
            "Json": JSON,
            "Timestamp3": DateTime().with_variant(postgresql.TIMESTAMP(precision=3), "postgresql"),
            "JsonB": JSON().with_variant(postgresql.JSONB(), "postgresql"),
            "Text": Text,
            "Uuid": Uuid(as_uuid=False),
        }
        datatype = types.get(kind)
        if datatype is None and kind.startswith("Vector(") and kind.endswith(")"):
            datatype = VectorType(int(kind[len("Vector(") : -1]))
        if datatype is None:
            datatype = Enum(*schema["enums"][kind], name=kind, validate_strings=True)
        options = dict(
            primary_key=field["primary"],
            nullable=field["nullable"] and not field["primary"],
            unique=field["unique"] and not field["primary"],
        )
        if "default" in field:
            value = field["default"]
            options["default"] = new_id if value == "__id__" else utcnow if value == "__now__" else value
            if value == "__now__":
                options["server_default"] = text("CURRENT_TIMESTAMP")
            elif isinstance(value, bool):
                options["server_default"] = text("true" if value else "false")
            elif isinstance(value, int):
                options["server_default"] = text(str(value))
            elif value != "__id__":
                options["server_default"] = text("'" + value.replace("'", "''") + "'")
        if field["updated"]:
            options["onupdate"] = utcnow
            options.setdefault("default", utcnow)
        args = (
            [ForeignKey(field["foreign_key"], ondelete=field["on_delete"])] if "foreign_key" in field else []
        )
        columns.append(Column(field["name"], datatype, *args, **options))
    constraints = [
        UniqueConstraint(*fields, name=f"{name}_{'_'.join(fields)}_key") for fields in model["unique"]
    ]
    table = tables[name] = Table(name, metadata, *columns, *constraints)
    for fields in model["indexes"]:
        Index(f"{name}_{'_'.join(fields)}_idx", *[table.c[f] for f in fields])
semantic_cache = tables["ai_semantic_cache"]
semantic_cache.append_constraint(CheckConstraint(
    "(scope = 'global' AND user_id IS NULL) OR (scope = 'private' AND user_id IS NOT NULL)",
    name="ai_semantic_cache_scope_check",
))
semantic_cache.append_constraint(CheckConstraint(
    "user_role IN ('patient', 'doctor', 'admin')", name="ai_semantic_cache_role_check",
))
Index("ai_semantic_cache_partition_idx", *(
    semantic_cache.c[name] for name in ("scope", "user_role", "user_id", "prompt_version", "corpus_version", "expires_at")
))
Index(
    "ai_semantic_cache_embedding_hnsw", semantic_cache.c.query_embedding,
    postgresql_using="hnsw", postgresql_ops={"query_embedding": "vector_cosine_ops"},
).ddl_if(dialect="postgresql")
tables["ai_chunk_scan"].append_constraint(CheckConstraint("score BETWEEN 0 AND 1"))

Index(
    "Appointment_active_slot_unique",
    tables["Appointment"].c.slotId,
    unique=True,
    postgresql_where=text("\"status\" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW')"),
    sqlite_where=text("\"status\" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW')"),
)


# Mirrors alembic 0004_hot_path_indexes (EXPLAIN-driven; see docs/architecture/lld.md).
Index("Appointment_patientId_status_idx", tables["Appointment"].c.patientId, tables["Appointment"].c.status)
_outbox = tables["NotificationOutbox"]
Index(
    "NotificationOutbox_targetUserId_createdAt_undelivered_idx",
    _outbox.c.targetUserId,
    _outbox.c.createdAt,
    postgresql_where=text("\"status\" <> 'DELIVERED'"),
    sqlite_where=text("\"status\" <> 'DELIVERED'"),
)
Index(
    "NotificationOutbox_dispatch_idx",
    _outbox.c.createdAt,
    _outbox.c.id,
    postgresql_where=text("\"status\" IN ('PENDING', 'PROCESSING', 'FAILED')"),
    sqlite_where=text("\"status\" IN ('PENDING', 'PROCESSING', 'FAILED')"),
)


def database_url() -> str:
    url = get_settings().database_url
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        # libpq options are not asyncpg connect arguments.
        from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

        parsed = urlsplit(url)
        query = dict(parse_qsl(parsed.query))
        sslmode = query.pop("sslmode", None)
        query.pop("channel_binding", None)
        query.pop("pgbouncer", None)
        if sslmode and sslmode != "disable":
            query["ssl"] = "require" if sslmode in ("require", "prefer") else sslmode
        url = urlunsplit(parsed._replace(query=urlencode(query)))
    return url


def _make_engine():
    url = database_url()
    settings = get_settings()
    is_sqlite = url.startswith("sqlite")
    kwargs = {"pool_pre_ping": True}
    if not is_sqlite:
        server_settings = {
            "application_name": "quick-clinic-api",
            "search_path": f"{settings.db_schema},public" if settings.db_schema != "public" else "public",
        }
        kwargs.update(
            pool_size=settings.db_pool_size,
            max_overflow=settings.db_max_overflow,
            pool_timeout=settings.db_pool_timeout,
            pool_recycle=settings.db_pool_recycle,
            connect_args={"server_settings": server_settings},
        )
    return create_async_engine(url, **kwargs)


engine = _make_engine()


async def get_db() -> AsyncIterator[AsyncConnection]:
    try:
        async with engine.connect() as connection:
            try:
                yield connection
                await connection.commit()
            except BaseException:
                await connection.rollback()
                raise
    except (OSError, TimeoutError, PoolTimeoutError) as exc:
        # asyncpg can raise native socket errors before SQLAlchemy wraps them.
        # Keep connection addresses and credentials out of the HTTP response.
        raise HTTPException(
            503, {"error": "Database temporarily unavailable", "code": "DATABASE_UNAVAILABLE"}
        ) from exc


def public_user(row: Mapping) -> dict:
    return {key: value for key, value in dict(row).items() if key not in ("password", "tokenVersion")}

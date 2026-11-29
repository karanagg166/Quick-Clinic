"""Relationship-based authorization (Zanzibar/SpiceDB-style), in process by default.

Typical use at a call site::

    from app.core import authz

    if not await authz.allowed(db, actor, "read_record", "patient", patient_id):
        raise HTTPException(403, "Forbidden")

See ``quickclinic.zed`` for the schema and docs/architecture/authorization.md.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from app.core.config import get_settings
from .backends import AuthorizationBackend, SpiceDBBackend, export_relationships
from .context import (
    PLATFORM_ID,
    AuthzContext,
    AuthzError,
    Limits,
    ObjectRef,
    SubjectRef,
    begin_request_scope,
    context_for,
    end_request_scope,
    user,
)
from .engine import LocalEngine
from .providers import default_providers
from .schema import Schema, SchemaError, parse_schema

SCHEMA_PATH = Path(__file__).with_name("quickclinic.zed")

__all__ = [
    "PLATFORM_ID", "AuthorizationBackend", "AuthzContext", "AuthzError", "Limits", "LocalEngine",
    "ObjectRef", "Schema", "SchemaError", "SpiceDBBackend", "SubjectRef", "allowed", "backend",
    "begin_request_scope", "context_for", "end_request_scope", "export_relationships", "local_engine",
    "lookup_resources", "lookup_subjects", "parse_schema", "schema", "user",
]


@lru_cache
def schema() -> Schema:
    return parse_schema(SCHEMA_PATH.read_text())


@lru_cache
def local_engine() -> LocalEngine:
    return LocalEngine(schema(), default_providers())


@lru_cache
def backend() -> AuthorizationBackend:
    settings = get_settings()
    if settings.authz_backend == "spicedb":
        return SpiceDBBackend(settings.spicedb_endpoint, settings.spicedb_token,
                              insecure=settings.spicedb_insecure)
    if settings.authz_backend != "local":
        raise RuntimeError("AUTHZ_BACKEND must be 'local' or 'spicedb'")
    return local_engine()


async def allowed(db, actor: dict, permission: str, resource_type: str, resource_id: str, *,
                  seeds=()) -> bool:
    """Does the authenticated ``actor`` hold ``permission`` on the resource?

    ``seeds`` is an iterable of ``(type, id, relation, subjects)`` complete subject
    sets the caller already loaded (e.g. from a locked row), saving provider
    queries. The decision itself is always made by the engine.
    """
    if not isinstance(actor, dict) or not isinstance(actor.get("id"), str) or not isinstance(resource_id, str):
        return False
    ctx = context_for(db, actor)
    for seed_type, seed_id, relation, subjects in seeds:
        ctx.seed(ObjectRef(seed_type, seed_id), relation, subjects)
    return await backend().check(ctx, ObjectRef(resource_type, resource_id), permission, user(actor["id"]))


async def lookup_resources(db, actor: dict, permission: str, resource_type: str,
                           limit: int | None = None) -> list[str]:
    ctx = context_for(db, actor)
    return await backend().lookup_resources(ctx, user(actor["id"]), permission, resource_type, limit)


async def lookup_subjects(db, permission: str, resource_type: str, resource_id: str,
                          subject_type: str = "user", limit: int | None = None) -> list[SubjectRef]:
    ctx = context_for(db, None)
    return await backend().lookup_subjects(ctx, ObjectRef(resource_type, resource_id), permission,
                                           subject_type, limit)

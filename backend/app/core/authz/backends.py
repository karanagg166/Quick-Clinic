"""Pluggable authorization backends.

``LocalEngine`` (default) evaluates the schema in-process over relation providers.
``SpiceDBBackend`` delegates to a self-hosted SpiceDB over gRPC through the
optional ``authzed`` client (``uv sync --extra spicedb``). It is disabled unless
``AUTHZ_BACKEND=spicedb`` and assumes SpiceDB holds the same schema
(``quickclinic.zed``) plus relationships exported with
:func:`export_relationships`, kept current by the operator (for example from the
same transactions that change the source rows).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Protocol

from .context import AuthzContext, ObjectRef, SubjectRef


class AuthorizationBackend(Protocol):
    async def check(self, ctx: AuthzContext, resource: ObjectRef, permission: str,
                    subject: SubjectRef) -> bool: ...

    async def lookup_resources(self, ctx: AuthzContext, subject: SubjectRef, permission: str,
                               resource_type: str, limit: int | None = None) -> list[str]: ...

    async def lookup_subjects(self, ctx: AuthzContext, resource: ObjectRef, permission: str,
                              subject_type: str = "user", limit: int | None = None) -> list[SubjectRef]: ...

    async def expand(self, ctx: AuthzContext, resource: ObjectRef, permission: str) -> dict: ...


class SpiceDBBackend:
    """Thin adapter over ``authzed.api.v1``. Every error fails closed."""

    def __init__(self, endpoint: str, token: str, *, insecure: bool = False, client=None, api=None):
        self._api_module = api
        if client is None:
            try:
                from authzed.api.v1 import AsyncClient
                from grpcutil import bearer_token_credentials, insecure_bearer_token_credentials
            except ImportError as exc:  # pragma: no cover - exercised only with the extra installed
                raise RuntimeError("AUTHZ_BACKEND=spicedb requires the optional 'spicedb' extra") from exc
            if not endpoint or not token:
                raise RuntimeError("SPICEDB_ENDPOINT and SPICEDB_TOKEN are required for AUTHZ_BACKEND=spicedb")
            credentials = insecure_bearer_token_credentials(token) if insecure else bearer_token_credentials(token)
            client = AsyncClient(endpoint, credentials)
        self.client = client

    def _api(self):
        if self._api_module is None:
            from authzed.api import v1

            self._api_module = v1
        return self._api_module

    def _refs(self, resource: ObjectRef, subject: SubjectRef):
        v1 = self._api()
        return (
            v1.ObjectReference(object_type=resource.type, object_id=resource.id),
            v1.SubjectReference(
                object=v1.ObjectReference(object_type=subject.type, object_id=subject.id),
                optional_relation=subject.relation or "",
            ),
        )

    async def check(self, ctx, resource, permission, subject):
        key = ("spicedb", resource, permission, subject)
        if key in ctx.decisions:
            return ctx.decisions[key]
        v1 = self._api()
        try:
            obj, sub = self._refs(resource, subject)
            response = await self.client.CheckPermission(
                v1.CheckPermissionRequest(resource=obj, permission=permission, subject=sub,
                                          consistency=v1.Consistency(fully_consistent=True))
            )
            allowed = response.permissionship == v1.CheckPermissionResponse.PERMISSIONSHIP_HAS_PERMISSION
        except Exception:
            allowed = False
        ctx.decisions[key] = allowed
        return allowed

    async def lookup_resources(self, ctx, subject, permission, resource_type, limit=None):
        v1 = self._api()
        limit = limit or ctx.limits.lookup_limit
        found: list[str] = []
        try:
            _, sub = self._refs(ObjectRef(resource_type, "_"), subject)
            stream = self.client.LookupResources(
                v1.LookupResourcesRequest(resource_object_type=resource_type, permission=permission,
                                          subject=sub, optional_limit=limit)
            )
            async for item in stream:
                found.append(item.resource_object_id)
        except Exception:
            return []
        return sorted(found)[:limit]

    async def lookup_subjects(self, ctx, resource, permission, subject_type="user", limit=None):
        v1 = self._api()
        limit = limit or ctx.limits.lookup_limit
        found: list[SubjectRef] = []
        try:
            obj = v1.ObjectReference(object_type=resource.type, object_id=resource.id)
            stream = self.client.LookupSubjects(
                v1.LookupSubjectsRequest(resource=obj, permission=permission, subject_object_type=subject_type)
            )
            async for item in stream:
                found.append(SubjectRef(subject_type, item.subject.subject_object_id))
        except Exception:
            return []
        return sorted(found)[:limit]

    async def expand(self, ctx, resource, permission):
        v1 = self._api()
        obj = v1.ObjectReference(object_type=resource.type, object_id=resource.id)
        response = await self.client.ExpandPermissionTree(
            v1.ExpandPermissionTreeRequest(resource=obj, permission=permission)
        )
        return {"spicedb": str(response.tree_root)}


async def export_relationships(ctx: AuthzContext, engine, resource_type: str,
                               limit: int = 10_000) -> AsyncIterator[tuple[str, str, str]]:
    """Yield ``(resource, relation, subject)`` tuples derived from source tables.

    Used to backfill a SpiceDB instance from the same providers the local engine
    reads, so both backends answer from identical facts.
    """
    definition = engine.schema.definition(resource_type)
    platform = engine.providers[(resource_type, "platform")] if "platform" in definition.relations else None
    ids = await platform.resources(ctx, SubjectRef("platform", "clinic"), limit) if platform else []
    for resource_id in ids[:limit]:
        resource = ObjectRef(resource_type, resource_id)
        for relation in definition.relations:
            for subject in await engine.providers[(resource_type, relation)].subjects(ctx, resource_id, limit):
                yield str(resource), relation, str(subject)

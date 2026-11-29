"""In-process Zanzibar-style evaluation over relation providers.

Decisions are pure functions of provider data. Evaluation is memoized per
request (:class:`AuthzContext`), bounded in depth and per-hop fan-out, and fails
closed: any :class:`AuthzError` becomes a denial at the public API.
"""

from __future__ import annotations

import logging

from .context import AuthzContext, AuthzError, DepthExceeded, FanoutExceeded, ObjectRef, SubjectRef
from .providers import PlatformLinkProvider, RelationProvider
from .schema import Arrow, Exclusion, Intersection, RelationRef, Schema, SchemaError, Union, render

logger = logging.getLogger(__name__)


class LocalEngine:
    def __init__(self, schema: Schema, providers: dict[tuple[str, str], RelationProvider]):
        missing = [
            f"{name}#{relation}"
            for name, definition in schema.definitions.items()
            for relation in definition.relations
            if (name, relation) not in providers
        ]
        if missing:
            raise SchemaError("Relations without a provider: " + ", ".join(sorted(missing)))
        self.schema = schema
        self.providers = providers

    # ---- public API ---------------------------------------------------------------
    async def check(self, ctx: AuthzContext, resource: ObjectRef, permission: str, subject: SubjectRef) -> bool:
        self.schema.definition(resource.type).kind(permission)
        try:
            return await self._check(ctx, resource, permission, subject, 0)
        except AuthzError as exc:
            logger.warning("Authorization evaluation failed closed (%s) for %s#%s", type(exc).__name__,
                           resource.type, permission)
            return False

    async def lookup_resources(self, ctx, subject: SubjectRef, permission: str, resource_type: str,
                               limit: int | None = None) -> list[str]:
        self.schema.definition(resource_type).kind(permission)
        limit = limit or ctx.limits.lookup_limit
        try:
            candidates = await self._fixpoint(
                ctx, lambda: self._resource_candidates(ctx, resource_type, permission, subject, 0, limit)
            )
        except AuthzError:
            logger.warning("lookup_resources failed closed for %s#%s", resource_type, permission)
            return []
        allowed = []
        for resource_id in sorted(candidates):
            if await self.check(ctx, ObjectRef(resource_type, resource_id), permission, subject):
                allowed.append(resource_id)
                if len(allowed) >= limit:
                    break
        return allowed

    async def lookup_subjects(self, ctx, resource: ObjectRef, permission: str, subject_type: str = "user",
                              limit: int | None = None) -> list[SubjectRef]:
        self.schema.definition(resource.type).kind(permission)
        limit = limit or ctx.limits.lookup_limit
        try:
            candidates = await self._fixpoint(ctx, lambda: self._subject_candidates(ctx, resource, permission, 0))
        except AuthzError:
            logger.warning("lookup_subjects failed closed for %s#%s", resource.type, permission)
            return []
        allowed = []
        for subject in sorted(candidate for candidate in candidates if candidate.type == subject_type):
            if await self.check(ctx, resource, permission, subject):
                allowed.append(subject)
                if len(allowed) >= limit:
                    break
        return allowed

    async def expand(self, ctx, resource: ObjectRef, permission: str, depth: int = 0) -> dict:
        definition = self.schema.definition(resource.type)
        if depth > ctx.limits.max_depth:
            return {"truncated": True, "resource": str(resource), "name": permission}
        if definition.kind(permission) == "relation":
            subjects = await self._subjects(ctx, resource, permission)
            return {"relation": f"{resource.type}#{permission}", "resource": str(resource),
                    "subjects": [str(s) for s in sorted(subjects)]}
        expression = definition.permissions[permission]
        return {"permission": f"{resource.type}#{permission}", "resource": str(resource),
                "expression": render(expression),
                "tree": await self._expand_node(ctx, resource, expression, depth + 1)}

    # ---- check --------------------------------------------------------------------
    async def _check(self, ctx, resource, name, subject, depth) -> bool:
        if depth > ctx.limits.max_depth:
            raise DepthExceeded(f"{resource}#{name}")
        definition = self.schema.definition(resource.type)
        if definition.kind(name) == "relation":
            return await self._has_relation(ctx, resource, name, subject, depth)
        key = (resource, name, subject)
        in_progress = ctx.scratch.setdefault("in_progress", set())
        if key in in_progress:  # a cycle in the data can never grant on its own
            ctx.scratch["cycle_hit"] = True
            return False
        if key in ctx.decisions:
            ctx.stats["memo_hits"] += 1
            return ctx.decisions[key]
        outer_hit = ctx.scratch.pop("cycle_hit", False)
        in_progress.add(key)
        try:
            result = await self._eval(ctx, resource, definition.permissions[name], subject, depth + 1)
        finally:
            in_progress.discard(key)
        tainted = ctx.scratch.pop("cycle_hit", False)
        # A denial that leaned on an unfinished ancestor is provisional: never memoize it.
        if result or not tainted:
            ctx.decisions[key] = result
        if outer_hit or tainted:
            ctx.scratch["cycle_hit"] = True
        return result

    async def _has_relation(self, ctx, resource, relation, subject, depth) -> bool:
        allowed = self.schema.definition(resource.type).relations[relation]
        cached = ctx.subject_sets.get((resource, relation))
        if any(a.type == subject.type and a.relation == subject.relation for a in allowed):
            if cached is not None:
                ctx.stats["memo_hits"] += 1
                if subject in cached:
                    return True
            else:
                fact = (resource, relation, subject)
                if fact not in ctx.facts:
                    ctx.stats["provider_calls"] += 1
                    ctx.facts[fact] = await self.providers[(resource.type, relation)].has(
                        ctx, resource.id, subject
                    )
                else:
                    ctx.stats["memo_hits"] += 1
                if ctx.facts[fact]:
                    return True
        if not any(a.relation for a in allowed):
            return False
        for member in await self._subjects(ctx, resource, relation):  # subject sets, e.g. group#member
            if member.relation and await self._check(ctx, member.object, member.relation, subject, depth + 1):
                return True
        return False

    async def _subjects(self, ctx, resource, relation) -> frozenset:
        key = (resource, relation)
        if key not in ctx.subject_sets:
            ctx.stats["provider_calls"] += 1
            found = await self.providers[(resource.type, relation)].subjects(
                ctx, resource.id, ctx.limits.max_fanout
            )
            if len(found) > ctx.limits.max_fanout:
                raise FanoutExceeded(f"{resource}#{relation}")
            ctx.subject_sets[key] = frozenset(found)
        return ctx.subject_sets[key]

    def _cheap(self, ctx, resource, node, subject) -> bool:
        """True when ``node`` can be decided from memoized facts without a query."""
        if isinstance(node, RelationRef):
            return (resource, node.name, subject) in ctx.facts or (resource, node.name) in ctx.subject_sets
        if isinstance(node, Arrow):
            provider = self.providers.get((resource.type, node.tupleset))
            if isinstance(provider, PlatformLinkProvider):
                return (ObjectRef("platform", "clinic"), node.computed, subject) in ctx.facts
        return False

    async def _eval(self, ctx, resource, node, subject, depth) -> bool:
        if isinstance(node, RelationRef):
            return await self._check(ctx, resource, node.name, subject, depth)
        if isinstance(node, Arrow):
            for target in sorted(await self._subjects(ctx, resource, node.tupleset)):
                if await self._check(ctx, target.object, node.computed, subject, depth + 1):
                    return True
            return False
        if isinstance(node, (Union, Intersection)):
            ordered = sorted(node.children, key=lambda child: not self._cheap(ctx, resource, child, subject))
            want = isinstance(node, Union)
            for child in ordered:  # short-circuit; boolean order does not change the result
                if await self._eval(ctx, resource, child, subject, depth) is want:
                    return want
            return not want
        if isinstance(node, Exclusion):
            return await self._eval(ctx, resource, node.base, subject, depth) and not await self._eval(
                ctx, resource, node.subtract, subject, depth
            )
        raise SchemaError(f"Unknown expression node {node!r}")

    # ---- lookup candidates (over-approximations, verified by check) ---------------
    def _selectivity(self, resource_type, node) -> int:
        if isinstance(node, RelationRef):
            return 0
        if isinstance(node, Arrow):
            provider = self.providers.get((resource_type, node.tupleset))
            return 2 if isinstance(provider, PlatformLinkProvider) else 1
        return 1

    async def _fixpoint(self, ctx, compute):
        """Recursive permissions (``parent->view``) need candidate sets iterated to a fixpoint."""
        ctx.scratch["candidates"], ctx.scratch["expanding"] = {}, set()
        previous = None
        for _ in range(ctx.limits.max_depth + 1):
            result = await compute()
            size = sum(len(found) for found in ctx.scratch["candidates"].values())
            if size == previous:
                return result
            previous = size
        raise DepthExceeded("candidate fixpoint did not converge")

    async def _memo_candidates(self, ctx, key, compute):
        memo, expanding = ctx.scratch["candidates"], ctx.scratch["expanding"]
        if key in expanding:
            return set(memo.get(key, ()))
        expanding.add(key)
        try:
            found = await compute()
        finally:
            expanding.discard(key)
        memo[key] = memo.get(key, set()) | found
        return set(memo[key])

    async def _provider_resources(self, ctx, provider, subject, limit):
        key = ("resources", provider.resource_type, provider.relation, subject)
        if key not in ctx.scratch:
            ctx.stats["provider_calls"] += 1
            ctx.scratch[key] = await provider.resources(ctx, subject, limit)
        return ctx.scratch[key]

    async def _resource_candidates(self, ctx, resource_type, name, subject, depth, limit) -> set[str]:
        if depth > ctx.limits.max_depth:
            raise DepthExceeded(f"{resource_type}#{name}")
        return await self._memo_candidates(
            ctx, ("r", resource_type, name, subject),
            lambda: self._resource_candidates_uncached(ctx, resource_type, name, subject, depth, limit),
        )

    async def _resource_candidates_uncached(self, ctx, resource_type, name, subject, depth, limit) -> set[str]:
        definition = self.schema.definition(resource_type)
        if definition.kind(name) == "permission":
            return await self._expr_candidates(ctx, resource_type, definition.permissions[name], subject,
                                               depth + 1, limit)
        provider = self.providers[(resource_type, name)]
        found: set[str] = set()
        for allowed in definition.relations[name]:
            if allowed.type == subject.type and allowed.relation == subject.relation:
                direct = await self._provider_resources(ctx, provider, subject, limit)
                for resource_id in direct:  # these facts are now known; verification is query-free
                    ctx.facts[(ObjectRef(resource_type, resource_id), name, subject)] = True
                found.update(direct)
            elif allowed.relation:
                holders = await self._resource_candidates(ctx, allowed.type, allowed.relation, subject,
                                                          depth + 1, limit)
                for holder in holders:
                    found.update(await self._provider_resources(
                        ctx, provider, SubjectRef(allowed.type, holder, allowed.relation), limit))
        return found

    async def _expr_candidates(self, ctx, resource_type, node, subject, depth, limit) -> set[str]:
        if isinstance(node, RelationRef):
            return await self._resource_candidates(ctx, resource_type, node.name, subject, depth, limit)
        if isinstance(node, Arrow):
            provider = self.providers[(resource_type, node.tupleset)]
            found: set[str] = set()
            for target_type in self.schema.tupleset_targets(resource_type, node.tupleset):
                for target in await self._resource_candidates(ctx, target_type, node.computed, subject,
                                                              depth + 1, limit):
                    found.update(await self._provider_resources(ctx, provider, SubjectRef(target_type, target), limit))
            return found
        if isinstance(node, Union):
            found = set()
            for child in node.children:
                found |= await self._expr_candidates(ctx, resource_type, child, subject, depth, limit)
            return found
        if isinstance(node, Intersection):
            # Any child's candidates over-approximate the intersection; use the most selective.
            child = min(node.children, key=lambda item: self._selectivity(resource_type, item))
            return await self._expr_candidates(ctx, resource_type, child, subject, depth, limit)
        if isinstance(node, Exclusion):
            return await self._expr_candidates(ctx, resource_type, node.base, subject, depth, limit)
        raise SchemaError(f"Unknown expression node {node!r}")

    async def _subject_candidates(self, ctx, resource, name, depth) -> set[SubjectRef]:
        if depth > ctx.limits.max_depth:
            raise DepthExceeded(f"{resource}#{name}")
        return await self._memo_candidates(
            ctx, ("s", resource, name), lambda: self._subject_candidates_uncached(ctx, resource, name, depth)
        )

    async def _subject_candidates_uncached(self, ctx, resource, name, depth) -> set[SubjectRef]:
        definition = self.schema.definition(resource.type)
        if definition.kind(name) == "relation":
            found: set[SubjectRef] = set()
            for member in await self._subjects(ctx, resource, name):
                if member.relation:
                    found |= await self._subject_candidates(ctx, member.object, member.relation, depth + 1)
                else:
                    found.add(member)
            return found
        return await self._expr_subjects(ctx, resource, definition.permissions[name], depth + 1)

    async def _expr_subjects(self, ctx, resource, node, depth) -> set[SubjectRef]:
        if isinstance(node, RelationRef):
            return await self._subject_candidates(ctx, resource, node.name, depth)
        if isinstance(node, Arrow):
            found: set[SubjectRef] = set()
            for target in await self._subjects(ctx, resource, node.tupleset):
                found |= await self._subject_candidates(ctx, target.object, node.computed, depth + 1)
            return found
        if isinstance(node, Union):
            found = set()
            for child in node.children:
                found |= await self._expr_subjects(ctx, resource, child, depth)
            return found
        if isinstance(node, Intersection):
            child = min(node.children, key=lambda item: self._selectivity(resource.type, item))
            return await self._expr_subjects(ctx, resource, child, depth)
        if isinstance(node, Exclusion):
            return await self._expr_subjects(ctx, resource, node.base, depth)
        raise SchemaError(f"Unknown expression node {node!r}")

    # ---- expand -------------------------------------------------------------------
    async def _expand_node(self, ctx, resource, node, depth) -> dict:
        if isinstance(node, RelationRef):
            return await self.expand(ctx, resource, node.name, depth)
        if isinstance(node, Arrow):
            via = []
            for target in sorted(await self._subjects(ctx, resource, node.tupleset)):
                via.append(await self.expand(ctx, target.object, node.computed, depth + 1))
            return {"arrow": f"{node.tupleset}->{node.computed}", "via": via}
        if isinstance(node, (Union, Intersection)):
            key = "union" if isinstance(node, Union) else "intersection"
            return {key: [await self._expand_node(ctx, resource, child, depth) for child in node.children]}
        if isinstance(node, Exclusion):
            return {"exclusion": {"base": await self._expand_node(ctx, resource, node.base, depth),
                                  "subtract": await self._expand_node(ctx, resource, node.subtract, depth)}}
        raise SchemaError(f"Unknown expression node {node!r}")

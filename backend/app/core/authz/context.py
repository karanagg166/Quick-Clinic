"""Object references, limits and the request-scoped decision memo."""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

PLATFORM_ID = "clinic"


class AuthzError(Exception):
    """Base class for evaluation failures. Callers must treat these as a denial."""


class DepthExceeded(AuthzError):
    pass


class FanoutExceeded(AuthzError):
    pass


@dataclass(frozen=True, order=True)
class ObjectRef:
    type: str
    id: str

    def __str__(self) -> str:
        return f"{self.type}:{self.id}"


@dataclass(frozen=True, order=True)
class SubjectRef:
    type: str
    id: str
    relation: str | None = None

    @property
    def object(self) -> ObjectRef:
        return ObjectRef(self.type, self.id)

    def __str__(self) -> str:
        return f"{self.type}:{self.id}" + (f"#{self.relation}" if self.relation else "")


def user(user_id: str) -> SubjectRef:
    return SubjectRef("user", user_id)


@dataclass(frozen=True)
class Limits:
    # Our deepest chain is document -> patient -> platform (3 hops); 12 leaves headroom.
    max_depth: int = 12
    # Arrow/userset enumeration cap per hop. Exceeding it fails closed.
    max_fanout: int = 500
    # Default page size for lookup_resources / lookup_subjects.
    lookup_limit: int = 1000


@dataclass
class AuthzContext:
    """Per-request evaluation state.

    ``facts`` memoizes point lookups ``(resource, relation, subject) -> bool``;
    ``subject_sets`` memoizes complete forward sets ``(resource, relation)``;
    ``decisions`` memoizes permission results. Seeds let callers that already
    loaded a row (e.g. the authenticated actor or a locked relation row) share it
    with the engine instead of paying for another query.
    """

    db: Any
    actor: dict | None = None
    limits: Limits = field(default_factory=Limits)
    facts: dict = field(default_factory=dict)
    subject_sets: dict = field(default_factory=dict)
    decisions: dict = field(default_factory=dict)
    scratch: dict = field(default_factory=dict)
    stats: dict = field(default_factory=lambda: {"provider_calls": 0, "memo_hits": 0})

    def __post_init__(self):
        if self.actor and isinstance(self.actor.get("id"), str):
            self.seed_actor(self.actor)

    def seed_actor(self, actor: dict) -> None:
        """Seed platform role facts from an already authenticated user row."""
        subject = user(actor["id"])
        platform = ObjectRef("platform", PLATFORM_ID)
        role = str(actor.get("role", "")).upper()
        for relation, expected in (("administrator", "ADMIN"), ("doctor", "DOCTOR"), ("patient", "PATIENT")):
            self.facts[(platform, relation, subject)] = role == expected
        if "isActive" in actor:
            self.facts[(platform, "deactivated", subject)] = actor["isActive"] is not True

    def seed(self, resource: ObjectRef, relation: str, subjects) -> None:
        """Record the complete subject set of ``resource#relation``."""
        self.subject_sets[(resource, relation)] = frozenset(subjects)

    def invalidate(self) -> None:
        """Forget derived state after this request mutates authorization sources."""
        self.facts.clear()
        self.subject_sets.clear()
        self.decisions.clear()
        self.scratch.clear()
        if self.actor:
            self.seed_actor(self.actor)


# Set to a dict by the HTTP middleware so one request reuses one context per
# (connection, actor). Outside a request every call gets a fresh context.
_request_scope: ContextVar[dict | None] = ContextVar("authz_request_scope", default=None)


def begin_request_scope():
    return _request_scope.set({})


def end_request_scope(token) -> None:
    _request_scope.reset(token)


def context_for(db, actor: dict | None) -> AuthzContext:
    scope = _request_scope.get()
    if scope is None:
        return AuthzContext(db, actor)
    key = (id(db), (actor or {}).get("id"), (actor or {}).get("role"))
    context = scope.get(key)
    if context is None or context.db is not db:
        context = scope[key] = AuthzContext(db, actor)
    return context

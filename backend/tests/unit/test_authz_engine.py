"""Engine semantics over in-memory relation providers, including deny-by-default properties."""

import pytest
from hypothesis import given, settings, strategies as st

from app.core.authz import AuthzContext, Limits, LocalEngine, ObjectRef, SchemaError, SubjectRef, parse_schema
from app.core.authz.providers import RelationProvider

SCHEMA = """
definition user {}
definition group { relation member: user | group#member }
definition folder {
  relation viewer: user | group#member
  relation parent: folder
  permission view = viewer + parent->view
}
definition doc {
  relation folder: folder
  relation owner: user
  relation editor: user
  relation banned: user
  permission edit = owner + editor
  permission view = (edit + folder->view) - banned
  permission strict = owner & editor
}
"""


class TupleProvider(RelationProvider):
    def __init__(self, resource_type, relation, tuples):
        self.resource_type, self.relation = resource_type, relation
        self.tuples = tuples  # set[(resource_id, SubjectRef)]
        self.calls = 0

    async def has(self, ctx, resource_id, subject):
        self.calls += 1
        return (resource_id, subject) in self.tuples

    async def subjects(self, ctx, resource_id, limit):
        self.calls += 1
        return sorted(s for r, s in self.tuples if r == resource_id)[: limit + 1]

    async def resources(self, ctx, subject, limit):
        self.calls += 1
        return sorted({r for r, s in self.tuples if s == subject})[: limit + 1]


def build(tuples=()):
    schema = parse_schema(SCHEMA)
    store = {(d, r): set() for d, definition in schema.definitions.items() for r in definition.relations}
    for resource, relation, subject in tuples:
        store[(resource.type, relation)].add((resource.id, subject))
    providers = {key: TupleProvider(*key, value) for key, value in store.items()}
    return LocalEngine(schema, providers), providers


def u(name):
    return SubjectRef("user", name)


def ctx(limits=None):
    return AuthzContext(db=None, limits=limits or Limits())


DOC, FOLDER, ROOT = ObjectRef("doc", "d1"), ObjectRef("folder", "f1"), ObjectRef("folder", "root")
WORLD = [
    (DOC, "owner", u("alice")),
    (DOC, "editor", u("bob")),
    (DOC, "banned", u("bob")),
    (DOC, "folder", SubjectRef("folder", "f1")),
    (FOLDER, "parent", SubjectRef("folder", "root")),
    (ROOT, "viewer", SubjectRef("group", "staff", "member")),
    (ObjectRef("group", "staff"), "member", SubjectRef("group", "nurses", "member")),
    (ObjectRef("group", "nurses"), "member", u("carol")),
]


async def test_union_arrow_userset_and_exclusion():
    engine, _ = build(WORLD)
    c = ctx()
    assert await engine.check(c, DOC, "view", u("alice"))
    assert await engine.check(c, DOC, "view", u("carol"))  # doc -> folder -> root -> group -> group
    assert await engine.check(c, DOC, "edit", u("bob"))
    assert not await engine.check(c, DOC, "view", u("bob"))  # banned is excluded
    assert not await engine.check(c, DOC, "strict", u("alice"))  # intersection
    assert not await engine.check(c, DOC, "view", u("mallory"))


async def test_lookups_agree_with_check_and_expand_explains():
    engine, _ = build(WORLD)
    assert await engine.lookup_resources(ctx(), u("carol"), "view", "doc") == ["d1"]
    assert await engine.lookup_resources(ctx(), u("bob"), "view", "doc") == []
    subjects = await engine.lookup_subjects(ctx(), DOC, "view")
    assert subjects == [u("alice"), u("carol")]
    tree = await engine.expand(ctx(), DOC, "view")
    assert tree["expression"] == "(edit + folder->view) - banned"
    assert tree["tree"]["exclusion"]["subtract"]["subjects"] == ["user:bob"]


async def test_memoization_reuses_provider_answers_within_a_context():
    engine, providers = build(WORLD)
    c = ctx()
    assert await engine.check(c, DOC, "view", u("alice"))
    first = sum(p.calls for p in providers.values())
    assert await engine.check(c, DOC, "view", u("alice"))
    assert await engine.check(c, DOC, "edit", u("alice"))
    assert sum(p.calls for p in providers.values()) == first
    assert c.stats["memo_hits"] >= 2


async def test_depth_bound_fails_closed():
    chain = [(ObjectRef("folder", f"f{i}"), "parent", SubjectRef("folder", f"f{i + 1}")) for i in range(30)]
    chain.append((ObjectRef("folder", "f30"), "viewer", u("deep")))
    engine, _ = build(chain)
    assert await engine.check(ctx(Limits(max_depth=200)), ObjectRef("folder", "f0"), "view", u("deep"))
    assert not await engine.check(ctx(Limits(max_depth=12)), ObjectRef("folder", "f0"), "view", u("deep"))


async def test_fanout_bound_fails_closed():
    many = [(DOC, "folder", SubjectRef("folder", f"f{i:03}")) for i in range(50)]
    many.append((ObjectRef("folder", "f049"), "viewer", u("zed")))
    engine, _ = build(many)
    assert await engine.check(ctx(Limits(max_fanout=100)), DOC, "view", u("zed"))
    assert not await engine.check(ctx(Limits(max_fanout=10)), DOC, "view", u("zed"))


async def test_unknown_types_and_permissions_raise_instead_of_granting():
    engine, _ = build(WORLD)
    with pytest.raises(SchemaError):
        await engine.check(ctx(), ObjectRef("nope", "x"), "view", u("alice"))
    with pytest.raises(SchemaError):
        await engine.check(ctx(), DOC, "delete", u("alice"))


def test_every_relation_needs_a_provider():
    with pytest.raises(SchemaError, match="without a provider"):
        LocalEngine(parse_schema(SCHEMA), {})


# ---- property-style deny-by-default checks --------------------------------------
USERS = [u(name) for name in ("alice", "bob", "carol", "dave")]
DOCS = [ObjectRef("doc", f"d{i}") for i in range(3)]
FOLDERS = [ObjectRef("folder", f"f{i}") for i in range(3)]
facts = st.lists(
    st.one_of(
        st.tuples(st.sampled_from(DOCS), st.sampled_from(["owner", "editor", "banned"]), st.sampled_from(USERS)),
        st.tuples(st.sampled_from(DOCS), st.just("folder"), st.sampled_from([SubjectRef("folder", f.id) for f in FOLDERS])),
        st.tuples(st.sampled_from(FOLDERS), st.just("viewer"), st.sampled_from(USERS)),
        st.tuples(st.sampled_from(FOLDERS), st.just("parent"), st.sampled_from([SubjectRef("folder", f.id) for f in FOLDERS])),
    ),
    max_size=14,
)


def oracle_view(world, doc, subject):
    has = lambda resource, relation, s: (resource, relation, s) in world  # noqa: E731

    def folder_view(folder, seen):
        if folder in seen:
            return False
        if has(folder, "viewer", subject):
            return True
        return any(folder_view(ObjectRef("folder", s.id), seen | {folder})
                   for (r, rel, s) in world if r == folder and rel == "parent")

    edit = has(doc, "owner", subject) or has(doc, "editor", subject)
    via_folder = any(folder_view(ObjectRef("folder", s.id), frozenset())
                     for (r, rel, s) in world if r == doc and rel == "folder")
    return (edit or via_folder) and not has(doc, "banned", subject)


@settings(max_examples=120, deadline=None)
@given(facts)
async def test_decisions_match_an_independent_oracle(world):
    world = set(world)
    engine, _ = build(world)
    for doc in DOCS:
        for subject in USERS:
            assert await engine.check(ctx(), doc, "view", subject) == oracle_view(world, doc, subject)


@settings(max_examples=120, deadline=None)
@given(facts)
async def test_lookups_are_exactly_the_checked_set_and_exclusion_never_widens(world):
    engine, _ = build(set(world))
    for subject in USERS:
        found = set(await engine.lookup_resources(ctx(), subject, "view", "doc"))
        checked = {d.id for d in DOCS if await engine.check(ctx(), d, "view", subject)}
        assert found == checked
        for doc in DOCS:
            if await engine.check(ctx(), doc, "view", subject):
                assert await engine.check(ctx(), doc, "edit", subject) or any(
                    (r, rel) == (doc, "folder") for r, rel, _ in world
                )
    for doc in DOCS:
        subjects = set(await engine.lookup_subjects(ctx(), doc, "view"))
        assert subjects == {s for s in USERS if await engine.check(ctx(), doc, "view", s)}


@settings(max_examples=80, deadline=None)
@given(facts, st.text(min_size=1, max_size=12))
async def test_unrelated_subjects_and_unknown_ids_are_always_denied(world, stranger):
    engine, _ = build(set(world))
    outsider = SubjectRef("user", "zz-" + stranger)
    for doc in DOCS + [ObjectRef("doc", "missing-" + stranger)]:
        for permission in ("view", "edit", "strict"):
            assert not await engine.check(ctx(), doc, permission, outsider)
    assert await engine.lookup_resources(ctx(), outsider, "view", "doc") == []
    # Folders are not users: a subject of the wrong type never matches a user relation.
    assert not await engine.check(ctx(), DOCS[0], "edit", SubjectRef("folder", "alice"))


async def test_empty_world_denies_everything():
    engine, _ = build()
    for doc in DOCS:
        for subject in USERS:
            for permission in ("view", "edit", "strict"):
                assert not await engine.check(ctx(), doc, permission, subject)


async def test_denials_reached_through_a_data_cycle_are_not_memoized():
    f1, f2, f3 = (ObjectRef("folder", name) for name in ("f1", "f2", "f3"))
    engine, _ = build([
        (f1, "parent", SubjectRef("folder", "f2")),
        (f2, "parent", SubjectRef("folder", "f1")),
        (f1, "parent", SubjectRef("folder", "f3")),
        (f3, "viewer", u("erin")),
    ])
    shared = ctx()
    assert await engine.check(shared, f1, "view", u("erin"))
    # f2 -> f1 -> f3 grants; a provisional "False" for f2 computed inside f1's cycle must not stick.
    assert await engine.check(shared, f2, "view", u("erin"))


class FakeV1:
    """Minimal stand-in for ``authzed.api.v1`` message types."""

    class CheckPermissionResponse:
        PERMISSIONSHIP_HAS_PERMISSION = 2

    def __getattr__(self, name):
        return lambda **fields: (name, fields)


class FakeSpiceDB:
    def __init__(self, allowed, fail=False):
        self.allowed, self.fail, self.requests = allowed, fail, []

    async def CheckPermission(self, request):
        self.requests.append(request)
        if self.fail:
            raise RuntimeError("unavailable")
        fields = request[1]
        key = (fields["resource"][1]["object_id"], fields["subject"][1]["object"][1]["object_id"])

        class Response:
            permissionship = 2 if key in self.allowed else 1

        return Response()

    def LookupResources(self, request):
        async def stream():
            class Item:
                resource_object_id = "d1"

            yield Item()

        return stream()


async def test_spicedb_adapter_maps_requests_memoizes_and_fails_closed():
    from app.core.authz import SpiceDBBackend

    client = FakeSpiceDB({("d1", "alice")})
    backend = SpiceDBBackend("unused", "unused", client=client, api=FakeV1())
    c = ctx()
    assert await backend.check(c, DOC, "view", u("alice"))
    assert await backend.check(c, DOC, "view", u("alice"))
    assert len(client.requests) == 1  # memoized per request
    assert not await backend.check(c, DOC, "view", u("bob"))
    assert await backend.lookup_resources(c, u("alice"), "view", "doc") == ["d1"]
    broken = SpiceDBBackend("unused", "unused", client=FakeSpiceDB(set(), fail=True), api=FakeV1())
    assert not await broken.check(ctx(), DOC, "view", u("alice"))


def test_spicedb_backend_is_opt_in(monkeypatch):
    from app.core import authz
    from app.core.config import get_settings

    authz.backend.cache_clear()
    try:
        assert isinstance(authz.backend(), LocalEngine)
        monkeypatch.setattr(get_settings(), "authz_backend", "bogus")
        authz.backend.cache_clear()
        with pytest.raises(RuntimeError, match="AUTHZ_BACKEND"):
            authz.backend()
    finally:
        authz.backend.cache_clear()

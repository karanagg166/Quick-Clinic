"""Zed-subset parser: precedence, validation and round-tripping."""

import pytest
from hypothesis import given, settings, strategies as st

from app.core import authz
from app.core.authz.schema import (
    Arrow,
    Exclusion,
    Intersection,
    RelationRef,
    SchemaError,
    Union,
    parse_schema,
    render,
)

BASE = """
definition user {}
definition folder { relation viewer: user }
definition doc {
  relation parent: folder
  relation a: user
  relation b: user
  relation c: user
  permission p = %s
}
"""


def expression(text):
    return parse_schema(BASE % text).definitions["doc"].permissions["p"]


def test_union_binds_tighter_than_intersection_and_exclusion_like_spicedb():
    assert expression("a + b & c") == Intersection((Union((RelationRef("a"), RelationRef("b"))), RelationRef("c")))
    assert expression("a + b - c") == Exclusion(Union((RelationRef("a"), RelationRef("b"))), RelationRef("c"))
    assert expression("a + (b & c)") == Union((RelationRef("a"), Intersection((RelationRef("b"), RelationRef("c")))))
    assert expression("a - b - c") == Exclusion(Exclusion(RelationRef("a"), RelationRef("b")), RelationRef("c"))


def test_arrow_binds_tightest():
    assert expression("a + parent->viewer") == Union((RelationRef("a"), Arrow("parent", "viewer")))


def test_comments_and_subject_relation_types_parse():
    schema = parse_schema(
        """
        // line comment
        definition user {}
        /* block
           comment */
        definition group { relation member: user | group#member }
        """
    )
    allowed = schema.definitions["group"].relations["member"]
    assert [str(item) for item in allowed] == ["user", "group#member"]


@pytest.mark.parametrize(
    "text, message",
    [
        ("definition user {} definition user {}", "Duplicate definition"),
        ("definition doc { relation a: missing }", "Unknown object type"),
        ("definition user {} definition doc { relation a: user permission p = b }", "no relation or permission"),
        ("definition user {} definition doc { relation a: user permission q = a permission p = q->x }",
         "must be a relation"),
        ("definition user {} definition doc { relation a: user permission p = a->x }", "no relation or permission"),
        ("definition user {} definition doc { relation a: user permission p = q permission q = p }", "cycle"),
        ("definition user {} definition doc { relation a: user permission p = a + }", "Expected"),
        ("definition doc { relation permission: user }", "Expected an identifier"),
        ("definition doc { relation a: user; }", "Unexpected character"),
    ],
)
def test_invalid_schemas_are_rejected(text, message):
    with pytest.raises(SchemaError, match=message):
        parse_schema(text)


def test_shipped_schema_is_valid_and_every_relation_has_a_provider():
    engine = authz.local_engine()
    assert {"user", "platform", "patient", "medical_document", "chat_room", "appointment"} <= set(
        engine.schema.definitions
    )
    assert render(engine.schema.definitions["patient"].permissions["read_record"]) == (
        "own + administer + treating_doctor"
    )


leaves = st.sampled_from([RelationRef("a"), RelationRef("b"), RelationRef("c"), Arrow("parent", "viewer")])
trees = st.recursive(
    leaves,
    lambda children: st.one_of(
        st.lists(children, min_size=2, max_size=3).map(lambda items: Union(tuple(items))),
        st.lists(children, min_size=2, max_size=3).map(lambda items: Intersection(tuple(items))),
        st.tuples(children, children).map(lambda pair: Exclusion(*pair)),
    ),
    max_leaves=8,
)


def _normalise(node):
    """Flatten nested unions/intersections, which the parser builds n-ary."""
    if isinstance(node, (Union, Intersection)):
        kind, flat = type(node), []
        for child in map(_normalise, node.children):
            flat.extend(child.children if isinstance(child, kind) else (child,))
        return kind(tuple(flat))
    if isinstance(node, Exclusion):
        return Exclusion(_normalise(node.base), _normalise(node.subtract))
    return node


@settings(max_examples=150, deadline=None)
@given(trees)
def test_render_then_parse_round_trips(tree):
    assert _normalise(expression(render(tree))) == _normalise(tree)

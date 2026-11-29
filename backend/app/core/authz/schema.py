"""A SpiceDB-compatible subset of the Zed schema language.

Supported: ``definition``, ``relation name: type | type#relation``, ``permission
name = expr`` with union (``+``), intersection (``&``), exclusion (``-``), arrows
(``tupleset->computed``), parentheses and ``//`` / ``/* */`` comments.

Precedence follows SpiceDB: ``->`` binds tightest, then ``+``, then ``&`` and
``-`` (left associative, equal precedence). So ``a + b & c`` means
``(a + b) & c``. Use parentheses in schemas to keep intent obvious.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field


class SchemaError(ValueError):
    """The schema text or a reference into it is invalid."""


@dataclass(frozen=True)
class RelationRef:
    name: str


@dataclass(frozen=True)
class Arrow:
    tupleset: str
    computed: str


@dataclass(frozen=True)
class Union:
    children: tuple


@dataclass(frozen=True)
class Intersection:
    children: tuple


@dataclass(frozen=True)
class Exclusion:
    base: object
    subtract: object


@dataclass(frozen=True)
class AllowedType:
    type: str
    relation: str | None = None

    def __str__(self) -> str:
        return f"{self.type}#{self.relation}" if self.relation else self.type


@dataclass
class Definition:
    name: str
    relations: dict[str, tuple[AllowedType, ...]] = field(default_factory=dict)
    permissions: dict[str, object] = field(default_factory=dict)

    def kind(self, name: str) -> str:
        if name in self.relations:
            return "relation"
        if name in self.permissions:
            return "permission"
        raise SchemaError(f"{self.name} has no relation or permission named {name!r}")


@dataclass
class Schema:
    definitions: dict[str, Definition]

    def definition(self, name: str) -> Definition:
        try:
            return self.definitions[name]
        except KeyError:
            raise SchemaError(f"Unknown object type {name!r}") from None

    def tupleset_targets(self, resource_type: str, tupleset: str) -> tuple[str, ...]:
        definition = self.definition(resource_type)
        if tupleset not in definition.relations:
            raise SchemaError(f"Arrow tupleset {resource_type}#{tupleset} must be a relation")
        return tuple(allowed.type for allowed in definition.relations[tupleset])


_TOKEN = re.compile(
    r"\s+|//[^\n]*|/\*.*?\*/|(?P<arrow>->)|(?P<ident>[a-z][a-z0-9_]*)|(?P<sym>[{}:|=+&\-()#])",
    re.DOTALL,
)


def _tokens(text: str) -> list[str]:
    tokens, position = [], 0
    while position < len(text):
        match = _TOKEN.match(text, position)
        if not match:
            raise SchemaError(f"Unexpected character {text[position]!r} at offset {position}")
        position = match.end()
        token = match.group("arrow") or match.group("ident") or match.group("sym")
        if token:
            tokens.append(token)
    return tokens


class _Parser:
    def __init__(self, text: str):
        self.tokens = _tokens(text)
        self.index = 0

    def peek(self) -> str | None:
        return self.tokens[self.index] if self.index < len(self.tokens) else None

    def take(self, expected: str | None = None) -> str:
        token = self.peek()
        if token is None or (expected is not None and token != expected):
            raise SchemaError(f"Expected {expected or 'a token'}, found {token!r}")
        self.index += 1
        return token

    def ident(self) -> str:
        token = self.take()
        if not re.fullmatch(r"[a-z][a-z0-9_]*", token) or token in ("definition", "relation", "permission"):
            raise SchemaError(f"Expected an identifier, found {token!r}")
        return token

    def schema(self) -> Schema:
        definitions: dict[str, Definition] = {}
        while self.peek() is not None:
            self.take("definition")
            definition = Definition(self.ident())
            if definition.name in definitions:
                raise SchemaError(f"Duplicate definition {definition.name!r}")
            self.take("{")
            while self.peek() != "}":
                keyword = self.take()
                name = self.ident()
                if name in definition.relations or name in definition.permissions:
                    raise SchemaError(f"Duplicate member {definition.name}#{name}")
                if keyword == "relation":
                    self.take(":")
                    allowed = [self.allowed_type()]
                    while self.peek() == "|":
                        self.take("|")
                        allowed.append(self.allowed_type())
                    definition.relations[name] = tuple(allowed)
                elif keyword == "permission":
                    self.take("=")
                    definition.permissions[name] = self.expression()
                else:
                    raise SchemaError(f"Expected relation or permission, found {keyword!r}")
            self.take("}")
            definitions[definition.name] = definition
        schema = Schema(definitions)
        validate(schema)
        return schema

    def allowed_type(self) -> AllowedType:
        name = self.ident()
        if self.peek() == "#":
            self.take("#")
            return AllowedType(name, self.ident())
        return AllowedType(name)

    # expression := union (("&" | "-") union)*
    def expression(self):
        node = self.union()
        while self.peek() in ("&", "-"):
            operator = self.take()
            right = self.union()
            if operator == "-":
                node = Exclusion(node, right)
            else:
                children = node.children if isinstance(node, Intersection) else (node,)
                node = Intersection(children + (right,))
        return node

    def union(self):
        children = [self.term()]
        while self.peek() == "+":
            self.take("+")
            children.append(self.term())
        return children[0] if len(children) == 1 else Union(tuple(children))

    def term(self):
        if self.peek() == "(":
            self.take("(")
            node = self.expression()
            self.take(")")
            return node
        name = self.ident()
        if self.peek() == "->":
            self.take("->")
            return Arrow(name, self.ident())
        return RelationRef(name)


def parse_schema(text: str) -> Schema:
    return _Parser(text).schema()


def validate(schema: Schema) -> None:
    """Reject dangling references and permission cycles that never reach a relation."""
    for definition in schema.definitions.values():
        for relation, allowed in definition.relations.items():
            for item in allowed:
                target = schema.definition(item.type)
                if item.relation:
                    target.kind(item.relation)
        for name, expression in definition.permissions.items():
            _validate_expression(schema, definition, expression)
        for name in definition.permissions:
            _reject_local_cycle(definition, name, ())


def _validate_expression(schema: Schema, definition: Definition, node) -> None:
    if isinstance(node, RelationRef):
        definition.kind(node.name)
    elif isinstance(node, Arrow):
        for target in schema.tupleset_targets(definition.name, node.tupleset):
            schema.definition(target).kind(node.computed)
    elif isinstance(node, (Union, Intersection)):
        for child in node.children:
            _validate_expression(schema, definition, child)
    elif isinstance(node, Exclusion):
        _validate_expression(schema, definition, node.base)
        _validate_expression(schema, definition, node.subtract)


def _local_refs(node) -> set[str]:
    if isinstance(node, RelationRef):
        return {node.name}
    if isinstance(node, (Union, Intersection)):
        return set().union(*(_local_refs(child) for child in node.children))
    if isinstance(node, Exclusion):
        return _local_refs(node.base) | _local_refs(node.subtract)
    return set()


def _reject_local_cycle(definition: Definition, name: str, path: tuple[str, ...]) -> None:
    if name in path:
        raise SchemaError(f"Permission cycle in {definition.name}: {' -> '.join(path + (name,))}")
    if name not in definition.permissions:
        return
    for ref in _local_refs(definition.permissions[name]):
        _reject_local_cycle(definition, ref, path + (name,))


def render(node) -> str:
    """Render an expression back to Zed (fully parenthesised where operators mix)."""
    if isinstance(node, RelationRef):
        return node.name
    if isinstance(node, Arrow):
        return f"{node.tupleset}->{node.computed}"
    if isinstance(node, Union):
        return " + ".join(_wrap(child) for child in node.children)
    if isinstance(node, Intersection):
        return " & ".join(_wrap(child) for child in node.children)
    if isinstance(node, Exclusion):
        return f"{_wrap(node.base)} - {_wrap(node.subtract)}"
    raise SchemaError(f"Unknown expression node {node!r}")


def _wrap(node) -> str:
    text = render(node)
    return f"({text})" if isinstance(node, (Union, Intersection, Exclusion)) else text

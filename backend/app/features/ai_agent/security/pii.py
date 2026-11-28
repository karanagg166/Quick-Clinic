"""Deterministic identifier detection and masking for untrusted text."""

import re
from dataclasses import dataclass

_D = (
    "0123456789", "1234067895", "2340178956", "3401289567", "4012395678",
    "5987604321", "6598710432", "7659821043", "8765932104", "9876543210",
)
_P = ("0123456789", "1576283094", "5803796142", "8916043527",
      "9453126870", "4286573901", "2793806415", "7046913258")


@dataclass(frozen=True, slots=True)
class PiiEntity:
    kind: str
    start: int
    end: int


@dataclass(frozen=True, slots=True)
class PiiScanResult:
    has_pii: bool
    entities: list[PiiEntity]
    redacted_text: str


def _digits(value: str) -> str:
    return "".join(re.findall(r"[0-9]", value))


def _aadhaar(value: str) -> bool:
    digits = _digits(value)
    check = 0
    for i, digit in enumerate(reversed(digits)):
        check = int(_D[check][int(_P[i % 8][int(digit)])])
    return len(digits) == 12 and digits[0] in "23456789" and check == 0


def _luhn(value: str) -> bool:
    digits = _digits(value)
    if not 13 <= len(digits) <= 19 or len(set(digits)) < 2:
        return False
    checksum = 0
    for i, digit in enumerate(reversed(digits)):
        number = int(digit) * (2 if i % 2 else 1)
        checksum += number - 9 if number > 9 else number
    return checksum % 10 == 0


# A number may end a sentence ("call 9876543210."), but must not continue as a decimal.
_END = r"(?!\w|\.\w)"

_PATTERNS = (
    ("TOKEN", re.compile(r"(?i)\bBearer[ \t]+[A-Za-z0-9_./+~-]{8,}={0,2}"), None, 0),
    ("TOKEN", re.compile(r"(?<![\w-])(?:sk-[\w-]{12,}|gsk_[\w-]{12,}|AIza[\w-]{20,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)"), None, 0),
    ("EMAIL", re.compile(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}\b"), None, 0),
    ("PAN", re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b", re.I | re.ASCII), None, 0),
    ("IFSC", re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b", re.I | re.ASCII), None, 0),
    ("BANK_ACCOUNT", re.compile(r"(?i)\b(?:bank\s+account|account\s*(?:no\.?|number)|a/c)\s*[:#=]?\s*([0-9]{8,18})(?![0-9])"), None, 1),
    ("CARD", re.compile(r"(?<![\w.])(?:[0-9][ -]?){12,18}[0-9]" + _END + r"(?![ -][0-9])"), _luhn, 0),
    ("AADHAAR", re.compile(r"(?<![\w.])[2-9][0-9]{3}[ -]?[0-9]{4}[ -]?[0-9]{4}" + _END), _aadhaar, 0),
    ("PHONE", re.compile(r"(?<![\w.])(?:\+91[ -]?)?[6-9][0-9]{9}" + _END), None, 0),
)


def scan_pii(value: str, *, allowed: frozenset[str] = frozenset()) -> PiiScanResult:
    findings: list[PiiEntity] = []
    for kind, pattern, check, group in _PATTERNS:
        for match in pattern.finditer(value):
            raw = match[group]
            if check is not None and not check(raw):
                continue
            findings.append(PiiEntity(kind, *match.span(group)))
    # Merge collisions before applying the allowlist. A password or card must never
    # be unmasked because a shorter matching substring is authorized.
    findings.sort(key=lambda item: (item.start, -(item.end - item.start), item.kind))
    entities: list[PiiEntity] = []
    for item in findings:
        if entities and item.start < entities[-1].end:
            old = entities[-1]
            entities[-1] = PiiEntity(
                "TOKEN" if "TOKEN" in (old.kind, item.kind) else old.kind,
                old.start, max(old.end, item.end),
            )
        else:
            entities.append(item)
    parts: list[str] = []
    cursor = 0
    for item in entities:
        raw = value[item.start:item.end]
        parts.append(value[cursor:item.start])
        parts.append(raw if item.kind != "TOKEN" and raw in allowed else f"[REDACTED_{item.kind}]")
        cursor = item.end
    parts.append(value[cursor:])
    return PiiScanResult(bool(entities), entities, "".join(parts))

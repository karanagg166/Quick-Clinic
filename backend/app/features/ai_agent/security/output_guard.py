"""Verify user-facing output against current-turn execution evidence."""

import re
from collections.abc import Iterable

from .clinical_policy import enforce_clinical_policy
from .pii import scan_pii

_SUCCESS = re.compile(
    r"\b(?:(?:booked|cancell?ed|refunded|updated|rescheduled|deleted|renamed|sent) successfully|"
    r"successfully (?:booked|cancell?ed|refunded|updated|rescheduled|deleted|renamed|sent)|"
    r"(?:i|we)(?:'ve| have)? (?:booked|cancell?ed|refunded|rescheduled|deleted|renamed)|"
    r"(?:your|the) (?:appointment|booking|refund|schedule|leave|slot|message|document|profile) (?:has been|was) "
    r"(?:booked|confirmed|cancell?ed|refunded|updated|rescheduled|deleted|sent|approved|reserved|renamed))\b",
    re.I,
)
_INTERNAL = re.compile(
    r"Traceback \(most recent call last\):[\s\S]*"
    r"|\b(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\s+\"?[A-Za-z_][^\n]{0,120}\b(?:WHERE|FROM|SET|VALUES)\b[^\n]*"
    r"|(?:/(?:Users|home|app|var|tmp|etc)/[^\s`]+)", re.I,
)
# Database identifiers are "c" + 32 hex characters; UUIDs cover cache rows and external references.
IDENTIFIER = re.compile(
    r"(?<![\w-])(?:c[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![\w-])", re.I,
)
UNVERIFIED = "I could not verify that the action succeeded. Please check the Quick-Clinic dashboard."
UNVERIFIED_ID = "[UNVERIFIED_ID]"
MEDICAL_FRAMING = "Review these findings with your clinician for interpretation."


def evidence_identifiers(values: Iterable[str]) -> frozenset[str]:
    return frozenset(match[0].lower() for value in values for match in IDENTIFIER.finditer(value or ""))


def evidence_pii(values: Iterable[str]) -> frozenset[str]:
    """Raw PII strings that authorized tool results already disclosed to this principal."""
    found: set[str] = set()
    for value in values:
        scan = scan_pii(value or "")
        found.update(value[item.start:item.end] for item in scan.entities if item.kind != "TOKEN")
    return frozenset(found)


def protect_output(
    value: str, *, references: Iterable[str] = (), allowed_pii: frozenset[str] = frozenset(),
    clinical: bool = False, known_ids: frozenset[str] | None = None,
) -> str:
    """Apply output policy in a fixed order.

    1. Action-success claims need a reference produced by a verified execution.
    2. Internal traces, SQL and server paths are removed.
    3. Opaque identifiers must come from the conversation evidence (when supplied).
    4. PII is masked unless an authorized tool result already disclosed it.
    5. Uncited diagnosis or prescription sentences are removed.
    """
    if _SUCCESS.search(value) and not any(
        item and re.search(rf"(?<![\w-]){re.escape(item)}(?![\w-])", value) for item in references
    ):
        return UNVERIFIED
    cleaned = _INTERNAL.sub("[REDACTED_INTERNAL]", value)
    if known_ids is not None:
        cleaned = IDENTIFIER.sub(
            lambda match: match[0] if match[0].lower() in known_ids else UNVERIFIED_ID, cleaned
        )
    cleaned = scan_pii(cleaned, allowed=allowed_pii).redacted_text
    cleaned, _ = enforce_clinical_policy(cleaned)
    if clinical and MEDICAL_FRAMING not in cleaned:
        cleaned = f"{cleaned.rstrip()}\n\n{MEDICAL_FRAMING}"
    return cleaned or "I could not produce a verified response."

"""Verify user-facing output against current-turn execution evidence."""

import re
from collections.abc import Iterable

from .pii import scan_pii

_SUCCESS = re.compile(
    r"\b(?:successfully (?:booked|cancell?ed|refunded|updated|rescheduled)|"
    r"(?:i|we) (?:have )?(?:booked|cancell?ed|refunded|rescheduled)|"
    r"(?:your|the) (?:appointment|booking|refund|schedule) (?:has been|was) "
    r"(?:booked|confirmed|cancell?ed|refunded|updated|rescheduled))\b", re.I,
)
_INTERNAL = re.compile(
    r"Traceback \(most recent call last\):[\s\S]*"
    r"|\b(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\s+\"?[A-Za-z_][^\n]{0,120}\b(?:WHERE|FROM|SET|VALUES)\b[^\n]*"
    r"|(?:/(?:Users|home|app|var|tmp|etc)/[^\s`]+)", re.I,
)
UNVERIFIED = "I could not verify that the action succeeded. Please check the Quick-Clinic dashboard."
MEDICAL_FRAMING = "Review these findings with your clinician for interpretation."


def protect_output(
    value: str, *, references: Iterable[str] = (), allowed_pii: frozenset[str] = frozenset(),
    clinical: bool = False,
) -> str:
    if _SUCCESS.search(value) and not any(
        item and re.search(rf"(?<![\w-]){re.escape(item)}(?![\w-])", value) for item in references
    ):
        return UNVERIFIED
    cleaned = scan_pii(_INTERNAL.sub("[REDACTED_INTERNAL]", value), allowed=allowed_pii).redacted_text
    if clinical and MEDICAL_FRAMING not in cleaned:
        cleaned = f"{cleaned.rstrip()}\n\n{MEDICAL_FRAMING}"
    return cleaned or "I could not produce a verified response."

"""Approved public, nonclinical text that may cross the free-tier boundary."""

import re
from typing import Final

_PUBLIC: Final = {
    "hello": "Hello",
    "hi": "Hello",
    "hey": "Hello",
    "how do i find a doctor": "How do I find a doctor in Quick-Clinic?",
    "how do i find a doctor in quick-clinic": "How do I find a doctor in Quick-Clinic?",
    "how do i browse doctors": "How do I find a doctor in Quick-Clinic?",
    "how do i manage appointments": "How do I manage appointments in Quick-Clinic?",
    "how do i manage appointments in quick-clinic": "How do I manage appointments in Quick-Clinic?",
    "how do i upload a document": "How do I upload a document in Quick-Clinic?",
    "how do i upload a document in quick-clinic": "How do I upload a document in Quick-Clinic?",
    "how do i contact the clinic": "How do I contact the clinic?",
}


def public_query(value: str) -> str | None:
    """Return canonical developer-authored text, independent of session or identity."""
    return _PUBLIC.get(re.sub(r"\s+", " ", value.strip().lower()).rstrip("!?."))


HANDOFF = (
    "Please use the Quick-Clinic dashboard for appointments, account details and medical records. "
    "For questions about your health or report results, contact your clinician."
)

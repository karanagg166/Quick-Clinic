"""Compact user preferences. These values never grant access or approval."""

import json
import re
from datetime import date
from typing import Any

from langchain_core.messages import ToolMessage
from pydantic import BaseModel, Field

from ..security.pii import scan_pii

_DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
_PREFERENCE = re.compile(r"\b(?:prefer|instead|change|switch|rather|use)\b", re.I)
_TIME = re.compile(r"\b(?:morning|afternoon|evening|\d{1,2}:\d{2})\b", re.I)


class AgentSessionFacts(BaseModel):
    selected_doctor_id: str | None = None
    preferred_date: date | None = None
    preferred_time_window: str | None = None
    active_document_ids: list[str] = Field(default_factory=list)
    latest_user_constraints: list[str] = Field(default_factory=list)

    def apply_user_input(self, value: str) -> None:
        if not _PREFERENCE.search(value):
            return
        self.latest_user_constraints = [scan_pii(value).redacted_text[:240]]
        self.selected_doctor_id = None
        dates = _DATE.findall(value)
        if dates:
            try:
                self.preferred_date = date.fromisoformat(dates[-1])
            except ValueError:
                pass
        if match := _TIME.search(value):
            self.preferred_time_window = match[0]

    def apply_tool_result(self, message: ToolMessage) -> None:
        if message.status == "error":
            return
        try:
            value = json.loads(str(message.content))
        except (ValueError, TypeError):
            return
        if not isinstance(value, dict):
            return
        if message.name == "get_doctor_details":
            identifier = value.get("id") or value.get("doctor_id")
            if isinstance(identifier, str):
                self.selected_doctor_id = identifier
        if message.name in {"search_my_medical_documents", "query_patient_medical_documents"}:
            identifiers: dict[str, None] = {}
            for citation in value.get("citations") or []:
                if isinstance(citation, dict) and isinstance(citation.get("documentId"), str):
                    identifiers[citation["documentId"]] = None
            self.active_document_ids = list(identifiers)[:6]


def latest_session_facts(history: list[dict[str, Any]]) -> AgentSessionFacts:
    for message in reversed(history):
        stored = (message.get("metadata") or {}).get("sessionFacts")
        if isinstance(stored, dict):
            return AgentSessionFacts.model_validate(stored)
    return AgentSessionFacts()

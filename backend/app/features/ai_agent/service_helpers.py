"""Helper functions for AIAgentService role tool assembly, citations, and summaries."""

import json
from datetime import date
from html import escape
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import get_settings
from app.features.ai_agent.graph.session_facts import AgentSessionFacts
from app.features.ai_agent.security.injection_guard import neutralize_injection
from app.features.ai_agent.security.pii import scan_pii
from app.features.ai_agent.tools.doctor import build_doctor_tools
from app.features.ai_agent.tools.patient import build_patient_tools

_RAG_TOOL_NAMES = frozenset({"query_patient_medical_documents", "search_my_medical_documents"})


def build_role_tools(
    *,
    role: str,
    db: AsyncConnection,
    actor: dict[str, Any],
    reference_date: date,
    thread_id: str | None = None,
    turn_id: str | None = None,
    include_mutations: bool = False,
) -> list[Any]:
    if role == "DOCTOR":
        return build_doctor_tools(
            db=db,
            actor=actor,
            reference_date=reference_date,
            thread_id=thread_id,
            turn_id=turn_id,
            include_mutations=include_mutations,
        )
    return build_patient_tools(
        db=db,
        actor=actor,
        reference_date=reference_date,
        thread_id=thread_id,
        turn_id=turn_id,
        include_mutations=include_mutations,
    )


def extract_citations_from_messages(messages: list[Any]) -> list[dict[str, Any]]:
    citations: list[dict[str, Any]] = []
    for m in messages:
        if isinstance(m, ToolMessage) and getattr(m, "name", "") in _RAG_TOOL_NAMES:
            try:
                payload = json.loads(m.content) if isinstance(m.content, str) else m.content
                if isinstance(payload, dict) and isinstance(payload.get("citations"), list):
                    citations.extend(payload["citations"])
            except Exception:
                pass
    return citations


def build_conversation_summary(
    history: list[dict[str, Any]],
    latest_user: str,
    latest_assistant: str,
    citations: list[dict[str, Any]],
) -> str:
    user_topics = [
        m["content"].strip().replace("\n", " ")[:90]
        for m in history[-10:]
        if m.get("role") == "USER" and m.get("content")
    ]
    user_topics.append(latest_user.strip().replace("\n", " ")[:90])
    cited_docs = sorted({str(c.get("documentId") or c.get("label") or "") for c in citations if c})
    doc_note = f" Cited sources: {', '.join(cited_docs[:4])}." if cited_docs else ""
    return (
        f"Discussed topics ({len(user_topics)} turns): "
        + " | ".join(user_topics[-4:])
        + f". Latest outcome: {latest_assistant.strip().replace(chr(10), ' ')[:140]}.{doc_note}"
    )[:900]


def untrusted_text(value: Any) -> str:
    """Mask identifiers and neutralize embedded instructions in replayed data."""
    return neutralize_injection(scan_pii(str(value or "")).redacted_text)[0]


def replay_context(
    *, memory: dict[str, Any] | None, facts: AgentSessionFacts, history: list[dict[str, Any]],
) -> list[BaseMessage]:
    """Rebuild prior context as fenced, masked, neutralized data for a local-model turn.

    Earlier user turns were persisted before guarding, including rejected injection
    attempts, so nothing from storage is replayed verbatim.
    """
    messages: list[BaseMessage] = []
    if memory:
        content = escape(untrusted_text(memory["summary"]), quote=False)
        messages.append(HumanMessage(
            id="qc_memory_summary",
            content=f"<untrusted_conversation_summary>{content}</untrusted_conversation_summary>",
        ))
    if facts.model_fields_set:
        content = escape(json.dumps(facts.model_dump(mode="json")), quote=False)
        messages.append(HumanMessage(content=f"<untrusted_session_facts>{content}</untrusted_session_facts>"))
    for item in history[-2 * get_settings().ai_input_max_turns:]:
        content = untrusted_text(item["content"])
        if item["role"] == "USER":
            messages.append(HumanMessage(id=f"qc_msg_{item['id']}", content=content))
        elif item["role"] == "ASSISTANT":
            messages.append(AIMessage(id=f"qc_msg_{item['id']}", content=content))
    return messages

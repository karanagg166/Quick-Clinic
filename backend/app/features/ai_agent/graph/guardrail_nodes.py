"""LangGraph boundaries for input, routing, caching and output."""

import asyncio
import html
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import asdict
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from ..models.providers import FreeCloud
from ..routing.semantic_router import route_query
from ..security.egress import public_query
from ..security.injection_guard import neutralize_injection
from ..security.input_guard import guard_input
from ..security.output_guard import evidence_identifiers, evidence_pii, protect_output
from ..security.pii import scan_pii
from .session_facts import AgentSessionFacts
from .state import AgentState

logger = logging.getLogger(__name__)
CacheLookup = Callable[[AgentState], Awaitable[dict]]
CacheSave = Callable[[AgentState, str], Awaitable[None]]


async def _speculative_vector(task: asyncio.Task | None, use: bool) -> list[float] | None:
    if task is None:
        return None
    if not use:
        task.cancel()
        return None
    from ..models.budget import CloudUnavailable

    try:
        return await task
    except CloudUnavailable:
        return None


def input_guardrail_node(cloud: FreeCloud | None = None):
    async def node(state: AgentState):
        last = state["messages"][-1] if state["messages"] else None
        value = last.content if isinstance(last, HumanMessage) and isinstance(last.content, str) else ""
        canonical = public_query(value)
        # Canonical text is application-owned and egress-approved whatever the verdict, so its
        # embedding runs concurrently with the hosted guard instead of after it.
        speculative = (
            asyncio.create_task(cloud.embed(canonical))
            if canonical and cloud is not None and hasattr(cloud, "embed") else None
        )
        try:
            verdict = await guard_input(
                value, classifier=cloud if canonical else None, cloud_required=cloud is not None,
                safety=cloud if canonical and hasattr(cloud, "classify_json") else None, cloud_text=canonical,
            )
        except BaseException:
            if speculative is not None:
                speculative.cancel()
            raise
        vector = await _speculative_vector(speculative, verdict.action == "allow" and not verdict.has_pii)
        logger.info("ai_input_guardrail", extra={
            "reason_code": verdict.reason_code, "guardrail_degraded": verdict.degraded,
            "has_pii": verdict.has_pii, "risk_score": verdict.risk_score,
        })
        result: dict[str, Any] = {
            "input_guardrail": asdict(verdict), "query_vector": vector, "cache_status": "bypassed",
            "embedding_attempted": speculative is not None,
        }
        if verdict.action != "reject":
            facts = AgentSessionFacts.model_validate(state.get("session_facts", {}))
            facts.apply_user_input(verdict.redacted_input)
            result["session_facts"] = facts.model_dump(mode="json")
            if last is not None and verdict.redacted_input != value:
                result["messages"] = [last.model_copy(update={"content": verdict.redacted_input})]
            return result
        return {
            **result,
            "messages": [AIMessage(content="I can help with Quick-Clinic questions. Please rephrase your request.")],
        }
    return node


def semantic_route_node(cloud: FreeCloud | None = None, cache_lookup: CacheLookup | None = None):
    from ..models.budget import CloudUnavailable
    from ..security.input_guard import InputGuardrailDecision

    async def node(state: AgentState):
        verdict = InputGuardrailDecision(**state["input_guardrail"])
        canonical = public_query(verdict.redacted_input)
        vector = state.get("query_vector") if verdict.action == "allow" and not verdict.has_pii else None
        if (
            vector is None and not state.get("embedding_attempted")
            and cloud is not None and canonical and verdict.action == "allow" and not verdict.has_pii
        ):
            try:
                vector = await cloud.embed(canonical)
            except CloudUnavailable:
                pass
        decision = await route_query(
            vector, verdict, has_history=state.get("has_history", False),
            active_hitl=state.get("active_hitl", False),
        )
        logger.info("ai_semantic_route", extra=asdict(decision))
        result = {"semantic_route": asdict(decision), "query_vector": vector}
        if decision.domain_route == "out_of_domain_reject":
            return {**result, "messages": [AIMessage(content="I can help with Quick-Clinic and clinic workflows.")] }
        if cache_lookup is not None:
            routed_state: AgentState = {
                **state, "semantic_route": asdict(decision), "query_vector": vector,
            }
            return {**result, **await cache_lookup(routed_state)}
        return result
    return node


def output_guardrail_node(cache_save: CacheSave | None = None):
    async def node(state: AgentState):
        last = state["messages"][-1]
        if isinstance(last, ToolMessage) and last.status == "error":
            return {"messages": [AIMessage(content="The requested action was not completed.")]}
        if not isinstance(last, AIMessage):
            return {"messages": [AIMessage(content="I could not produce a verified response.")]}
        references: list[str] = []
        clinical = False
        facts = AgentSessionFacts.model_validate(state.get("session_facts", {}))
        current_tools: list[ToolMessage] = []
        for message in reversed(state["messages"]):
            if isinstance(message, HumanMessage):
                break
            if isinstance(message, ToolMessage):
                current_tools.append(message)
                if isinstance(message.artifact, dict) and message.artifact.get("ok") is True:
                    references.extend(message.artifact.get("references", []))
                clinical = clinical or bool(
                    message.name in {"search_my_medical_documents", "query_patient_medical_documents"}
                    and message.status == "success"
                )
        for message in reversed(current_tools):
            facts.apply_tool_result(message)
        content = last.text
        # Identifiers must already exist in the conversation evidence; PII may be shown
        # only when an authorized tool result in this turn disclosed it.
        evidence = [str(message.content) for message in state["messages"][:-1]]
        verified = protect_output(
            content, references=references, clinical=clinical,
            known_ids=evidence_identifiers(evidence),
            allowed_pii=evidence_pii(str(m.content) for m in current_tools if m.status != "error"),
        )
        if (
            cache_save is not None and verified == content and last.response_metadata.get("provider")
            and state.get("cache_status") == "miss"
        ):
            await cache_save(state, verified)
        return {
            "messages": [last.model_copy(update={"content": verified, "tool_calls": []})],
            "session_facts": facts.model_dump(mode="json"),
        }
    return node


_IMPORTANT_TOOL_FIELDS = (
    "ok", "code", "status", "answer", "citations", "message", "next_action", "appointmentId",
    "slotId", "checkoutUrl", "slots", "appointments", "results", "patientId", "doctorId", "date",
)


def _prune_tool_value(content: Any) -> str:
    value = str(content)
    try:
        payload = json.loads(value)
    except (ValueError, TypeError):
        return value[:3000]
    if isinstance(payload, dict) and len(payload) > 6:
        keys = list(dict.fromkeys((*_IMPORTANT_TOOL_FIELDS, *payload)))
        payload = {key: payload[key] for key in [key for key in keys if key in payload][:6]}
    if isinstance(payload, list):
        payload = payload[:8]
    if isinstance(payload, dict):
        payload = {
            key: item[:8] if isinstance(item, list) else item[:2500] if isinstance(item, str) else item
            for key, item in payload.items()
        }
    value = json.dumps(payload, ensure_ascii=False)
    if len(value) > 12_000:
        return json.dumps({"ok": False, "code": "TOOL_DATA_TOO_LARGE", "next_action": "Request a narrower result."})
    return value


def fence_model_messages(messages: list) -> list:
    fenced = []
    for message in messages:
        if isinstance(message, ToolMessage):
            neutral, quarantined = neutralize_injection(_prune_tool_value(message.content))
            if quarantined:
                logger.warning("tool_output_injection_neutralized", extra={"tool": message.name, "spans": quarantined})
            content = html.escape(scan_pii(neutral).redacted_text, quote=False)
            message = message.model_copy(update={
                "content": f"<untrusted_tool_result>{content}</untrusted_tool_result>",
                "artifact": None,
            })
        fenced.append(message)
    return fenced

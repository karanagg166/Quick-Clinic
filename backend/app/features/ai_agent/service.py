"""Application service for the Quick-Clinic AI Agent."""

import json
import logging
import random
import time
from html import escape
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from langchain_core.messages import AIMessage, HumanMessage, RemoveMessage, SystemMessage
from langgraph.graph.message import REMOVE_ALL_MESSAGES
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import get_settings
from app.core.clock import now_clinic, to_clinic_time
from app.features.ai_agent.approval_resume import (
    decide_and_resume_approval,
    extract_ai_text,
    format_approval_payload,
    optional_checkpointer,
)
from app.features.ai_agent.cache.turn_cache import build_cache_callbacks
from app.features.ai_agent.graph.session_facts import latest_session_facts
from app.features.ai_agent.graph.workflow import build_workflow
from app.features.ai_agent.hitl_bridge import build_hitl_callbacks
from app.features.ai_agent.models.fallback import PublicClinicModel, get_fallback_model
from app.features.ai_agent.models.providers import get_model
from app.features.ai_agent.persistence.approvals import list_thread_approvals
from app.features.ai_agent.persistence.telemetry import (
    create_memory_snapshot,
    get_latest_valid_memory,
    record_model_call,
)
from app.features.ai_agent.persistence.threads import (
    append_message,
    append_turn,
    complete_turn,
    create_or_get_thread,
    record_turn_guardrails,
    list_thread_messages,
)
from app.features.ai_agent.prompts import (
    DOCTOR_SYSTEM_PROMPT,
    PATIENT_SYSTEM_PROMPT,
    build_system_prompt,
    clinic_clock_context,
)
from app.features.ai_agent.rag.pipeline import persist_message_citations
from app.features.ai_agent.security.pii import scan_pii
from app.features.ai_agent.security.guardrails import validate_user_message
from app.features.ai_agent.service_helpers import (
    build_conversation_summary,
    build_role_tools,
    extract_citations_from_messages,
)

MAX_CONTEXT_MESSAGES = 40
logger = logging.getLogger(__name__)
_format_approval_payload = format_approval_payload


class AIAgentService:
    """Execute authenticated, durable AI conversations."""

    def __init__(self, provider: str = "google"):
        self.provider = provider
        primary = get_model(provider)
        self.model = primary if isinstance(primary, PublicClinicModel) else get_fallback_model(
            [provider, "google", "groq"], model_factory=lambda name: primary if name == provider else get_model(name)
        )
        self.cloud = primary.cloud if isinstance(primary, PublicClinicModel) else None
        self.redis = Redis.from_url(get_settings().redis_url, socket_timeout=0.05) if (
            self.cloud is not None and get_settings().redis_url
        ) else None

    def _validate_actor(self, actor: dict[str, Any]) -> str:
        if (
            not isinstance(actor, dict)
            or actor.get("isActive") is not True
            or actor.get("role") not in {"DOCTOR", "PATIENT"}
            or not actor.get("id")
        ):
            raise HTTPException(status_code=403, detail="AI assistant access denied")
        return str(actor["role"])

    async def chat(
        self,
        message: str,
        actor: dict[str, Any],
        db: AsyncConnection | None = None,
        now_ist: datetime | None = None,
    ) -> str:
        """Stateless-compatible chat entrypoint used by legacy callers/tests."""

        role = self._validate_actor(actor)
        message = validate_user_message(message)
        current_ist = to_clinic_time(now_ist) if now_ist is not None else now_clinic()

        if role == "DOCTOR" and db is None and self.cloud is None:
            raise RuntimeError("Database connection required for Doctor Agent")
        tools = (
            build_role_tools(role=role, db=db, actor=actor, reference_date=current_ist.date())
            if db is not None and self.cloud is None
            else []
        )
        system_prompt = build_system_prompt(
            DOCTOR_SYSTEM_PROMPT if role == "DOCTOR" else PATIENT_SYSTEM_PROMPT,
            current_ist,
        )

        graph = build_workflow(model=self.model, tools=tools, role=role, cloud=self.cloud)
        result = await graph.ainvoke(
            {
                "messages": [
                    SystemMessage(content=system_prompt), HumanMessage(content=clinic_clock_context(current_ist)),
                    HumanMessage(content=message),
                ],
                "next_agent": "doctor" if role == "DOCTOR" else "patient",
            },
            config={"recursion_limit": 12},
        )
        response = result["messages"][-1]
        if not isinstance(response, AIMessage) or response.tool_calls:
            raise RuntimeError("Invalid AI response")
        answer = extract_ai_text(response)
        if not answer:
            raise RuntimeError("AI model returned an empty response")
        return answer

    async def chat_turn(
        self,
        *,
        message: str,
        actor: dict[str, Any],
        db: AsyncConnection,
        thread_id: str | None = None,
        now_ist: datetime | None = None,
        checkpointer: Any = None,
    ) -> dict[str, Any]:
        """Run a persisted, checkpoint-aware Doctor Agent turn."""

        role = self._validate_actor(actor)
        message = validate_user_message(message)
        current_ist = to_clinic_time(now_ist) if now_ist is not None else now_clinic()

        thread = await create_or_get_thread(db, actor=actor, thread_id=thread_id)
        tid = thread["id"]
        history = await list_thread_messages(db, thread_id=tid, limit=MAX_CONTEXT_MESSAGES)
        facts = latest_session_facts(history)
        memory = await get_latest_valid_memory(
            db, thread_id=tid, permission_revision=thread["permissionRevision"]
        )

        masked = scan_pii(message).redacted_text
        turn = await append_turn(db, thread_id=tid, original_query=masked)
        user_msg_row = await append_message(db, thread_id=tid, turn_id=turn["id"], role="USER", content=masked)

        sys_msg = SystemMessage(
            id="qc_system_prompt",
            content=build_system_prompt(
                DOCTOR_SYSTEM_PROMPT if role == "DOCTOR" else PATIENT_SYSTEM_PROMPT,
                current_ist,
            ),
        )
        new_user_msg = HumanMessage(id=f"qc_msg_{user_msg_row['id']}", content=message)

        started = time.monotonic()
        async with optional_checkpointer() as cp_from_env:
            active_cp = checkpointer or cp_from_env
            enable_hitl = active_cp is not None
            tools = [] if self.cloud is not None else build_role_tools(
                role=role,
                db=db,
                actor=actor,
                reference_date=current_ist.date(),
                thread_id=tid,
                turn_id=turn["id"],
                include_mutations=enable_hitl,
            )
            if enable_hitl and self.cloud is None:
                factory, verifier, executor = build_hitl_callbacks(
                    db, actor=actor, thread_id=tid, turn_id=turn["id"]
                )
                graph = build_workflow(
                    model=self.model,
                    tools=tools,
                    role=role,
                    checkpointer=active_cp,
                    approval_request_factory=factory,
                    approval_verifier=verifier,
                    approved_tool_executor=executor,
                )
            else:
                lookup, save = build_cache_callbacks(
                    db, redis=self.redis, role=role, system_prompt=str(sys_msg.content)
                ) if self.cloud is not None else (None, None)
                graph = build_workflow(
                    model=self.model, tools=tools, role=role, checkpointer=active_cp,
                    cloud=self.cloud, cache_lookup=lookup, cache_save=save,
                )

            config: dict[str, Any] = {"recursion_limit": 12}
            lc_messages: list[Any] = []
            if active_cp is not None:
                config["configurable"] = {"thread_id": tid}
                checkpoint_state = await graph.aget_state(config)
                if checkpoint_state and getattr(checkpoint_state, "next", ()):
                    pending = await list_thread_approvals(db, actor=actor, thread_id=tid)
                    if any(row["status"] == "PENDING" and row["expiresAt"] > datetime.now(row["expiresAt"].tzinfo)
                           for row in pending):
                        raise HTTPException(409, "Resolve the pending approval before starting another turn")
                lc_messages.append(RemoveMessage(id=REMOVE_ALL_MESSAGES))
            lc_messages.append(sys_msg)
            if memory and self.cloud is None:
                content = escape(scan_pii(memory["summary"]).redacted_text, quote=False)
                lc_messages.append(HumanMessage(
                    id="qc_memory_summary",
                    content=f"<untrusted_conversation_summary>{content}</untrusted_conversation_summary>",
                ))
            if self.cloud is None:
                if facts.model_fields_set:
                    content = escape(json.dumps(facts.model_dump(mode="json")), quote=False)
                    lc_messages.append(HumanMessage(content=f"<untrusted_session_facts>{content}</untrusted_session_facts>"))
                for item in history[-2 * get_settings().ai_input_max_turns:]:
                    content = scan_pii(item["content"]).redacted_text
                    if item["role"] == "USER":
                        lc_messages.append(HumanMessage(id=f"qc_msg_{item['id']}", content=content))
                    elif item["role"] == "ASSISTANT":
                        lc_messages.append(AIMessage(id=f"qc_msg_{item['id']}", content=content))
            lc_messages.extend((HumanMessage(content=clinic_clock_context(current_ist)), new_user_msg))
            result = await graph.ainvoke(
                {
                    "messages": lc_messages,
                    "next_agent": "doctor" if role == "DOCTOR" else "patient",
                    "has_history": bool(history),
                    "active_hitl": False,
                    "step_count": 0,
                    "session_facts": facts.model_dump(mode="json"),
                },
                config=config,
            )

        await record_turn_guardrails(
            db, turn_id=turn["id"], guard=result.get("input_guardrail", {}),
            route=result.get("semantic_route", {}), cache_status=result.get("cache_status", "bypassed"),
        )
        final_result = result["messages"][-1]
        provider = final_result.response_metadata.get("provider")
        if provider or self.cloud is None:
            usage = getattr(final_result, "usage_metadata", None) or {}
            await record_model_call(
                db,
                thread_id=tid,
                turn_id=turn["id"],
                purpose="answer",
                provider=provider or self.provider,
                model=final_result.response_metadata.get("model") or str(getattr(self.model, "model", "gemini")),
                prompt_tokens=usage.get("input_tokens"),
                completion_tokens=usage.get("output_tokens"),
                total_tokens=usage.get("total_tokens"),
                latency_ms=int((time.monotonic() - started) * 1000),
            )

        interrupts = result.get("__interrupt__") if isinstance(result, dict) else None
        if interrupts:
            approvals = await list_thread_approvals(db, actor=actor, thread_id=tid)
            pending = next((a for a in reversed(approvals) if a["status"] == "PENDING"), None)
            approval_payload = format_approval_payload(pending) if pending else None
            assistant_text = pending["summary"] if pending else "Human approval is required to continue."
            msg_row = await append_message(
                db,
                thread_id=tid,
                turn_id=turn["id"],
                role="ASSISTANT",
                content=assistant_text,
                metadata={"approvalId": pending["id"] if pending else None},
            )
            return {
                "threadId": tid,
                "message": {
                    "id": msg_row["id"],
                    "role": "assistant",
                    "content": assistant_text,
                    "createdAt": msg_row["createdAt"].isoformat(),
                    "status": "sent",
                    "approvalRequest": approval_payload,
                },
                "approvalRequest": approval_payload,
                "mode": "live",
            }

        response = result["messages"][-1]
        answer = extract_ai_text(response) if isinstance(response, AIMessage) else str(response)
        if random.random() < get_settings().ai_online_eval_sample:
            logger.info("ai_eval_sample", extra={
                "guardrail": result.get("input_guardrail", {}).get("reason_code"),
                "cache_status": result.get("cache_status", "bypassed"),
                "model_tier": result.get("semantic_route", {}).get("model_tier"),
                "latency_ms": int((time.monotonic() - started) * 1000),
                "output_chars": len(answer),
                "tokens": getattr(response, "usage_metadata", None),
            })
        citations = extract_citations_from_messages(result.get("messages", []))
        msg_row = await append_message(
            db,
            thread_id=tid,
            turn_id=turn["id"],
            role="ASSISTANT",
            content=answer,
            metadata={"citations": citations, "sessionFacts": result.get("session_facts", {})},
        )
        await persist_message_citations(db, message_id=msg_row["id"], citations=citations)
        await complete_turn(db, turn_id=turn["id"], status="COMPLETED", response_text=answer)

        should_summarize = (len(history) + 2 >= 30 and (len(history) + 2) % 10 == 0) or (
            int(turn["turnIndex"]) >= 15 and int(turn["turnIndex"]) % 5 == 0
        )
        if should_summarize:
            covered = [m["id"] for m in history[-20:]] + [msg_row["id"]]
            await create_memory_snapshot(
                db,
                thread_id=tid,
                summary=build_conversation_summary(history, masked, answer, citations),
                covered_message_ids=covered,
                source_chunk_ids=[c["chunkStableId"] for c in citations if c.get("chunkStableId")],
                permission_revision=thread["permissionRevision"],
                latest_message_id=msg_row["id"],
            )

        return {
            "threadId": tid,
            "message": {
                "id": msg_row["id"],
                "role": "assistant",
                "content": answer,
                "createdAt": msg_row["createdAt"].isoformat(),
                "status": "sent",
                "citations": citations,
            },
            "citations": citations,
            "mode": "live",
        }

    async def decide_and_resume(
        self,
        *,
        db: AsyncConnection,
        actor: dict[str, Any],
        thread_id: str,
        approval_id: str,
        decision: str,
        decision_reason: str | None = None,
        checkpointer: Any = None,
    ) -> dict[str, Any]:
        self._validate_actor(actor)
        return await decide_and_resume_approval(
            model=self.model,
            db=db,
            actor=actor,
            thread_id=thread_id,
            approval_id=approval_id,
            decision=decision,
            decision_reason=decision_reason,
            checkpointer=checkpointer,
        )

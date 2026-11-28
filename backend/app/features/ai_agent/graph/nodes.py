"""LangGraph nodes for AI reasoning and sequential, error-safe tool execution."""

from collections.abc import Sequence
import asyncio
import json
from typing import Any

import httpx
from fastapi import HTTPException
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.tools import BaseTool

from app.features.ai_agent.tools.doctor_mutations import MUTATING_TOOL_ACTION_MAP as DOCTOR_MUTATIONS
from app.features.ai_agent.tools.patient_mutations import PATIENT_MUTATING_TOOL_ACTION_MAP as PATIENT_MUTATIONS

from ..models.fallback import PublicClinicModel
from .guardrail_nodes import fence_model_messages
from .routing import MAX_TOOL_CALLS_PER_TURN, tool_calls_used
from .state import AgentState

MAX_CONSECUTIVE_FAILURES = 2
_TOOL_STOP = "I reached the tool execution limit. Please make a more specific request."
_ALL_MUTATIONS = frozenset(DOCTOR_MUTATIONS.keys()) | frozenset(PATIENT_MUTATIONS.keys())


def create_agent_node(
    model: BaseChatModel | Any,
    tools: Sequence[BaseTool] = (),
):
    """Create an LLM node with optional tool calling."""

    registered_tools = list(tools)
    model_with_tools = model.bind_tools(registered_tools) if registered_tools else model

    async def agent_node(state: AgentState):
        messages = fence_model_messages(state["messages"])
        if isinstance(model_with_tools, PublicClinicModel):
            response = await model_with_tools.ainvoke(
                messages, tier=state.get("semantic_route", {}).get("model_tier", "easy")
            )
        else:
            response = await model_with_tools.ainvoke(messages)

        if isinstance(response, AIMessage) and getattr(response, "tool_calls", None):
            if state.get("step_count", 0) >= 3:
                return {"messages": [AIMessage(content=_TOOL_STOP)]}
            remaining = MAX_TOOL_CALLS_PER_TURN - tool_calls_used(state)
            calls = list(response.tool_calls)[:max(1, remaining)]
            if len(calls) > 1:
                # Our tools share a request-scoped DB connection; never run concurrent mutations
                # or exceed the per-turn tool cap. If any call is mutating, keep only the first
                # so LangGraph pauses cleanly on one approval with matching tool_call_id.
                if any(c.get("name") in _ALL_MUTATIONS for c in calls):
                    response = response.model_copy(update={"tool_calls": [calls[0]]})
                else:
                    response = response.model_copy(update={"tool_calls": calls})
            elif len(calls) != len(response.tool_calls):
                response = response.model_copy(update={"tool_calls": calls})

        return {"messages": [response], "step_count": state.get("step_count", 0) + 1}

    return agent_node


def create_tool_node(tools: Sequence[BaseTool]):
    """Create a sequential tool executor safe for a single shared AsyncConnection."""

    registered_tools = list(tools)
    if not registered_tools:
        raise ValueError("At least one tool must be registered")
    tools_by_name = {t.name: t for t in registered_tools}

    async def invoke_read_tool(tool: BaseTool, args: dict[str, Any]):
        for attempt in range(MAX_CONSECUTIVE_FAILURES):
            try:
                return await tool.ainvoke(args)
            except httpx.TransportError:
                if attempt + 1 == MAX_CONSECUTIVE_FAILURES:
                    raise
                await asyncio.sleep(0.05 * 2 ** attempt)

    async def sequential_tool_node(state: AgentState) -> dict[str, Any]:
        last = state["messages"][-1]
        tool_calls = getattr(last, "tool_calls", None) or []
        results: list[ToolMessage] = []
        failures: dict[str, int] = {}
        seen: set[tuple[str, str]] = set()
        previous_turn_messages = []
        for message in reversed(state["messages"][:-1]):
            if isinstance(message, HumanMessage):
                break
            previous_turn_messages.append(message)
        for message in reversed(previous_turn_messages):
            if isinstance(message, ToolMessage) and message.name:
                failures[message.name] = failures.get(message.name, 0) + 1 if message.status == "error" else 0
            elif isinstance(message, AIMessage):
                seen.update((item["name"], json.dumps(item["args"], sort_keys=True)) for item in message.tool_calls)
        for call in tool_calls:
            name = str(call.get("name") or "")
            call_id = str(call.get("id") or "")
            args = dict(call.get("args") or {})
            target = tools_by_name.get(name)
            fingerprint = (name, json.dumps(args, sort_keys=True))
            if target is None or fingerprint in seen or failures.get(name, 0) >= MAX_CONSECUTIVE_FAILURES:
                results.append(
                    ToolMessage(
                        content=json.dumps({
                            "ok": False, "code": "TOOL_UNAVAILABLE_OR_REPEATED",
                            "message": "This tool call cannot be executed again.",
                            "next_action": "Ask for missing details or use the dashboard.",
                        }),
                        tool_call_id=call_id,
                        name=name,
                        status="error",
                    )
                )
                continue
            seen.add(fingerprint)
            try:
                schema = target.get_input_schema()
                if set(args) - schema.model_fields.keys():
                    raise HTTPException(422, "Unexpected tool arguments")
                schema.model_validate(args, strict=True)
                output = await invoke_read_tool(target, args) if name not in _ALL_MUTATIONS else await target.ainvoke(args)
                if isinstance(output, str):
                    content = output
                else:
                    try:
                        content = json.dumps(output, default=str)
                    except (TypeError, ValueError):
                        content = str(output)
                results.append(
                    ToolMessage(
                        content=content,
                        tool_call_id=call_id,
                        name=name,
                    )
                )
            except HTTPException as exc:
                results.append(
                    ToolMessage(
                        content=json.dumps({
                            "ok": False, "code": f"HTTP_{exc.status_code}",
                            "message": "The requested clinic data or action is unavailable.",
                            "next_action": "Check the target or select another date or record.",
                        }),
                        tool_call_id=call_id,
                        name=name,
                        status="error",
                    )
                )
            except Exception:
                results.append(
                    ToolMessage(
                        content=json.dumps({
                            "ok": False, "code": "TOOL_ERROR",
                            "message": "The clinic tool could not complete the request.",
                            "next_action": "Ask the user to retry or use the dashboard.",
                        }),
                        tool_call_id=call_id,
                        name=name,
                        status="error",
                    )
                )
        return {"messages": results}

    return sequential_tool_node

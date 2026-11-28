"""Checkpoint-aware LangGraph workflow for Quick-Clinic."""

from collections.abc import Awaitable, Callable, Sequence
import json
from typing import Any, Literal

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.tools import BaseTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph

from app.features.ai_agent.security.approvals import (
    ApprovalManager,
    ApprovalRejected,
    ApprovalRequest,
    ApprovalVerifier,
)

from ..models.providers import FreeCloud
from .guardrail_nodes import CacheLookup, CacheSave, input_guardrail_node, output_guardrail_node, semantic_route_node
from .nodes import create_agent_node, create_tool_node
from .routing import (
    MAX_TOOL_CALLS_PER_TURN,
    blocked_tool_node,
    get_role_tool_policy,
    tool_calls_used,
    tool_limit_node,
)
from .state import AgentState

ApprovalRequestFactory = Callable[[dict[str, Any]], Awaitable[ApprovalRequest]]
ApprovedToolExecutor = Callable[[dict[str, Any]], Awaitable[Any]]


def build_workflow(
    model: BaseChatModel | Any,
    tools: Sequence[BaseTool] | None = None,
    *,
    role: str = "DOCTOR",
    checkpointer: BaseCheckpointSaver | None = None,
    approval_request_factory: ApprovalRequestFactory | None = None,
    approval_verifier: ApprovalVerifier | None = None,
    approved_tool_executor: ApprovedToolExecutor | None = None,
    cloud: FreeCloud | None = None,
    cache_lookup: CacheLookup | None = None,
    cache_save: CacheSave | None = None,
):
    """Build an authenticated, role-scoped agent graph."""

    registered_tools = list(tools or [])
    names = [item.name for item in registered_tools]
    if len(names) != len(set(names)):
        raise ValueError("Duplicate agent tool names")

    read_only_tools, policy_approval_tools = get_role_tool_policy(role)
    registered_names = set(names)
    unknown_tools = registered_names - read_only_tools - policy_approval_tools
    if unknown_tools:
        raise PermissionError(f"Unclassified tools cannot be registered for {role}: {sorted(unknown_tools)}")

    approval_required = registered_names & policy_approval_tools

    if approval_required:
        if checkpointer is None or approval_request_factory is None or approval_verifier is None:
            raise RuntimeError(
                "Approval-required tools need persistent checkpoints and "
                "database-backed approval verification before registration."
            )

    workflow = StateGraph(AgentState)
    workflow.add_node("input_guardrail", input_guardrail_node(cloud))
    workflow.add_node("semantic_route", semantic_route_node(cloud, cache_lookup))
    workflow.add_node("agent", create_agent_node(model, registered_tools))
    workflow.add_node("output_guardrail", output_guardrail_node(cache_save))
    workflow.add_edge(START, "input_guardrail")
    workflow.add_conditional_edges(
        "input_guardrail",
        lambda state: state["input_guardrail"]["action"] == "reject",
        {True: "output_guardrail", False: "semantic_route"},
    )
    workflow.add_conditional_edges(
        "semantic_route",
        lambda state: (state["semantic_route"]["domain_route"] == "out_of_domain_reject"
                       or state.get("cache_status") in {"exact_hit", "semantic_hit"}),
        {True: "output_guardrail", False: "agent"},
    )
    workflow.add_edge("output_guardrail", END)

    if not registered_tools:
        workflow.add_edge("agent", "output_guardrail")
        return workflow.compile(checkpointer=checkpointer)

    workflow.add_node("tools", create_tool_node(registered_tools))
    workflow.add_node("tool_limit", tool_limit_node)
    workflow.add_node("blocked_tool", blocked_tool_node)

    def route_after_agent(
        state: AgentState,
    ) -> Literal["tools", "approval", "limit", "blocked", "end"]:
        last = state["messages"][-1]
        if not isinstance(last, AIMessage) or not last.tool_calls:
            return "end"
        if tool_calls_used(state) >= MAX_TOOL_CALLS_PER_TURN or state.get("step_count", 0) >= 4:
            return "limit"
        for call in last.tool_calls:
            if call.get("name") not in registered_names:
                return "blocked"
        if any(call.get("name") in approval_required for call in last.tool_calls):
            if (
                len(last.tool_calls) != 1 or state.get("input_guardrail", {}).get("degraded")
                or not str(last.tool_calls[0].get("id") or "").strip()
            ):
                return "blocked"
            return "approval"
        return "tools"

    routes = {
        "tools": "tools",
        "limit": "tool_limit",
        "blocked": "blocked_tool",
        "end": "output_guardrail",
    }

    if approval_required:

        async def approval_node(state: AgentState) -> dict:
            last = state["messages"][-1]
            if not isinstance(last, AIMessage) or len(last.tool_calls) != 1:
                raise RuntimeError("Invalid approval tool call")
            call = last.tool_calls[0]
            if call["name"] not in approval_required:
                raise PermissionError("Tool is not approval-gated")
            if not str(call.get("id") or "").strip():
                # Approvals, idempotency keys and execution claims are bound to the call id.
                raise PermissionError("Approval-gated tool calls require a tool call id")
            request = await approval_request_factory(call)
            if request.action != call["name"]:
                raise PermissionError("Approval action mismatch")
            try:
                await ApprovalManager.require_approval(request=request, verify=approval_verifier)
            except ApprovalRejected:
                # Close the tool_call_id cleanly in checkpoint state without executing the tool.
                return {
                    "messages": [
                        ToolMessage(
                            content="Action was rejected by the user and was not executed.",
                            tool_call_id=str(call.get("id") or ""),
                            name=str(call.get("name") or ""),
                            status="error",
                        )
                    ]
                }
            return {}

        def route_after_approval(state: AgentState) -> Literal["execute", "rejected"]:
            last = state["messages"][-1]
            if isinstance(last, ToolMessage) and getattr(last, "status", None) == "error":
                return "rejected"
            return "execute"

        workflow.add_node("approval", approval_node)
        if approved_tool_executor is not None:

            async def approved_tool_node(state: AgentState) -> dict:
                call = state["messages"][-1].tool_calls[0]
                result = await approved_tool_executor(call)
                content = result if isinstance(result, str) else json.dumps(result, default=str)
                succeeded = isinstance(result, dict) and result.get("ok") is True
                references = [
                    str(value) for key, value in result.items()
                    if key.lower().endswith(("id", "reference")) and isinstance(value, str)
                ] if succeeded else []
                return {
                    "messages": [
                        ToolMessage(
                            content=content,
                            status="success" if succeeded else "error",
                            artifact={"ok": succeeded, "references": references},
                            tool_call_id=str(call.get("id") or ""),
                            name=str(call.get("name") or ""),
                        )
                    ]
                }

            workflow.add_node("approved_tool", approved_tool_node)
            workflow.add_conditional_edges(
                "approval",
                route_after_approval,
                {"execute": "approved_tool", "rejected": "output_guardrail"},
            )
            workflow.add_edge("approved_tool", "agent")
        else:
            workflow.add_conditional_edges(
                "approval",
                route_after_approval,
                {"execute": "tools", "rejected": "output_guardrail"},
            )
        routes["approval"] = "approval"

    workflow.add_conditional_edges("agent", route_after_agent, routes)
    workflow.add_edge("tools", "agent")
    workflow.add_edge("tool_limit", "output_guardrail")
    workflow.add_edge("blocked_tool", "output_guardrail")
    return workflow.compile(checkpointer=checkpointer)

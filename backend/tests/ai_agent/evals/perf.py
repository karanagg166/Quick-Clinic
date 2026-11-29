"""Per-stage latency, token estimates and cost for offline eval runs.

Stages map graph nodes onto the pipeline the brief cares about: guards (input/output
guardrails and blocked-tool handling), routing (semantic route + cache lookup), model
(agent node), retrieval (document search tools) and tools (every other tool/approval node).
"""

from __future__ import annotations

import json
import time
from collections import defaultdict
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage

from app.core.config import get_settings
from app.features.ai_agent.models.pricing import CallRecord, estimate_tokens, percentiles

STAGES = ("guards", "routing", "retrieval", "model", "tools")
_NODE_STAGE = {
    "input_guardrail": "guards", "output_guardrail": "guards", "blocked_tool": "guards",
    "semantic_route": "routing", "agent": "model", "tools": "tools", "approval": "tools",
    "approved_tool": "tools", "tool_limit": "tools",
}
RETRIEVAL_TOOLS = frozenset({"search_my_medical_documents", "query_patient_medical_documents"})


async def run_graph_timed(graph: Any, inputs: dict, config: dict) -> tuple[dict, dict[str, float]]:
    """Stream node updates, attributing the wall time between updates to each node's stage.

    Returns the final checkpoint values (plus ``__interrupt__`` when the run paused) and
    the per-stage milliseconds for this run.
    """
    stage_ms: dict[str, float] = defaultdict(float)
    interrupt: Any = None
    last = time.perf_counter()
    async for chunk in graph.astream(inputs, config=config, stream_mode="updates"):
        now = time.perf_counter()
        for node, update in chunk.items():
            if node == "__interrupt__":
                interrupt = update
                continue
            stage = _NODE_STAGE.get(node, "tools")
            if stage == "tools" and isinstance(update, dict) and any(
                getattr(m, "name", None) in RETRIEVAL_TOOLS for m in update.get("messages", [])
            ):
                stage = "retrieval"
            stage_ms[stage] += (now - last) * 1000
        last = now
    values = dict((await graph.aget_state(config)).values)
    if interrupt:
        values["__interrupt__"] = interrupt
    return values, dict(stage_ms)


class CountingModel:
    """Wrap a chat model and record the tokens a hosted model would see for each call.

    Input is the serialized messages plus the bound tool schemas (sent on every call);
    output is the reply text plus tool-call JSON. Estimates use ``estimate_tokens``.
    """

    def __init__(self, inner: Any, model: str | None = None):
        self.inner = inner
        self.model = model or get_settings().ai_medium_model
        self.calls: list[CallRecord] = []
        self._tool_tokens = 0

    def bind_tools(self, tools: list[Any], **kwargs: Any) -> CountingModel:
        schemas = [
            {"name": t.name, "description": t.description, "args": getattr(t, "args", {})} for t in tools
        ]
        self._tool_tokens = estimate_tokens(json.dumps(schemas, default=str))
        self.inner = self.inner.bind_tools(tools, **kwargs)
        return self

    async def ainvoke(self, messages: list[BaseMessage], **kwargs: Any) -> Any:
        started = time.perf_counter()
        reply = await self.inner.ainvoke(messages, **kwargs)
        prompt = sum(estimate_tokens(str(m.content)) for m in messages) + self._tool_tokens
        output = estimate_tokens(reply.text if isinstance(reply, AIMessage) else str(reply))
        if isinstance(reply, AIMessage) and reply.tool_calls:
            output += estimate_tokens(json.dumps(reply.tool_calls, default=str))
        self.calls.append(CallRecord("gemini", self.model, "agent", prompt, output,
                                     (time.perf_counter() - started) * 1000))
        return reply


def stage_report(per_case: list[dict[str, float]]) -> dict[str, dict[str, float]]:
    """p50/p95/p99 per stage over the cases that ran the stage, plus end-to-end totals."""
    report = {stage: percentiles(row[stage] for row in per_case if stage in row) for stage in STAGES}
    report["total"] = percentiles(sum(row.values()) for row in per_case)
    return report

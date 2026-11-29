
from typing import Annotated, Any, Literal, NotRequired

from typing_extensions import TypedDict
from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]
    next_agent: Literal["doctor", "patient", "finish"] | None
    input_guardrail: NotRequired[dict[str, Any]]
    semantic_route: NotRequired[dict[str, Any]]
    query_vector: NotRequired[list[float] | None]
    embedding_attempted: NotRequired[bool]
    cache_status: NotRequired[str]
    has_history: NotRequired[bool]
    active_hitl: NotRequired[bool]
    step_count: NotRequired[int]
    session_facts: NotRequired[dict[str, Any]]

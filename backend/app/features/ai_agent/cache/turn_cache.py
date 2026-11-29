"""Wire the public semantic cache into the hosted turn before generation."""

import hashlib

from langchain_core.messages import AIMessage
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import get_settings

from ..graph.state import AgentState
from ..models.fallback import PUBLIC_POLICY
from ..models.providers import tier_models
from ..security.egress import public_query
from .semantic_cache import SemanticCache


def build_cache_callbacks(db: AsyncConnection, *, redis: Redis | None, role: str, system_prompt: str):
    cache = SemanticCache(db, redis)

    def key(state: AgentState) -> dict | None:
        route = state["semantic_route"]
        guard = state["input_guardrail"]
        query = public_query(guard["redacted_input"])
        if (
            route["cache_scope"] != "global" or guard["has_pii"] or not query
            or state.get("has_history") or state.get("active_hitl")
        ):
            return None
        s = get_settings()
        models = tier_models(s, route["model_tier"])
        # The generation policy and output cap are part of the key, so editing either retires old answers.
        version = hashlib.sha256(
            f"{system_prompt}:{PUBLIC_POLICY}:{s.ai_generation_max_tokens}:{models}:{s.ai_embedding_model}:public-v2".encode()
        ).hexdigest()
        return {
            "scope": "global", "role": role.lower(), "user_id": None,
            "prompt": version, "corpus": "public-navigation-v1", "query": query,
        }

    async def lookup(state: AgentState) -> dict:
        partition = key(state)
        if partition is None:
            return {"cache_status": "bypassed"}
        status, payload = await cache.get(**partition, vector=state.get("query_vector"))
        if payload is not None and isinstance(payload.get("answer"), str):
            return {"cache_status": status, "messages": [AIMessage(content=payload["answer"])]}
        return {"cache_status": status}

    async def save(state: AgentState, answer: str) -> None:
        partition = key(state)
        vector = state.get("query_vector")
        if partition is not None and vector is not None:
            await cache.put(**partition, vector=vector, payload={"answer": answer, "citations": []})

    return lookup, save

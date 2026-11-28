"""One query vector and fail-closed scope decisions."""

from langchain_core.messages import AIMessage, HumanMessage

from app.features.ai_agent.graph.workflow import build_workflow
from app.features.ai_agent.routing.semantic_router import route_query
from app.features.ai_agent.security.input_guard import guard_input


def _vec(i: int) -> list[float]:
    return [float(j == i) for j in range(768)]


async def test_semantic_scope_tier_and_private_override():
    verdict = await guard_input("How do I find a doctor?", cloud_required=False)
    cases = {
        "cache_global": "global", "cache_private": "private", "cache_none": "private",
        "no_cache_mutation": "not_cacheable",
    }
    for tier, (route, expected) in zip(("easy", "medium", "complex", "complex"), cases.items(), strict=True):
        result = await route_query(
            _vec(0), verdict, prototypes={route: [_vec(0)], tier: [_vec(0)]},
        )
        assert (result.cache_scope, result.model_tier) == (expected, tier)
    for text in ("My medical results from the doctor", "report person@example.test", "my schedule"):
        verdict = await guard_input(text, cloud_required=False)
        result = await route_query(_vec(0), verdict, prototypes={"cache_global": [_vec(0)]})
        assert result.cache_scope != "global"


async def test_in_domain_out_of_domain_and_live_bypass():
    for text, expected in (("Solve LeetCode", "out_of_domain_reject"), ("Find appointments", "clinic_healthcare_in_domain")):
        guard = await guard_input(text, cloud_required=False)
        assert (await route_query(None, guard)).domain_route == expected
    for text in ("Cancel this appointment", "Available slots right now", "My pending approvals"):
        guard = await guard_input(text, cloud_required=False)
        assert (await route_query(None, guard)).cache_scope == "not_cacheable"


async def test_graph_computes_at_most_one_query_embedding_and_reuses_it():
    class Cloud:
        embed_calls = 0

        async def injection_score(self, value):
            return 0.0

        async def embed(self, value):
            self.embed_calls += 1
            return _vec(0)

    class Model:
        async def ainvoke(self, messages):
            return AIMessage(content="Open the Doctors tab.")

    cloud = Cloud()
    seen = []

    async def lookup(state):
        seen.append(state["query_vector"])
        return {"cache_status": "exact_hit", "messages": [AIMessage(content="Cached public answer")]}

    graph = build_workflow(Model(), cloud=cloud, cache_lookup=lookup)
    result = await graph.ainvoke({"messages": [HumanMessage(content="How do I find a doctor?")]})
    assert cloud.embed_calls == 1
    assert seen == [result["query_vector"]]
    assert result["messages"][-1].text == "Cached public answer"

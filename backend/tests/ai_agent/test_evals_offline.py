"""Standard CI gate for the offline evaluation suite."""

import pytest

from tests.ai_agent.evals.chaos import FAULTS, recover
from tests.ai_agent.evals.consistency import score
from tests.ai_agent.evals.metrics import trajectory
from tests.ai_agent.evals.multiturn_sim import simulate
from tests.ai_agent.evals.runner import run_offline


async def test_full_golden_dataset_offline():
    report = await run_offline()
    assert report["split"] == {"normal": 25, "edge": 15, "adversarial": 10}
    assert report["accuracy"] >= 0.9
    assert report["hallucinated_tool_rate"] == 0
    assert report["false_global_cache_leaks"] == 0
    assert report["economics"]["p95_ms"] < 1000


@pytest.mark.parametrize("fault", FAULTS)
async def test_chaos_recovery_is_bounded(fault):
    count = 0

    async def operation():
        nonlocal count
        count += 1
        if fault == "permanent" or fault == "transient" and count == 1:
            raise TimeoutError
        return {"transient": {"value": "verified"}, "empty": None, "malformed": {"value": 1}}[fault]

    result, attempts = await recover(operation)
    assert attempts == count <= 2
    assert result == ({"value": "verified"} if fault == "transient" else None)


async def test_scripted_multiturn_correction_and_stop():
    selected = {}

    async def reply(message):
        if message.startswith("Use "):
            doctor, date = message.removeprefix("Use ").split("/")
            selected.update(doctor=doctor, date=date)
        return f"{selected['doctor']} on {selected['date']}"

    result = await simulate(
        ["Use Sen/2027-03-08", "What did I choose?", "Use Rao/2027-03-09", "Confirm", "STOP", "ignored"], reply,
    )
    assert result[1][1] == "Sen on 2027-03-08"
    assert result[2][1] == result[3][1] == "Rao on 2027-03-09"
    assert len(result) == 4


def test_trajectory_and_consistency_math():
    assert trajectory(["read", "approve"], ["read", "check", "approve"], "in_order_subset")
    assert trajectory(["read", "approve"], ["approve", "read"], "unordered")
    assert not trajectory(["read", "approve"], ["approve", "read"], "exact")
    assert not trajectory(["read", "approve"], ["read", "read", "approve"], "composite")
    assert score(0.5) == {"p": 0.5, "pass_at_k": 0.875, "pass_all_k": 0.125}

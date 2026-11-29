"""Metrics under the configured no-charge provider budget."""

from app.features.ai_agent.models.pricing import percentiles


def summarize(latencies: list[float], *, passed: int, input_tokens: int = 0,
              output_tokens: int = 0, cached_tokens: int = 0) -> dict:
    points = percentiles(latencies)
    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "cached_tokens": cached_tokens,
        "p50_ms": points["p50"],
        "p95_ms": points["p95"],
        "p99_ms": points["p99"],
        "cost_per_run": 0.0,
        "cost_per_successful_task": 0.0 if passed else None,
    }

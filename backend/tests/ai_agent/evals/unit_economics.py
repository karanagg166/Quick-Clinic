"""Metrics under the configured no-charge provider budget."""

import math


def summarize(latencies: list[float], *, passed: int, input_tokens: int = 0,
              output_tokens: int = 0, cached_tokens: int = 0) -> dict:
    ordered = sorted(latencies)
    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "cached_tokens": cached_tokens,
        "p50_ms": ordered[max(0, math.ceil(len(ordered) * .50) - 1)] if ordered else 0,
        "p95_ms": ordered[max(0, math.ceil(len(ordered) * .95) - 1)] if ordered else 0,
        "cost_per_run": 0.0,
        "cost_per_successful_task": 0.0 if passed else None,
    }

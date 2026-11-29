"""Token, cost and free-tier quota accounting for the hosted model calls.

Quick-Clinic runs on free-tier projects, so the real bill is $0 and the binding limit is
quota (requests/minute, requests/day, tokens/day). ``PRICING`` holds approximate paid-tier
list prices (USD per 1M tokens) so a run can still report what the same traffic would cost
on a paid plan, and so a prompt-size regression shows up as a cost regression in CI.
Verify prices against the provider pages before using them for real budgeting.
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from app.core.config import Settings

# model -> (input USD / 1M tokens, output USD / 1M tokens). Paid-tier equivalents only.
PRICING: dict[str, tuple[float, float]] = {
    "meta-llama/llama-prompt-guard-2-86m": (0.04, 0.04),
    "meta-llama/llama-prompt-guard-2-22m": (0.03, 0.03),
    "openai/gpt-oss-safeguard-20b": (0.075, 0.30),
    "openai/gpt-oss-20b": (0.075, 0.30),
    "openai/gpt-oss-120b": (0.15, 0.60),
    "gemini-embedding-001": (0.15, 0.0),
    "gemini-3.5-flash-lite": (0.10, 0.40),
    "gemini-3.1-flash-lite": (0.10, 0.40),
    "gemini-3.8-flash": (0.30, 2.50),
    "gemini-3.6-flash": (0.30, 2.50),
}
DEFAULT_PRICE = (0.30, 2.50)  # unknown models are priced pessimistically


def estimate_tokens(text: str) -> int:
    """Conservative offline token estimate (~4 UTF-8 bytes per token, at least 1)."""
    return max(1, math.ceil(len(text.encode("utf-8")) / 4)) if text else 0


def cost_usd(model: str, input_tokens: int, output_tokens: int) -> float:
    price_in, price_out = PRICING.get(model, DEFAULT_PRICE)
    return (input_tokens * price_in + output_tokens * price_out) / 1_000_000


@dataclass(frozen=True, slots=True)
class CallRecord:
    """One hosted call: who served it, how many tokens and how long it took."""

    provider: str
    model: str
    purpose: str
    input_tokens: int
    output_tokens: int
    latency_ms: float = 0.0
    ok: bool = True


def quota_limits(settings: Settings, provider: str, model: str) -> tuple[int, int, int, int]:
    """(requests/min, requests/day, tokens/min, tokens/day) the local budget enforces for a model."""
    if model in {settings.ai_prompt_guard_model, settings.ai_prompt_guard_fallback}:
        return settings.ai_prompt_guard_limits
    if model == settings.ai_safeguard_model:
        return settings.ai_safeguard_limits
    return settings.ai_groq_chat_limits if provider == "groq" else settings.ai_gemini_limits


def summarize_calls(calls: Iterable[CallRecord], *, requests: int, settings: Settings) -> dict:
    """Per-request tokens, paid-equivalent cost and free-tier headroom for a batch of calls.

    ``requests`` is the number of user requests that produced ``calls``. Headroom is the
    number of such requests per minute/day each model's free quota admits; the smallest
    value is the binding constraint for the whole feature.
    """
    rows = list(calls)
    requests = max(1, requests)
    per_model: dict[tuple[str, str], list[CallRecord]] = defaultdict(list)
    for row in rows:
        per_model[(row.provider, row.model)].append(row)
    tokens_in = sum(r.input_tokens for r in rows)
    tokens_out = sum(r.output_tokens for r in rows)
    cost = sum(cost_usd(r.model, r.input_tokens, r.output_tokens) for r in rows)
    headroom: dict[str, dict[str, float]] = {}
    for (provider, model), items in sorted(per_model.items()):
        rpm, rpd, tpm, tpd = quota_limits(settings, provider, model)
        calls_per_request = len(items) / requests
        tokens_per_request = sum(r.input_tokens + r.output_tokens for r in items) / requests
        per_minute = min(rpm / calls_per_request, tpm / tokens_per_request if tokens_per_request else math.inf)
        per_day = min(rpd / calls_per_request, tpd / tokens_per_request if tokens_per_request else math.inf)
        headroom[f"{provider}:{model}"] = {
            "calls_per_request": round(calls_per_request, 3),
            "tokens_per_request": round(tokens_per_request, 1),
            "requests_per_minute": round(per_minute, 1),
            "requests_per_day": round(per_day, 1),
            "daily_requests_quota_used_pct": round(100 * len(items) / rpd, 2),
            "daily_tokens_quota_used_pct": round(100 * sum(r.input_tokens + r.output_tokens for r in items) / tpd, 3),
        }
    binding = min(headroom.items(), key=lambda kv: kv[1]["requests_per_day"]) if headroom else None
    return {
        "calls": len(rows),
        "failed_calls": sum(not r.ok for r in rows),
        "calls_per_request": round(len(rows) / requests, 3),
        "input_tokens_per_request": round(tokens_in / requests, 1),
        "output_tokens_per_request": round(tokens_out / requests, 1),
        "paid_equivalent_cost_per_request_usd": round(cost / requests, 8),
        "paid_equivalent_cost_per_1k_requests_usd": round(1000 * cost / requests, 5),
        "actual_cost_usd": 0.0,  # free-tier projects only
        "quota": headroom,
        "binding_quota": {"model": binding[0], **binding[1]} if binding else None,
    }


def percentiles(values: Iterable[float], points: Mapping[str, float] | None = None) -> dict[str, float]:
    """Nearest-rank percentiles (p50/p95/p99 by default) in the input unit."""
    ordered = sorted(values)
    points = points or {"p50": 0.50, "p95": 0.95, "p99": 0.99}
    if not ordered:
        return {name: 0.0 for name in points} | {"n": 0}
    result: dict[str, float] = {
        name: round(ordered[max(0, math.ceil(len(ordered) * q) - 1)], 2) for name, q in points.items()
    }
    return result | {"n": len(ordered)}

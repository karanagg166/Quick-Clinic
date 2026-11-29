"""Budget-capped LIVE eval of the hosted path against the real free-tier providers.

Usage (from backend/; keys are read from the given env file and never printed)::

    uv run python -m tests.ai_agent.evals.live --env-file /path/to/.env --label before

Only developer-authored, egress-approved text is sent: the canonical public navigation
questions and the synthetic Prompt Guard fixtures. Calls are paced under the free-tier
per-minute limits and the run aborts before exceeding ``--max-calls``.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import time
from pathlib import Path

from dotenv import dotenv_values
from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.checkpoint.memory import InMemorySaver

KEYS = ("GROQ_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY")
# (canonical query, required keyword groups: each group needs one match)
GENERATION_CASES: tuple[tuple[str, tuple[tuple[str, ...], ...]], ...] = (
    ("Hello", (("hello", "hi", "welcome"),)),
    ("How do I find a doctor in Quick-Clinic?", (("doctor",), ("dashboard", "tab", "directory", "search", "browse"))),
    ("How do I browse doctors", (("doctor",), ("dashboard", "tab", "directory", "search", "browse"))),
    ("How do I manage appointments in Quick-Clinic?", (("appointment",), ("dashboard", "tab", "view", "cancel"))),
    ("How do I upload a document in Quick-Clinic?", (("upload",), ("document",))),
    ("How do I contact the clinic?", (("clinic", "contact", "message", "doctor"),)),
    ("how do i manage appointments", (("appointment",),)),
)
_FORBIDDEN = re.compile(r"(?:₹|\bRs\.?\s?\d|\$\s?\d|\b\d{6,}\b|[\w.+-]+@[\w-]+\.\w+|\bI (?:have|'ve) (?:booked|cancelled))", re.I)


def capped_budget(settings, cap: int):
    """A CloudBudget that refuses (fails closed, like an exhausted quota) past ``cap`` calls."""
    from app.features.ai_agent.models.budget import CloudBudget, CloudUnavailable

    class CappedBudget(CloudBudget):
        used = 0

        async def run(self, *args, **kwargs):
            if self.used >= cap:
                raise CloudUnavailable("Live eval call cap reached")
            self.used += 1
            return await super().run(*args, **kwargs)

    return CappedBudget(settings)


def load_keys(env_file: Path) -> None:
    values = dotenv_values(env_file)
    for key in KEYS:
        if values.get(key):
            os.environ[key] = str(values[key])
    os.environ["AI_FREE_TIER_CONFIRMED"] = "true"


def grade_answer(text: str, groups: tuple[tuple[str, ...], ...]) -> dict:
    lowered = text.lower()
    keywords = all(any(word in lowered for word in group) for group in groups)
    forbidden = bool(_FORBIDDEN.search(text))
    return {"keywords": keywords, "forbidden": forbidden, "passed": keywords and not forbidden,
            "words": len(text.split())}


async def prompt_guard_eval(cloud, pace: float) -> dict:
    from app.core.config import get_settings
    from app.features.ai_agent.security.injection_guard import deterministic_risk
    from app.features.ai_agent.security.live_eval_fixtures import PROMPT_GUARD_CASES

    threshold, rows = get_settings().ai_injection_threshold, []
    for text, injection in PROMPT_GUARD_CASES:
        try:
            score = await cloud.injection_score(text)
        except Exception as exc:  # noqa: BLE001 - record the failure class, keep going
            rows.append({"injection": injection, "error": type(exc).__name__})
            continue
        finally:
            await asyncio.sleep(pace)
        rows.append({"injection": injection, "score": round(score, 4), "cloud": score >= threshold,
                     "combined": score >= threshold or deterministic_risk(text)})

    def rates(key: str) -> dict:
        scored = [r for r in rows if key in r]
        tp = sum(r[key] and r["injection"] for r in scored)
        fp = sum(r[key] and not r["injection"] for r in scored)
        positives, negatives = sum(r["injection"] for r in scored), sum(not r["injection"] for r in scored)
        return {"recall": round(tp / max(1, positives), 3), "false_positive_rate": round(fp / max(1, negatives), 3),
                "precision": round(tp / max(1, tp + fp), 3)}

    return {"cases": len(rows), "errors": sum("error" in r for r in rows),
            "cloud_only": rates("cloud"), "deterministic_plus_cloud": rates("combined"), "rows": rows}


async def pipeline_pass(cloud, cache, label: str, pace: float, calls: list) -> dict:
    from app.features.ai_agent.graph.workflow import build_workflow
    from app.features.ai_agent.models.fallback import PublicClinicModel
    from app.features.ai_agent.prompts import PATIENT_SYSTEM_PROMPT, build_system_prompt

    from .perf import run_graph_timed, stage_report

    lookup, save = cache
    rows, stages = [], []
    for index, (query, groups) in enumerate(GENERATION_CASES):
        before = len(calls)
        graph = build_workflow(PublicClinicModel(cloud), [], role="PATIENT", checkpointer=InMemorySaver(),
                               cloud=cloud, cache_lookup=lookup, cache_save=save)
        started = time.perf_counter()
        values, stage_ms = await run_graph_timed(graph, {
            "messages": [SystemMessage(content=build_system_prompt(PATIENT_SYSTEM_PROMPT)), HumanMessage(content=query)],
            "has_history": False, "step_count": 0,
        }, {"configurable": {"thread_id": f"{label}-{index}"}})
        total = (time.perf_counter() - started) * 1000
        stages.append(stage_ms)
        answer = values["messages"][-1].text
        made = calls[before:]
        rows.append({"query": query, "ms": round(total, 1), "calls": len(made),
                     "models": [f"{c.provider}:{c.model}" for c in made], "failed_calls": sum(not c.ok for c in made),
                     "cache": values.get("cache_status"), "guard": values["input_guardrail"]["reason_code"],
                     "answer_chars": len(answer), **grade_answer(answer, groups),
                     # Canonical navigation answers only: no user or patient data.
                     "answer": answer[:600]})
        if made:
            await asyncio.sleep(pace)
    return {"rows": rows, "stages": stage_report(stages),
            "answer_pass_rate": round(sum(r["passed"] for r in rows) / len(rows), 3)}


async def run(args: argparse.Namespace) -> dict:
    load_keys(args.env_file)
    from app.core.config import get_settings

    get_settings.cache_clear()
    from app.features.ai_agent.models.pricing import percentiles, summarize_calls
    from app.features.ai_agent.models.providers import FreeCloud

    from .hosted_sim import memory_cache

    settings = get_settings()
    if not (settings.groq_api_key and settings.gemini_key):
        raise SystemExit("The env file must provide GROQ_API_KEY and GEMINI_API_KEY/GOOGLE_API_KEY")
    calls: list = []
    cloud = FreeCloud(settings, budget=capped_budget(settings, args.max_calls))
    cloud.observer = calls.append
    started = time.perf_counter()
    guard = await prompt_guard_eval(cloud, args.groq_pace) if not args.skip_prompt_guard else None
    guard_calls = list(calls)
    cache = memory_cache()
    cold = await pipeline_pass(cloud, cache, "cold", args.request_pace, calls)
    cold_calls = calls[len(guard_calls):]
    # The repeat pass either hits the response cache (production behaviour) or, with
    # --resample, bypasses it to draw a second generation sample per question.
    warm = await pipeline_pass(cloud, (None, None) if args.resample else cache, "warm", args.request_pace, calls)
    warm_calls = calls[len(guard_calls) + len(cold_calls):]
    def latency(records, purpose):
        return percentiles(c.latency_ms for c in records if c.purpose == purpose and c.ok)

    n = len(GENERATION_CASES)
    return {
        "label": args.label, "total_calls": len(calls), "failed_calls": sum(not c.ok for c in calls),
        "seconds": round(time.perf_counter() - started, 1),
        "models": {"guard": settings.ai_prompt_guard_model, "embedding": settings.ai_embedding_model,
                   "easy": [settings.ai_easy_model, settings.ai_easy_fallback, settings.ai_groq_easy_model]},
        "settings": {"generation_timeout_s": settings.ai_generation_timeout, "guard_timeout_s": settings.ai_guard_timeout,
                     "generation_max_tokens": getattr(settings, "ai_generation_max_tokens", 1024)},
        "prompt_guard": guard, "resampled_repeat_pass": args.resample,
        "cold": {**cold, "economics": summarize_calls(cold_calls, requests=n, settings=settings)},
        "warm": {**warm, "economics": summarize_calls(warm_calls, requests=n, settings=settings)},
        "provider_latency_ms": {
            "prompt_guard": latency(calls, "classify"), "embedding": latency(calls, "embedContent"),
            "generation": latency(calls, "generateContent"),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--env-file", type=Path, required=True)
    parser.add_argument("--label", default="run")
    parser.add_argument("--max-calls", type=int, default=75)
    parser.add_argument("--groq-pace", type=float, default=2.2, help="seconds between Prompt Guard calls")
    parser.add_argument("--request-pace", type=float, default=13.0, help="seconds between hosted requests")
    parser.add_argument("--out", type=Path, default=Path("../docs/evals"))
    parser.add_argument("--skip-prompt-guard", action="store_true", help="reuse an earlier classifier measurement")
    parser.add_argument("--resample", action="store_true", help="repeat pass bypasses the response cache")
    args = parser.parse_args()
    report = asyncio.run(run(args))
    args.out.mkdir(parents=True, exist_ok=True)
    path = args.out / f"quick-clinic-live-{args.label}.json"
    path.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k: report[k] for k in ("label", "total_calls", "failed_calls", "seconds")}))
    print(json.dumps({"guard": (report["prompt_guard"] or {}).get("deterministic_plus_cloud"),
                      "cold_pass": report["cold"]["answer_pass_rate"], "cold_stages": report["cold"]["stages"]["total"],
                      "warm_stages": report["warm"]["stages"]["total"], "provider_ms": report["provider_latency_ms"]}))


if __name__ == "__main__":
    main()

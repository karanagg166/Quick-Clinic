"""Local regression budgets, never production benchmarks or load tests."""

import asyncio
import time
import tracemalloc

from app.core.serialization import encode_utc
from app.infrastructure.database import utcnow


async def test_liveness_handles_bounded_parallel_requests_without_state_growth(client):
    from app.core.middleware import _rate_windows

    started = time.perf_counter()
    responses = await asyncio.gather(*(client.get("/api/health") for _ in range(100)))
    elapsed = time.perf_counter() - started
    assert all(response.status_code == 200 for response in responses)
    assert len({response.headers["x-request-id"] for response in responses}) == 100
    assert len(_rate_windows) == 0
    assert elapsed < 10, f"100 local health requests exceeded the 10s regression budget: {elapsed:.2f}s"


def test_utc_serialization_has_bounded_time_and_memory():
    values = [{"timestamp": utcnow(), "id": n} for n in range(10000)]
    tracemalloc.start()
    try:
        started = time.perf_counter()
        result = encode_utc(values)
        _, peak = tracemalloc.get_traced_memory()
        assert len(result) == 10000
        assert all(row["timestamp"].endswith("Z") for row in result)
        assert time.perf_counter() - started < 5
        assert peak < 20 * 1024 * 1024
    finally:
        tracemalloc.stop()


def test_zero_local_ml_and_guardrail_memory_increment():
    import json
    import subprocess
    import sys
    from pathlib import Path

    result = subprocess.run(
        [sys.executable, "-c", """
import importlib
import json
import pkgutil
import resource
import sys
import tracemalloc

import sqlalchemy
import langchain_core.messages
import langgraph.graph
import pikepdf

start = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
tracemalloc.start()
for name in (
    'app.features.ai_agent.security.input_guard',
    'app.features.ai_agent.security.retrieval_guard',
    'app.features.ai_agent.security.output_guard',
    'app.features.ai_agent.routing.semantic_router',
    'app.features.ai_agent.cache.semantic_cache',
):
    importlib.import_module(name)
_, peak = tracemalloc.get_traced_memory()
tracemalloc.stop()
rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss - start
if sys.platform != 'darwin':
    rss *= 1024
for root in ('app.features.ai_agent', 'app.features.documents'):
    pkg = importlib.import_module(root)
    for info in pkgutil.walk_packages(pkg.__path__, pkg.__name__ + '.'):
        importlib.import_module(info.name)
forbidden = {'torch', 'transformers', 'sentence_transformers', 'onnxruntime', 'spacy',
             'presidio_analyzer', 'docling', 'paddleocr'}
print(json.dumps(dict(traced=peak, rss=rss, forbidden=sorted(forbidden & sys.modules.keys()))))
"""],
        cwd=Path(__file__).resolve().parents[2], capture_output=True, text=True, timeout=30, check=True,
    )
    stats = json.loads(result.stdout.splitlines()[-1])
    assert stats["forbidden"] == []
    assert stats["traced"] < 50 * 1024 * 1024
    assert stats["rss"] < 50 * 1024 * 1024

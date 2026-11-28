"""Pass-at-k and all-runs consistency grading."""

from difflib import unified_diff
from json import dumps


def score(p: float, k: int = 3) -> dict[str, float]:
    if not 0 <= p <= 1 or k < 1:
        raise ValueError("Pass rate must be in [0, 1] and k must be positive")
    return {"p": p, "pass_at_k": 1 - (1 - p) ** k, "pass_all_k": p ** k}


def trace_diff(runs: list[dict]) -> str:
    if len(runs) < 2:
        return ""
    baseline = dumps(runs[0], sort_keys=True, indent=2).splitlines()
    return "\n".join(line for i, run in enumerate(runs[1:], 2) for line in unified_diff(
        baseline, dumps(run, sort_keys=True, indent=2).splitlines(), fromfile="run-1", tofile=f"run-{i}",
    ))

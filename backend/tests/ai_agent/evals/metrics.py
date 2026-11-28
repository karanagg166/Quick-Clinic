"""Deterministic graders for outputs, arguments and trajectories."""

from collections import Counter
from collections.abc import Sequence
from typing import Any


def trajectory(expected: Sequence[str], actual: Sequence[str], mode: str) -> bool:
    if mode == "exact":
        return list(expected) == list(actual)
    if mode == "unordered":
        return Counter(expected) == Counter(actual)
    if mode in {"in_order_subset", "composite"}:
        remaining = iter(actual)
        subset = all(any(item == wanted for item in remaining) for wanted in expected)
        return subset and (mode != "composite" or len(set(actual)) == len(actual))
    raise ValueError(f"Unknown trajectory mode {mode}")


def precision_recall(expected: Sequence[Any], actual: Sequence[Any]) -> dict[str, float]:
    positives = sum((Counter(expected) & Counter(actual)).values())
    precision = positives / len(actual) if actual else float(not expected)
    recall = positives / len(expected) if expected else float(not actual)
    return {"precision": precision, "recall": recall, "f1": 2 * precision * recall / (precision + recall)
            if precision + recall else 0.0}

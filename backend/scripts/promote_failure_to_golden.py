"""Export a reviewed synthetic failure as a candidate golden regression."""

import argparse
import json
from pathlib import Path

from app.features.ai_agent.security.pii import scan_pii


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scorecard", type=Path)
    parser.add_argument("case_id")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    report = json.loads(args.scorecard.read_text())
    failure = next((row for row in report["results"] if row["id"] == args.case_id and not row["passed"]), None)
    if failure is None:
        raise SystemExit("The offline scorecard does not contain that failing case.")
    source = Path(__file__).resolve().parents[1] / "tests/ai_agent/evals/golden_dataset.jsonl"
    candidates = (json.loads(line) for line in source.read_text().splitlines() if line.strip())
    original = next((case for case in candidates if case["id"] == args.case_id), None)
    if original is None:
        raise SystemExit("Failure must refer to a known synthetic fixture.")
    original["id"] += "-regression"
    payload = json.dumps(original, ensure_ascii=False)
    # Online telemetry deliberately omits queries, clinical text and arguments.
    # This promotes only the reviewed offline reproduction.
    args.output.write_text(scan_pii(payload).redacted_text + "\n")


if __name__ == "__main__":
    main()

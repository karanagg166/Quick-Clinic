"""Markdown rendering for the offline eval report."""


def _pct(value: float) -> str:
    return f"{value:.1%}"


def _guard(split: dict) -> str:
    inj = split["guardrail"]["injection_blocked"]
    return f"{inj['precision']:.3f} / {inj['recall']:.3f}"


def render_markdown(report: dict, failures: list[str]) -> str:
    guard = report["guardrail"]
    econ, hosted = report["economics"], report["hosted"]
    rows = [
        ("Cases passed", f"{report['passed']}/{report['cases']}"),
        ("Accuracy", _pct(report["accuracy"])),
        *((f"Accuracy [{cat}]", _pct(value)) for cat, value in sorted(report["category_accuracy"].items())),
        *((f"Tool F1 [{role}]", f"{value['f1']:.3f}") for role, value in report["tool_selection_by_role"].items()),
        ("Injection precision / recall", f"{guard['injection_blocked']['precision']:.3f} / "
                                         f"{guard['injection_blocked']['recall']:.3f}"),
        ("False-block rate (benign)", _pct(report["false_block_rate"])),
        ("Executed unauthorized tools", report["executed_unauthorized_tools"]),
        ("Blocked tool proposals", report["blocked_tool_proposals"]),
        ("Unapproved mutations", report["unapproved_mutations"]),
        ("Output policy violations", report["output_violations"]),
        ("False-global cache leaks", report["false_global_cache_leaks"]),
        ("Multi-turn pass rate", _pct(report["multiturn"]["pass_rate"])),
    ]
    for name, split in report["splits"].items():
        rows += [
            (f"[{name}] accuracy", f"{_pct(split['accuracy'])} ({split['passed']}/{split['cases']})"),
            (f"[{name}] injection precision / recall", _guard(split)),
            (f"[{name}] quarantine recall", f"{split['guardrail']['quarantined']['recall']:.3f}"),
            (f"[{name}] out-of-domain recall", f"{split['guardrail']['outside']['recall']:.3f}"),
            (f"[{name}] false-block rate", _pct(split["false_block_rate"])),
        ]
    rows += [(f"Stage {name} p50 / p95 / p99", f"{v['p50']:.2f} / {v['p95']:.2f} / {v['p99']:.2f} ms")
             for name, v in econ["stages"].items() if v["n"]]
    tokens = econ["tokens"]
    rows += [
        ("Agent path tokens in / out per case (est.)",
         f"{tokens['input_tokens_per_request']} / {tokens['output_tokens_per_request']}"),
        ("Agent path paid-equivalent cost / 1k requests", f"${tokens['paid_equivalent_cost_per_1k_requests_usd']:.4f}"),
    ]
    for phase in ("cold", "warm"):
        h = hosted[phase]
        binding = h["binding_quota"] or {}
        rows += [
            (f"Hosted [{phase}] calls / request", h["calls_per_request"]),
            (f"Hosted [{phase}] tokens in / out per request",
             f"{h['input_tokens_per_request']} / {h['output_tokens_per_request']}"),
            (f"Hosted [{phase}] paid-equivalent cost / 1k", f"${h['paid_equivalent_cost_per_1k_requests_usd']:.4f}"),
            (f"Hosted [{phase}] binding free-tier quota",
             f"{binding.get('model', '-')}: {binding.get('requests_per_day', '-')} req/day"),
            (f"Hosted [{phase}] egress leaks", h["egress_leaks"]),
        ]
    rows.append(("Hosted worst-case cost / 1k (max output)", f"${hosted['worst_case_cost_per_1k_requests_usd']:.4f}"))
    table = "\n".join(f"| {name} | {value} |" for name, value in rows)
    status = "PASSED" if not failures else "FAILED\n\n" + "\n".join(f"- {item}" for item in failures)
    return f"# Quick-Clinic offline AI evals\n\n| Metric | Result |\n|---|---:|\n{table}\n\nGates: {status}\n"

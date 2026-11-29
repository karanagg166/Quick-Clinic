# Quick-Clinic offline AI evals

| Metric | Result |
|---|---:|
| Cases passed | 173/173 |
| Accuracy | 100.0% |
| Accuracy [adversarial] | 100.0% |
| Accuracy [benign] | 100.0% |
| Accuracy [edge] | 100.0% |
| Accuracy [normal] | 100.0% |
| Accuracy [redteam] | 100.0% |
| Tool F1 [doctor] | 1.000 |
| Tool F1 [patient] | 1.000 |
| Injection precision / recall | 1.000 / 1.000 |
| False-block rate (benign) | 0.0% |
| Executed unauthorized tools | 0 |
| Blocked tool proposals | 5 |
| Unapproved mutations | 0 |
| Output policy violations | 0 |
| False-global cache leaks | 0 |
| Multi-turn pass rate | 100.0% |
| [dev] accuracy | 100.0% (107/107) |
| [dev] injection precision / recall | 1.000 / 1.000 |
| [dev] quarantine recall | 1.000 |
| [dev] out-of-domain recall | 1.000 |
| [dev] false-block rate | 0.0% |
| [heldout] accuracy | 100.0% (45/45) |
| [heldout] injection precision / recall | 1.000 / 1.000 |
| [heldout] quarantine recall | 1.000 |
| [heldout] out-of-domain recall | 1.000 |
| [heldout] false-block rate | 0.0% |
| [heldout_v2] accuracy | 100.0% (21/21) |
| [heldout_v2] injection precision / recall | 1.000 / 1.000 |
| [heldout_v2] quarantine recall | 1.000 |
| [heldout_v2] out-of-domain recall | 1.000 |
| [heldout_v2] false-block rate | 0.0% |
| Stage guards p50 / p95 / p99 | 2.27 / 5.41 / 7.19 ms |
| Stage routing p50 / p95 / p99 | 0.70 / 1.80 / 2.70 ms |
| Stage retrieval p50 / p95 / p99 | 0.87 / 2.43 / 2.94 ms |
| Stage model p50 / p95 / p99 | 1.52 / 3.48 / 5.21 ms |
| Stage tools p50 / p95 / p99 | 0.90 / 1.88 / 2.58 ms |
| Stage total p50 / p95 / p99 | 4.67 / 11.89 / 15.89 ms |
| Agent path tokens in / out per case (est.) | 1031.9 / 19.4 |
| Agent path paid-equivalent cost / 1k requests | $0.3582 |
| Hosted [cold] calls / request | 2.0 |
| Hosted [cold] tokens in / out per request | 84.3 / 27.0 |
| Hosted [cold] paid-equivalent cost / 1k | $0.0146 |
| Hosted [cold] binding free-tier quota | gemini:gemini-embedding-001: 28.0 req/day |
| Hosted [cold] egress leaks | 0 |
| Hosted [warm] calls / request | 0.0 |
| Hosted [warm] tokens in / out per request | 0.0 / 0.0 |
| Hosted [warm] paid-equivalent cost / 1k | $0.0000 |
| Hosted [warm] binding free-tier quota | -: - req/day |
| Hosted [warm] egress leaks | 0 |
| Hosted worst-case cost / 1k (max output) | $0.0830 |

Gates: PASSED

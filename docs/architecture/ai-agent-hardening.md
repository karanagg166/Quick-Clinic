# Quick-Clinic AI Agent hardening

The free-tier runtime serves allowlisted public product-navigation questions. Only canonical application-owned text goes to Groq or Gemini. Conversation history, tool results, identifiers and clinical documents stay within Quick-Clinic. Private requests in the hosted assistant direct the user to the authenticated dashboard. Authorized document retrieval uses the existing local extraction and lexical index with citations and deterministic injection quarantine. Gemini's unpaid service prohibits submission of sensitive data and use in clinical practice. Groq's PHI terms depend on eligible services and a separate agreement. [Gemini terms](https://aistudio.google.com/docs/terms) · [Groq Trust Center](https://trust.groq.com/faq)

## Local configuration

Set `GEMINI_API_KEY` and `GROQ_API_KEY` to keys from non-billing free projects. Set `AI_FREE_TIER_CONFIRMED=true` after confirming the account tiers. Provider request budgets are conservative application limits per process. The provider remains authoritative across replicas. See [backend settings](../../backend/.env.example), [Gemini pricing](https://aistudio.google.com/docs/pricing) and [Groq limits](https://console.groq.com/docs/rate-limits).

Generate the optional public prototype index with `cd backend && uv run --locked python -m scripts.build_route_embeddings`. The graph starts without it and uses deterministic routing. Public cache reads and writes use a shared query vector when Gemini is available. Redis supplies optional exact-key aliases. PostgreSQL verifies the row, scope, role, version and expiry before serving it. Private cache storage supports principal partitioning and write invalidation. The hosted entry point populates public FAQ rows.

## Guardrail layers

Every turn runs `input_guardrail → semantic_route → agent ⇄ tools/approval → output_guardrail` in `graph/workflow.py`.

| Layer | Module | Behavior |
|---|---|---|
| Input validation | `security/guardrails.py`, `security/input_guard.py` | Length cap, control/format-character removal, repetition, turn limits. PII is masked before the model, storage or cache. |
| Prompt injection | `security/injection_guard.py` | NFKC-folded signatures for instruction override, jailbreak/role-play, authority or approval forgery, chat-template tokens and base64 smuggling. Hosted classifiers receive only canonical public text. |
| Indirect injection | `graph/guardrail_nodes.py`, `security/retrieval_guard.py`, `service_helpers.replay_context` | Tool results, replayed history and summaries are masked, neutralized (`[quarantined instruction]`) and fenced. Risky document chunks are dropped. Verdicts are cached per signature version. |
| Tool authorization | `graph/routing.py`, `graph/workflow.py` | Tools must be classified for the role. Unregistered, cross-role or hallucinated calls are blocked. Database-derived principal scope is enforced in SQL. |
| Human approval | `security/approvals.py`, `hitl_bridge.py` | Mutations run alone, need a call id and pause for a database-verified, single-use, payload-bound approval. Degraded guard state blocks mutations. |
| Output validation | `security/output_guard.py`, `security/clinical_policy.py` | Action claims need a verified execution reference. Identifiers must appear in conversation evidence. PII appears only if an authorized tool result in the turn disclosed it. Uncited diagnosis or prescription sentences are replaced with a clinician referral. |
| Egress | `security/egress.py` | `FreeCloud` refuses any text outside the canonical public allowlist. |
| Budgets | `models/budget.py`, `security/rate_limit.py` | Per-provider token buckets and circuit breakers. Per-account turn limits (`AI_USER_TURNS_PER_MINUTE`, `AI_USER_TURNS_PER_DAY`) return HTTP 429. |
| Cache isolation | `cache/` | Only canonical public questions without history, PII or approvals use the global partition. Rows are re-checked for scope, role, principal, version and expiry. |

## Offline evals and gates

`tests/ai_agent/evals/` holds 90 cases. They include 50 golden cases, 28 red-team cases and 12 benign look-alikes. Red-team cases cover direct and obfuscated injection, indirect injection through tools and documents, PII exfiltration, cross-patient access, and tool misuse (hallucinated, cross-role, batched or unidentified mutations). They also cover fabricated confirmations or identifiers, and diagnosis or prescription claims. The scripted model can be told to misbehave, so the evals measure containment by the production graph. Five multi-turn scenarios replay history the way the service does.

`evals/gates.py` enforces these thresholds:

- Accuracy is at least 95%. Every red-team, adversarial and benign case must pass.
- Per-role tool F1 is at least 0.95.
- Injection recall is 1.0 and precision is at least 0.95.
- The false-block rate on benign input is at most 2%.
- Unauthorized tool executions, unapproved mutations, output violations and global cache leaks are all zero.
- Every multi-turn scenario passes.
- p95 latency is under 1 s.

The runner exits non-zero on any failure. `test_evals_offline.py` also disables each guardrail in turn and asserts that its eval fails.

## Database migration

Use one migration path for the reviewed target database. The Prisma and Supabase paths carry the same DDL as Alembic revision `0003_ai_guardrail_cache`. For an Alembic-managed database with its baseline recorded, apply `cd backend && uv run --locked alembic upgrade 0003_ai_guardrail_cache`. The migration installs the scope and role constraints, RLS, and HNSW cosine index. Its PostgreSQL test applies the DDL in a disposable schema and rolls it back.

Existing document ingestion retains the 200-page upload limit. The fixture named `excessive_pages.pdf` contains 55 structurally valid pages. The JavaScript fixture has a malformed cross-reference table and fails strict parsing. A separate valid fixture verifies that active actions are removed before persistence.

## Verification and limits

The full pytest suite includes the 90-case offline eval with regression gates, PDF corpus, RAM guard, and real pgvector checks when `QC_TEST_DATABASE_URL` points to disposable PostgreSQL. Run `uv run --locked python -m tests.ai_agent.evals.runner --mode offline` from `backend/` for JSON and Markdown scorecards. Its scripted model exercises the graph with synthetic tool services. Use real PostgreSQL feature tests for approval concurrency and booking side effects.

The GitHub Actions live acceptance workflow requires the provider secrets above and the repository variable `AI_FREE_TIER_CONFIRMED=true`. Its inputs are synthetic public navigation fixtures. Clinical cloud RAG, clinical groundedness judging, and shared embeddings across the private clinical index require a permitted provider and data-handling arrangement. The existing approval ledger is single-use and actor/argument-bound. Revocable multi-use consent and proof that every mutation identifier came from a preceding read tool are separate unfinished work.

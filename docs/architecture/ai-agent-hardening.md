# Quick-Clinic AI Agent hardening

The free-tier runtime serves allowlisted public product-navigation questions. Only canonical application-owned text goes to Groq or Gemini. Conversation history, tool results, identifiers and clinical documents stay within Quick-Clinic. Private requests in the hosted assistant direct the user to the authenticated dashboard. Authorized document retrieval uses the existing local extraction and lexical index with citations and deterministic injection quarantine. Gemini's unpaid service prohibits submission of sensitive data and use in clinical practice. Groq's PHI terms depend on eligible services and a separate agreement. [Gemini terms](https://aistudio.google.com/docs/terms) · [Groq Trust Center](https://trust.groq.com/faq)

## Local configuration

Set `GEMINI_API_KEY` and `GROQ_API_KEY` to keys from non-billing free projects. Set `AI_FREE_TIER_CONFIRMED=true` after confirming the account tiers. Provider request budgets are conservative application limits per process. The provider remains authoritative across replicas. See [backend settings](../../backend/.env.example), [Gemini pricing](https://aistudio.google.com/docs/pricing) and [Groq limits](https://console.groq.com/docs/rate-limits).

Generate the optional public prototype index with `cd backend && uv run --locked python -m scripts.build_route_embeddings`. The graph starts without it and uses deterministic routing. Public cache reads and writes use a shared query vector when Gemini is available. Redis supplies optional exact-key aliases. PostgreSQL verifies the row, scope, role, version and expiry before serving it. Private cache storage supports principal partitioning and write invalidation. The hosted entry point populates public FAQ rows.

## Database migration

Use one migration path for the reviewed target database. The Prisma and Supabase paths carry the same DDL as Alembic revision `0003_ai_guardrail_cache`. For an Alembic-managed database with its baseline recorded, apply `cd backend && uv run --locked alembic upgrade 0003_ai_guardrail_cache`. The migration installs the scope and role constraints, RLS, and HNSW cosine index. Its PostgreSQL test applies the DDL in a disposable schema and rolls it back.

Existing document ingestion retains the 200-page upload limit. The fixture named `excessive_pages.pdf` contains 55 structurally valid pages. The JavaScript fixture has a malformed cross-reference table and fails strict parsing. A separate valid fixture verifies that active actions are removed before persistence.

## Verification and limits

The full pytest suite includes the 50-case offline eval, PDF corpus, RAM guard, and real pgvector checks when `QC_TEST_DATABASE_URL` points to disposable PostgreSQL. Run `uv run --locked python -m tests.ai_agent.evals.runner --mode offline` from `backend/` for JSON and Markdown scorecards. Its scripted model exercises the graph with synthetic tool services. Use real PostgreSQL feature tests for approval concurrency and booking side effects.

The GitHub Actions live acceptance workflow requires the provider secrets above and the repository variable `AI_FREE_TIER_CONFIRMED=true`. Its inputs are synthetic public navigation fixtures. Clinical cloud RAG, clinical groundedness judging, and shared embeddings across the private clinical index require a permitted provider and data-handling arrangement. The existing approval ledger is single-use and actor/argument-bound. Revocable multi-use consent and proof that every mutation identifier came from a preceding read tool are separate unfinished work.

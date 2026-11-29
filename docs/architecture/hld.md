# Quick-Clinic backend: high-level design

This page covers the non-AI backend: auth, booking, scheduling, payments,
documents, chat and admin. The AI agent is documented in
[ai-agent-design.md](ai-agent-design.md) and
[ai-agent-hardening.md](ai-agent-hardening.md). Authorization is documented in
[authorization.md](authorization.md), and module-level detail is in
[lld.md](lld.md).

## Context

```mermaid
flowchart LR
  browser[Browser / Next.js app] -->|/api/* proxied by next.config.ts| api
  browser <-->|Socket.IO, audience-bound ticket| api
  subgraph Render[Single backend service]
    api[FastAPI + Socket.IO\napp.main:app]
    worker[(in-process outbox worker)]
  end
  api --> pg[(PostgreSQL / Supabase\nsource of truth + pgvector)]
  worker --> pg
  api -->|private bucket| storage[Supabase Storage]
  api -->|orders, payments, refunds| razorpay[Razorpay]
  razorpay -->|signed webhooks| api
  api -->|OTP email| resend[Resend]
  api -->|driving matrix| ors[OpenRouteService]
  cron[Scheduler] -->|Bearer CRON_SECRET| api
  api -.optional.-> redis[(Redis: distributed rate limits)]
```

The design uses one deployable unit on free tiers. PostgreSQL is the only stateful
dependency the service needs to function. Redis is optional.

## Request lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant M as request_guards middleware
  participant D as current_user (JWT + DB role/active)
  participant S as Feature service
  participant Z as ReBAC engine
  participant DB as PostgreSQL
  C->>M: HTTP request (optional X-Request-ID)
  M->>M: accept/generate request id, body-size cap, auth rate limit, open authz scope
  M->>D: route dependency
  D->>DB: SELECT User (isActive, role == token role)
  D->>S: actor
  S->>Z: allowed(actor, permission, resource, seeds)
  Z->>DB: provider queries (memoized per request)
  S->>DB: business writes + outbox rows in ONE transaction
  S-->>M: response
  M-->>C: X-Request-ID, security headers, no-store; JSON access log line
```

## Cross-cutting design decisions

| Concern | Decision | Where |
|---|---|---|
| Authorization | Zanzibar-style ReBAC over source-table providers, deny by default, request-scoped memo | `app/core/authz/` |
| Transactions | One connection per request (`get_db`), committed at the end. Sagas commit intent before provider I/O. | `infrastructure/database.py`, `payments/service.py` |
| Side effects | Transactional outbox: notification and socket intents are inserted with the booking. A leased, per-recipient-ordered worker delivers them with jittered exponential backoff and parks poison rows after 10 attempts. | `booking/service.persist_side_effects`, `operations/outbox.py` |
| Idempotency | Checkout `idempotencyKey`, `Payment.razorpayOrderId`, `Refund.idempotencyKey`, webhook `providerEventId`, chat `clientMessageId`, document `Idempotency-Key`. Hold and offline-confirm retries return the existing result. | payments, operations, messaging, documents, booking |
| Concurrency | Row locks (`FOR UPDATE`) on Slot, Appointment, Payment, Patient (upload quota) and the doctor balance. A partial unique index allows one active appointment per slot. Worker claims use `SKIP LOCKED`. | booking, payments, documents |
| Outbound calls | Per-call timeouts. Per-dependency bulkheads (Razorpay 8, Supabase 8, Resend 4, ORS 4) fail fast with 503. Only idempotent methods are retried, on 429/502/503/504 or transport errors, with jitter. | `app/core/resilience.py` |
| Observability | Structured JSON logs (production default) with a request id from a ContextVar. Valid inbound `X-Request-ID` values are honoured. Logs never contain query strings or bodies. | `app/core/observability.py`, `core/middleware.py` |
| Errors | A stable taxonomy (`INVALID_REQUEST`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `DEPENDENCY_UNAVAILABLE`, `DATABASE_UNAVAILABLE`, `INTERNAL`). Responses never contain SQL, provider bodies or request values. | `app/core/errors.py` |
| Health | `/api/health` is liveness and touches no dependencies. `/api/ready` is readiness: a bounded (7s) DB probe. | `features/health/router.py` |
| Shutdown | uvicorn `--timeout-graceful-shutdown 25` drains in-flight requests. The lifespan then stops the outbox loop after its current batch (10s grace), cancels recovery and disposes the pool. | `Dockerfile`, `core/lifespan.py` |
| Time | All persisted instants are naive UTC. Clinic-local dates go through `core/clock.py`. The request clock is pinned per request. | `core/clock.py` |
| Rate limiting | Auth and OTP endpoints are limited to 20/min per IP (Redis when configured). Each OTP is also burned after 5 wrong codes, whatever the IP. | `core/middleware.py`, `auth/service.py` |

## Data ownership

| Aggregate | Tables | Invariants |
|---|---|---|
| Identity | User, Patient, Doctor, Admin, Otp | `User.email` and `Patient/Doctor.userId` are unique. JWT role must equal the DB role. |
| Scheduling | Schedule, Slot, Leave | `Slot(doctorId, date, startTime)` is unique. The slot state machine is AVAILABLE → HELD (10 min lease) → BOOKED. |
| Booking | Appointment | Transitions follow `booking/service.TRANSITIONS`, with at most one active appointment per slot. |
| Money | Checkout, Payment, Refund, WebhookEvent, Withdrawal, Doctor.balance | Provider calls only after the intent commits. Balance is credited once, inside the appointment lock. There is one full refund per payment. |
| Clinical | MedicalDocument (+ versions and chunks), MedicalAccessGrant, AccessLog | Files live only in private storage. Every read writes an AccessLog row. |
| Messaging | DoctorPatientRelation, ChatMessages, Notification, NotificationOutbox | `clientMessageId` dedupes messages. Delivery is per-recipient ordered. |

## Scaling notes

- Hot list endpoints (appointments, conversations, chat pages) now issue a
  constant number of SQL statements. Before, they issued 8 extra statements per
  appointment and 3 per conversation. See [lld.md](lld.md#measured-improvements).
- Two indexes were added after EXPLAIN on a synthetic 200k-appointment / 300k-outbox
  dataset (migration `0004_hot_path_indexes`).
- The outbox worker, rate limiter and bulkheads are per process. Running more than
  one replica is safe for the outbox (leases plus `SKIP LOCKED`) and for limits when
  Redis is configured. Bulkhead caps then apply per replica.

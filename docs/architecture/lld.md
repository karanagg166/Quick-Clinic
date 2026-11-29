# Quick-Clinic backend: low-level design

Companion to [hld.md](hld.md). Each section names the module, the mechanism, and
the test that proves it.

## 1. Booking and payment state machines

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE
  AVAILABLE --> HELD: acquire_hold (row lock, 10 min lease, token)
  HELD --> HELD: same patient retries /appointments/hold → same token
  HELD --> AVAILABLE: release_hold / lease expiry (expire_holds)
  HELD --> BOOKED: confirm_hold (token + patient + unexpired)
  BOOKED --> AVAILABLE: appointment CANCELLED / EXPIRED
  BOOKED --> UNAVAILABLE: COMPLETED / NO_SHOW
```

```mermaid
stateDiagram-v2
  [*] --> PENDING_ORDER: Checkout row + hold committed (intent first)
  PENDING_ORDER --> READY_FOR_PAYMENT: Razorpay order attached
  PENDING_ORDER --> UNRESOLVED: provider timeout (reconciled by cron)
  READY_FOR_PAYMENT --> CONFIRMED: verified + captured + confirm_hold
  READY_FOR_PAYMENT --> EXPIRED: hold lost → full refund enqueued
  UNRESOLVED --> READY_FOR_PAYMENT: reconcile finds order
```

- Appointment transitions are declared in `booking/service.TRANSITIONS`.
  `change_status` re-reads the row `FOR UPDATE` and updates with
  `WHERE status = :current`. Cancelling an online payment enqueues exactly one
  refund (`refund:full:<paymentId>`). COMPLETED credits `Doctor.balance` once,
  inside the same lock.
- **Idempotent retries (new).** A second `/appointments/hold` from the patient who
  already holds a live lease returns that lease instead of 409. Checkout never
  reuses holds implicitly, because two checkouts sharing one hold could both charge
  the card. A retried OFFLINE `/appointments/confirm` from the booking patient
  returns the existing CONFIRMED appointment.
  Tests: `tests/features/test_review_regressions.py`.

## 2. Transactional outbox

```mermaid
sequenceDiagram
  participant B as booking tx
  participant DB as PostgreSQL
  participant W as outbox worker (lifespan task)
  participant IO as Socket.IO
  B->>DB: INSERT Appointment, Notification, NotificationOutbox (same COMMIT)
  loop every 1s (wakes immediately on shutdown)
    W->>DB: SELECT ... FOR UPDATE SKIP LOCKED (oldest undelivered per recipient, attempts < 10)
    W->>DB: UPDATE status=PROCESSING, lease 30s, attempts+1; COMMIT
    W->>IO: publish (5s timeout)
    alt delivered
      W->>DB: DELIVERED
    else failed
      W->>DB: FAILED, nextAttemptAt = now + equal-jitter backoff(2s·2^n, cap 300s)
      Note over W,DB: attempts ≥ 10 → parked (nextAttemptAt NULL, DEAD_LETTER_ERROR)<br/>parked rows stop blocking newer intents
    end
  end
```

Before this change a failing intent retried every 30s forever, and because delivery
is ordered per recipient it blocked every newer notification for that user. The
Notification row stays the durable record, so parking an ephemeral socket push loses
nothing. Test: `test_outbox_backs_off_with_jitter_then_parks_poison_intents_without_blocking_newer`.

## 3. Outbound resilience (`app/core/resilience.py`)

| Dependency | Timeout | Bulkhead | Retries |
|---|---|---|---|
| Razorpay (`payments/gateway.provider`) | 15s | 8 in flight, 2s wait, then 503 `DEPENDENCY_UNAVAILABLE` | GET only: 3 attempts on transport errors and 429/502/503/504. Order and refund POSTs are never retried; the existing saga reconciles them. |
| Supabase Storage (`infrastructure/object_storage`) | 30s | 8 | GET/DELETE: 3 attempts on transport errors and 429/502/503/504. Upload POST (`x-upsert: false`) is not retried. |
| Resend (OTP) | 15s | 4 | none (sends email) |
| OpenRouteService | 8s | 4 | none (falls back to straight-line distance) |

Backoff uses "equal jitter": `delay = c/2 + U(0, c/2)` where `c = min(cap, base·2^(n-1))`.
It never sleeps zero and stays decorrelated across clients. Bulkheads are per event
loop (one per worker process). `DependencyUnavailable` subclasses `HTTPException`,
so the existing saga handlers (`except HTTPException`) treat a rejected call as "not
sent". Tests: `tests/unit/test_resilience.py`.

## 4. Authorization

See [authorization.md](authorization.md) for the schema, engine, migrated call
sites and parity proof.

## 5. Observability and errors

- `request_guards` reads a valid upstream `X-Request-ID` (`[A-Za-z0-9._-]{8,128}`)
  or generates one. It sets it in `request_id_var` and on `request.state`, echoes it
  in the response, and emits one `quickclinic.access` line with `method`, `path`
  (never the query string), `status`, `duration_ms` and `request_id`.
- `configure_logging` runs at startup. It uses JSON in production and text
  elsewhere, controlled by `LOG_FORMAT` and `LOG_LEVEL`.
- The error taxonomy (`AppError` and subclasses in `core/errors.py`) produces
  `{"error", "code"}`. Validation, conflict, malformed-input and unexpected-error
  responses now include `code` too. HTTPException payloads are unchanged, so
  existing frontend contracts hold.

## 6. Security fixes from the review

| Finding | Severity | Fix |
|---|---|---|
| OTP brute force: only a per-IP 20/min limit guarded the 6-digit reset and verify code, so a distributed attacker could enumerate it within its 10-minute life. | High | Failures are recorded in `AuditLog` (durable, shared by all instances) and committed before the 400. The 5th failure deletes the OTP. `auth/service.record_otp_failure` |
| Chat, appointment, patient and document checks were duplicated with drifting role logic. | Medium (maintainability/security) | Centralised in the ReBAC engine, with parity proven. |
| Socket session user lacked `isActive`. | Low | The session carries it, and the engine excludes deactivated users. |

## 7. Measured improvements

SQL statements per request, counted with a `before_cursor_execute` listener on
SQLite. Same test on the base commit `44a6fbc` and on this branch:
`tests/performance/test_query_budgets.py`.

| Endpoint | Before | After |
|---|---|---|
| `GET /api/doctors/{id}/appointments`, 3 rows | 27 | 3 |
| same, 15 rows | 123 (3 + 8/row) | 3 |
| `GET /api/patients/{id}/appointments`, 1 row | 11 | 3 |
| `GET /api/doctorpatientrelations`, 2 rooms | 8 | 2 |
| same, 12 rooms | 38 (2 + 3/room) | 2 |
| `GET .../chats`, 3 messages | 7 (4 + 1/message) | 5 (constant) |

## 8. Index review

Migration `0004_hot_path_indexes` ships the same SQL to Alembic, Prisma and Supabase
(`tests/unit/test_hot_path_indexes.py` checks they match). Alembic builds the
indexes `CONCURRENTLY`. The SQLAlchemy metadata mirrors them, so the test schemas
match production.

| Index | Serves |
|---|---|
| `Appointment(patientId, status)` | Patient appointment listings, patient stats, `patient#care_doctor` reverse checks. Before this, only `(doctorId, patientId)` existed. |
| `NotificationOutbox(targetUserId, createdAt) WHERE status <> 'DELIVERED'` | The per-recipient "older undelivered" anti-join in `dispatch_outbox`. |
| `NotificationOutbox(createdAt, id) WHERE status IN (PENDING, PROCESSING, FAILED)` | The worker's ordered claim scan. |

Checks the review confirmed already had index support: `Doctor.userId` and
`Patient.userId` (unique), `Slot(doctorId, date, status)`,
`ChatMessages(doctorPatientRelationId, createdAt)` (which also serves the new
keyset pages and last-message subqueries), `MedicalAccessGrant(documentId)` and
`AuditLog(userId, createdAt)` (the OTP failure count).

## 9. EXPLAIN results

`EXPLAIN (ANALYZE, BUFFERS)` ran on a disposable schema in the test database. The
synthetic data was 500 doctors, 40k patients, 200k slots and appointments, and 300k
outbox rows (99.9% delivered). The script lives outside the repo; the queries are
the ones the code issues.

| Query | Before | After | Plan change |
|---|---|---|---|
| Patient appointment listing (`patientId = ?` ⋈ Slot ORDER BY startTime) | 16.5 ms, 467 buffers | 0.24 ms, 28 buffers | Seq scan → index scan on `Appointment_patientId_status_idx` |
| Outbox dispatch claim (runs every second) | 144 ms, 4010 buffers | 1.5 ms, 1504 buffers | Full scan + anti-join → partial-index scans |
| `patient#care_doctor` point check | 0.06 ms | 0.03 ms | already indexed (Doctor.userId → Appointment(doctorId, patientId)) |
| `treating_doctor` reverse lookup | 4.9 ms | 2.1 ms | unchanged plan (warm cache) |

## 10. Cursor pagination

`GET /api/doctorpatientrelations/{id}/chats?cursor=<messageId|empty>&limit=n`
returns keyset pages: messages older than the cursor, oldest first, plus
`pagination.nextCursor` and `hasMore`. Unlike offset pages, it neither skips nor
repeats messages while new ones arrive. It uses the same convention as the admin
log cursor. Requests without `cursor` keep the existing offset contract. Test:
`test_chat_cursor_pages_are_stable_while_new_messages_arrive`.

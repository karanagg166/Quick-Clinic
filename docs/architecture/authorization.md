# Relationship-based authorization (ReBAC)

Quick-Clinic decides "may this user do this to that record?" with a small
Zanzibar/SpiceDB-style engine that runs inside the API process
(`backend/app/core/authz/`). It is free and needs no extra service. A self-hosted
SpiceDB can replace it later behind the same interface.

## Why ReBAC here

Every sensitive rule in the clinic is a relationship:

- a patient owns their medical documents
- a doctor may read a patient's record only while they share a CONFIRMED or
  COMPLETED appointment
- chat rooms belong to one doctor and one patient
- administrators act for the platform

Before this change those rules were hand-written `if` blocks in five services.
Each one repeated the role check, the appointment-status list and the admin bypass
in slightly different ways. The engine gives each rule one declarative definition,
one evaluator, and debugging tools (`expand`, `lookup_subjects`) for privacy
reviews.

## No tuple store that can drift

Zanzibar systems usually store relationship tuples in their own database. Here
every relation is a **relation provider**: a read-only SQL view over the table that
already owns the fact. Booking a CONFIRMED appointment grants `care_doctor` in the
same commit, because the appointment row is the grant. Cancelling it revokes the
grant in the same commit. No dual write is needed, and no backfill or sync job can
lag behind.

## Schema (`backend/app/core/authz/quickclinic.zed`)

```zed
definition user {}

definition platform {
    relation administrator: user      // "User".role = ADMIN and isActive
    relation doctor: user             // "User".role = DOCTOR and isActive
    relation patient: user            // "User".role = PATIENT and isActive
    relation deactivated: user        // "User".isActive is not true
}

definition patient {
    relation platform: platform
    relation self: user               // "Patient"."userId"
    relation care_doctor: user        // Appointment(status IN CONFIRMED, COMPLETED) ⋈ Doctor."userId"

    permission own = (self & platform->patient) - platform->deactivated
    permission treating_doctor = (care_doctor & platform->doctor) - platform->deactivated
    permission administer = platform->administrator - platform->deactivated
    permission manage = own + administer
    permission read_record = own + administer + treating_doctor
    permission manage_documents = own
}

definition medical_document {
    relation platform: platform
    relation owner: patient           // "MedicalDocument"."patientId"
    relation consented_doctor: user   // active MedicalAccessGrant ⋈ Doctor."userId"

    permission manage = owner->manage_documents
    permission doctor_read = owner->treating_doctor
    permission view = manage + doctor_read
    permission view_with_consent = view + ((consented_doctor & platform->doctor) - platform->deactivated)
}

definition chat_room {                // "DoctorPatientRelation"
    relation platform: platform
    relation doctor: user
    relation patient: user
    permission participate = ((doctor & platform->doctor) + (patient & platform->patient)
                              + platform->administrator) - platform->deactivated
}

definition appointment {
    relation platform: platform
    relation doctor: user
    relation patient: user
    permission view = ((doctor & platform->doctor) + (patient & platform->patient)
                       + platform->administrator) - platform->deactivated
}
```

The language is a SpiceDB-compatible subset. It supports `definition`,
`relation a: t | t#rel`, and `permission p = expr` with `+` (union), `&`
(intersection), `-` (exclusion), `->` (arrow) and parentheses. Precedence matches
SpiceDB: `->`, then `+`, then `&` and `-`. That means `a + b & c` is `(a + b) & c`,
so the shipped schema uses explicit parentheses. The parser rejects dangling
references and permission cycles.

`platform->doctor` and the other role intersections keep the legacy semantics, where
the actor's role had to match the relation being used. For example, a `PATIENT`
session whose user id happens to be a room's `doctorsUserId` was refused, and it
still is. Consent grants (`view_with_consent`) are document-scoped and never widen
to whole-patient reads. No REST route uses them yet, matching the previous
behaviour.

## Engine (LLD)

```mermaid
flowchart LR
  route[Route / service] -->|allowed(db, actor, perm, type, id, seeds)| facade[authz facade]
  facade --> ctx[(AuthzContext\nrequest-scoped memo)]
  facade --> backend{backend()}
  backend -->|AUTHZ_BACKEND=local| local[LocalEngine]
  backend -.->|AUTHZ_BACKEND=spicedb| spicedb[SpiceDBBackend\nauthzed gRPC, optional extra]
  local --> schema[Schema AST\nquickclinic.zed]
  local --> providers[Relation providers]
  providers --> pg[(PostgreSQL source tables)]
```

| API | Meaning |
|---|---|
| `check(ctx, resource, permission, subject)` | Boolean decision. |
| `lookup_resources(ctx, subject, permission, type)` | Every resource id the subject holds the permission on. It over-approximates candidates by walking the expression in reverse, then verifies each with `check`. |
| `lookup_subjects(ctx, resource, permission)` | Every subject holding the permission. Used for privacy reviews ("who can read this patient?"). |
| `expand(ctx, resource, permission)` | The evaluation tree with resolved subjects, for debugging. |

Evaluation details:

- **Memoization.** `AuthzContext` caches point facts `(resource, relation, subject)`,
  complete subject sets and permission decisions. The HTTP middleware opens one
  scope per request, so repeated checks in a request cost nothing. Socket events
  and background jobs get a fresh context on every call, so revocation takes
  effect immediately.
- **Seeds.** A caller that already loaded a row can pass complete subject sets
  (`seeds=[("chat_room", id, "doctor", [user(...)])]`). Examples are the locked
  relation row and the authenticated actor's role. The engine still makes the
  decision, but it skips the query. The migrated checks therefore issue no more SQL
  than the code they replaced.
- **Bounded work.** Depth is capped at 12 (the longest real chain has 3 hops).
  Each arrow or userset hop expands at most 500 subjects. Exceeding either limit
  raises `AuthzError`, and the public API turns that into a *deny*.
- **Cycles.** Data cycles (for example, folder parents) cannot grant access on
  their own. A denial that depended on an unfinished ancestor is never memoized.
  Lookups iterate candidate sets to a fixpoint.
- **Short-circuiting.** Union and intersection children that can be decided from
  memoized facts are evaluated first. Boolean order never changes the result.
- **Deny by default.** Unknown ids, unknown subjects and wrong subject types are
  denied. Unknown types or permissions raise `SchemaError` (a programming error)
  instead of granting.

## Migrated checks

| Call site | Permission | Error contract preserved |
|---|---|---|
| `documents.service.require_doctor_record_access` (REST + Doctor Agent) | `patient#treating_doctor` | 403 messages unchanged |
| `documents.service.get_owned_document` | `medical_document#manage` | 404 for foreign documents |
| `documents.service.list_accessible_patients` | `lookup_resources(treating_doctor, patient)` | same set |
| `patients.service.authorize_patient_access` | `patient#manage` / `patient#read_record` | 403 |
| `messaging.service.checked_relation` (REST + Socket.IO) | `chat_room#participate` | 404 then 403 |
| `booking.appointments.get_authorized_appointment` | `appointment#view` | 404 then 403 |

Parity is proven in `backend/tests/security/test_authz_parity.py`. The
pre-migration predicates are kept there verbatim as oracles and compared against
the new functions for ~400 (actor × resource) pairs. The pairs cover all seven
appointment statuses, spoofed role claims, unknown users, grants (active, expired,
revoked, not yet effective) and chat rooms, on both SQLite and PostgreSQL.
`tests/unit/test_authz_engine.py` adds Hypothesis properties: decisions equal an
independent oracle, `lookup_*` equals the checked set, unrelated subjects are always
denied, an empty world denies everything, and bounds fail closed.

One intentional tightening applies: deactivated users are denied (`- platform->deactivated`).
HTTP callers were already blocked by `current_user`, so HTTP behaviour is
unchanged. Internal callers holding a stale actor dict are now refused too.

## Swapping in SpiceDB

1. Run SpiceDB (self-hosted, free) and `zed schema write quickclinic.zed`.
2. Backfill tuples with `authz.export_relationships(ctx, engine, type)`. It yields
   the same facts the providers read.
3. Keep them current. Write the tuple change in the same transaction as the
   source-row change (an outbox row relayed to SpiceDB), so the two stores cannot
   diverge silently.
4. Run `uv sync --extra spicedb`, then set `AUTHZ_BACKEND=spicedb`,
   `SPICEDB_ENDPOINT` and `SPICEDB_TOKEN` (and `SPICEDB_INSECURE=true` only on a
   private network).

The adapter memoizes per request, uses `fully_consistent` checks, and fails closed
on any transport error. It is covered by a fake gRPC client in the unit tests. The
local engine remains the default.

-- Hot-path indexes chosen from EXPLAIN ANALYZE on a synthetic 200k-appointment dataset
-- (docs/architecture/lld.md section 9). Additive and idempotent.

-- Patient appointment listings and patient-scoped relationship checks filter on
-- "patientId" alone; the existing ("doctorId", "patientId") index cannot serve them.
CREATE INDEX IF NOT EXISTS "Appointment_patientId_status_idx" ON "Appointment" ("patientId", "status");

-- The outbox worker runs every second. Both indexes cover only undelivered rows,
-- so they stay tiny while delivered history grows without bound.
CREATE INDEX IF NOT EXISTS "NotificationOutbox_targetUserId_createdAt_undelivered_idx"
    ON "NotificationOutbox" ("targetUserId", "createdAt") WHERE "status" <> 'DELIVERED';
CREATE INDEX IF NOT EXISTS "NotificationOutbox_dispatch_idx"
    ON "NotificationOutbox" ("createdAt", "id") WHERE "status" IN ('PENDING', 'PROCESSING', 'FAILED');

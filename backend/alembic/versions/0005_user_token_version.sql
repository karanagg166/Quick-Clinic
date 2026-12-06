-- Session revocation: every password change or reset increments "tokenVersion", and
-- session/socket tokens carrying an older version are rejected. Additive; adding a
-- NOT NULL column with a constant default is a metadata-only change on PostgreSQL 11+.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;

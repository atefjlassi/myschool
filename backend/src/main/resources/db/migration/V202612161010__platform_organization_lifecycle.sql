-- F-004 AC-1 / AC-10: organization legal info, contacts, plan and lifecycle columns.
-- Platform-owned (no tenant_id, no RLS). PII: phone (may be the owner's mobile), email.
-- Logo is deferred to F-101 (file storage not designed yet).
ALTER TABLE organization
    ADD COLUMN slug              VARCHAR(63),
    ADD COLUMN tax_id            VARCHAR(20),
    ADD COLUMN phone             VARCHAR(16),
    ADD COLUMN email             VARCHAR(320),
    ADD COLUMN address_fr        VARCHAR(300),
    ADD COLUMN address_ar        VARCHAR(300),
    ADD COLUMN plan_max_students INTEGER,
    ADD COLUMN plan_expires_on   DATE,
    ADD COLUMN status_changed_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill (pre-F-004 rows exist only in dev/test databases). The slug uses the whole id: UUIDv7 ids
-- created in the same millisecond share their first 12 hex digits.
UPDATE organization
   SET slug              = 'org-' || replace(id::text, '-', ''),
       phone             = '+21600000000',
       plan_max_students = 500,
       plan_expires_on   = current_date + 365;

ALTER TABLE organization
    ALTER COLUMN slug SET NOT NULL,
    ALTER COLUMN phone SET NOT NULL,
    ALTER COLUMN plan_max_students SET NOT NULL,
    ALTER COLUMN plan_expires_on SET NOT NULL,
    ADD CONSTRAINT uq_organization_slug UNIQUE (slug),
    ADD CONSTRAINT ck_organization_slug CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$'),
    -- matricule fiscal: loose check; strict format from F-105 ([VERIFY] with an accountant)
    ADD CONSTRAINT ck_organization_tax_id CHECK (tax_id ~ '^[0-9A-Z/ .-]{1,20}$'),
    ADD CONSTRAINT ck_organization_phone CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    ADD CONSTRAINT ck_organization_plan_max_students CHECK (plan_max_students BETWEEN 1 AND 100000);

-- Console list: filter by status, newest first
CREATE INDEX ix_organization_status_created ON organization (status, created_at DESC);

-- F-106 (module finance): one click in the payment table, and cheques taken to the bank (ADR-0026). No existing row
-- changes: every payment of today is "not a click", every cheque "not deposited". PII: none.

-- Written once, at the insert: no UPDATE right for the application.
ALTER TABLE payment ADD COLUMN one_click BOOLEAN NOT NULL DEFAULT false;

-- A date, not a status: the cheque stays RECEIVED, so no sum changes. Kept after the answer of the bank.
ALTER TABLE payment_means
    ADD COLUMN deposited_on DATE,
    ADD CONSTRAINT ck_payment_means_deposited
        CHECK (deposited_on IS NULL OR (method IN ('CHEQUE', 'BILL_OF_EXCHANGE') AND status <> 'RETURNED'));

GRANT UPDATE (deposited_on) ON payment_means TO ${app_role};

-- Insert only: one row per mark and per removal, so that a removed mark keeps its history. Who = created_by.
CREATE TABLE payment_means_deposit (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    payment_means_id    UUID          NOT NULL,
    -- NULL = the mark was removed
    deposited_on        DATE,
    changed_at          TIMESTAMPTZ   NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT fk_payment_means_deposit_means
        FOREIGN KEY (tenant_id, payment_means_id) REFERENCES payment_means (tenant_id, id)
);

CREATE INDEX ix_payment_means_deposit_means ON payment_means_deposit (tenant_id, payment_means_id);
-- the group "Rejetés"
CREATE INDEX ix_payment_means_rejected ON payment_means (tenant_id, establishment_id, status_date)
    WHERE status = 'REJECTED';

REVOKE UPDATE, DELETE, TRUNCATE ON payment_means_deposit FROM ${app_role};

-- RLS (ADR-0009)
ALTER TABLE payment_means_deposit ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_means_deposit FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON payment_means_deposit
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

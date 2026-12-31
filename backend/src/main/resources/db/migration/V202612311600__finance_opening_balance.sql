-- F-110 (module finance): what students still owed, or had paid ahead, before the first month billed (ADR-0030).
-- Tenant-owned, RLS (ADR-0009), composite tenant foreign keys (ADR-0014). No existing row changes: every installment of
-- today is from the plan, every payment was received. PII: the link between a minor and an amount. Never logged, never
-- in an audit row (AC-20).

-- A debt from before: one row of installment, without a fee and without a level.
ALTER TABLE installment
    ADD COLUMN origin VARCHAR(10) NOT NULL DEFAULT 'PLAN',
    ALTER COLUMN fee_id DROP NOT NULL,
    ALTER COLUMN offered_level_id DROP NOT NULL,
    DROP CONSTRAINT ck_installment_cancel_reason,
    ADD CONSTRAINT ck_installment_cancel_reason CHECK (cancel_reason IN
        ('DEPARTURE', 'FIRST_MONTH', 'NO_PRICE', 'FEE_STOPPED', 'SUBSCRIPTION_ENDED', 'REVIEW', 'OPENING_REMOVED')),
    ADD CONSTRAINT ck_installment_origin CHECK (CASE origin
        WHEN 'PLAN' THEN num_nulls(fee_id, offered_level_id) = 0 AND period_key <> 'OPENING'
            AND cancel_reason IS DISTINCT FROM 'OPENING_REMOVED'
        WHEN 'OPENING' THEN num_nonnulls(fee_id, offered_level_id, discount_type) = 0 AND period_key = 'OPENING'
            AND amount > 0 AND NOT corrected AND COALESCE(cancel_reason, 'OPENING_REMOVED') = 'OPENING_REMOVED'
        ELSE false END);

-- AC-4; a removed one comes back in the same row
CREATE UNIQUE INDEX uq_installment_opening ON installment (tenant_id, student_id, establishment_id)
    WHERE origin = 'OPENING';

-- Money paid ahead: one row of payment, without a receipt. Written once, at the insert: no UPDATE right for the
-- application.
ALTER TABLE payment
    ADD COLUMN origin VARCHAR(10) NOT NULL DEFAULT 'RECEIVED',
    ADD CONSTRAINT ck_payment_origin CHECK (origin IN ('RECEIVED', 'OPENING')),
    ADD CONSTRAINT ck_payment_opening CHECK (origin = 'RECEIVED' OR NOT one_click);

-- What the balance of a student is now. The amount is that of the installment or of the payment, never copied.
CREATE TABLE opening_balance (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    student_id          UUID          NOT NULL,
    -- where it was entered, not where the student's file is today (AC-15)
    establishment_id    UUID          NOT NULL,
    -- NULL = removed
    kind                VARCHAR(10)
        CONSTRAINT ck_opening_balance_kind CHECK (kind IN ('OWED', 'PAID_AHEAD')),
    installment_id      UUID,
    payment_id          UUID,
    -- the last change; who = updated_by
    changed_at          TIMESTAMPTZ   NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_opening_balance_student UNIQUE (tenant_id, student_id, establishment_id),
    CONSTRAINT uq_opening_balance_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT ck_opening_balance_link CHECK (
        COALESCE(kind = 'OWED', false) = (installment_id IS NOT NULL)
        AND COALESCE(kind = 'PAID_AHEAD', false) = (payment_id IS NOT NULL)),
    CONSTRAINT fk_opening_balance_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_opening_balance_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    CONSTRAINT fk_opening_balance_installment
        FOREIGN KEY (tenant_id, establishment_id, installment_id)
            REFERENCES installment (tenant_id, establishment_id, id),
    CONSTRAINT fk_opening_balance_payment
        FOREIGN KEY (tenant_id, establishment_id, payment_id) REFERENCES payment (tenant_id, establishment_id, id)
);

CREATE INDEX ix_opening_balance_establishment ON opening_balance (tenant_id, establishment_id);
-- the foreign key, when installments are deleted
CREATE INDEX ix_opening_balance_installment ON opening_balance (tenant_id, installment_id);

-- Insert only: one row per change, so that the first amount stays (AC-13). Who = created_by. It goes away with its
-- balance, only when an enrollment made by mistake is cancelled (AC-17).
CREATE TABLE opening_balance_change (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    opening_balance_id  UUID          NOT NULL,
    kind_before         VARCHAR(10)
        CONSTRAINT ck_opening_balance_change_before CHECK (kind_before IN ('OWED', 'PAID_AHEAD')),
    amount_before       NUMERIC(12,3) CONSTRAINT ck_opening_balance_change_amount_before CHECK (amount_before > 0),
    -- NULL = removed
    kind_after          VARCHAR(10)
        CONSTRAINT ck_opening_balance_change_after CHECK (kind_after IN ('OWED', 'PAID_AHEAD')),
    amount_after        NUMERIC(12,3) CONSTRAINT ck_opening_balance_change_amount_after CHECK (amount_after > 0),
    source              VARCHAR(10)   NOT NULL
        CONSTRAINT ck_opening_balance_change_source CHECK (source IN ('MANUAL', 'EXCEL')),
    changed_at          TIMESTAMPTZ   NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT ck_opening_balance_change_pairs CHECK ((kind_before IS NULL) = (amount_before IS NULL)
        AND (kind_after IS NULL) = (amount_after IS NULL) AND num_nonnulls(kind_before, kind_after) > 0),
    CONSTRAINT fk_opening_balance_change_balance
        FOREIGN KEY (tenant_id, opening_balance_id) REFERENCES opening_balance (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_opening_balance_change_balance ON opening_balance_change (tenant_id, opening_balance_id);

-- The function behind payment_complete and payment_means_complete: a received payment has its receipt, money paid
-- before MySchool has none (AC-11).
CREATE OR REPLACE FUNCTION finance_guard_payment() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
DECLARE
    v_payment UUID;
    v_total   NUMERIC(12,3);
    v_origin  VARCHAR(10);
    v_sum     NUMERIC;
    v_means   INT;
BEGIN
    IF TG_TABLE_NAME = 'payment' THEN
        v_payment := NEW.id;
    ELSE
        v_payment := NEW.payment_id;
    END IF;
    SELECT p.total, p.origin INTO v_total, v_origin
      FROM payment p WHERE p.tenant_id = NEW.tenant_id AND p.id = v_payment;
    SELECT COALESCE(sum(m.amount), 0), count(*) INTO v_sum, v_means
      FROM payment_means m WHERE m.tenant_id = NEW.tenant_id AND m.payment_id = v_payment;
    IF v_sum <> v_total OR v_means NOT BETWEEN 1 AND 20 THEN
        RAISE EXCEPTION 'payment violates constraint "ck_payment_means_total"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_means_total', TABLE = 'payment';
    END IF;
    IF (v_origin = 'RECEIVED') <> EXISTS (SELECT 1 FROM receipt r
                                           WHERE r.tenant_id = NEW.tenant_id AND r.payment_id = v_payment) THEN
        RAISE EXCEPTION 'payment violates constraint "ck_payment_receipt"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_receipt', TABLE = 'payment';
    END IF;
    RETURN NULL;
END
$$;

REVOKE UPDATE, DELETE, TRUNCATE ON opening_balance_change FROM ${app_role};

-- RLS (ADR-0009)
ALTER TABLE opening_balance ENABLE ROW LEVEL SECURITY;
ALTER TABLE opening_balance FORCE ROW LEVEL SECURITY;
ALTER TABLE opening_balance_change ENABLE ROW LEVEL SECURITY;
ALTER TABLE opening_balance_change FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON opening_balance
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON opening_balance_change
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

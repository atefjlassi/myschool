-- F-105 (module finance): receipts, numbered without gap per establishment and school year (ADR-0005, ADR-0019).
-- Tenant-owned, RLS (ADR-0009), composite tenant foreign keys (ADR-0014).
-- PII: receipt.content and receipt.added_names hold the names of the payer and of minors. Never logged.

-- AC-42: its row is locked last and until the commit; a rollback gives the number back.
CREATE TABLE receipt_counter (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    academic_year_id    UUID          NOT NULL,
    last_number         INTEGER       NOT NULL CONSTRAINT ck_receipt_counter_number CHECK (last_number > 0),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_counter_year UNIQUE (tenant_id, establishment_id, academic_year_id),
    CONSTRAINT fk_receipt_counter_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

-- The paper given for one payment: a frozen copy (AC-48).
CREATE TABLE receipt (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    payment_id          UUID          NOT NULL,
    academic_year_id    UUID          NOT NULL,
    year_label          VARCHAR(9)    NOT NULL,
    number              INTEGER       NOT NULL CONSTRAINT ck_receipt_number CHECK (number > 0),
    content             JSONB         NOT NULL,
    -- shape of `content`: ReceiptContent
    content_version     SMALLINT      NOT NULL CONSTRAINT ck_receipt_content_version CHECK (content_version > 0),
    -- AC-52: names missing in `content` and found later; written once per name
    added_names         JSONB,
    -- AC-49: the first PDF is the original
    first_opened_at     TIMESTAMPTZ,
    first_opened_by     UUID,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_payment UNIQUE (tenant_id, payment_id),
    CONSTRAINT uq_receipt_number UNIQUE (tenant_id, establishment_id, academic_year_id, number),
    CONSTRAINT ck_receipt_opened CHECK ((first_opened_at IS NULL) = (first_opened_by IS NULL)),
    CONSTRAINT fk_receipt_payment
        FOREIGN KEY (tenant_id, establishment_id, payment_id) REFERENCES payment (tenant_id, establishment_id, id),
    -- 409 academicYear.inUse
    CONSTRAINT fk_receipt_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

-- search by number, in any year
CREATE INDEX ix_receipt_number ON receipt (tenant_id, establishment_id, number);

-- AC-3, AC-41, checked at commit: the total is the sum of 1 to 20 means, and there is one receipt. The other sums are
-- in V202612232110.
CREATE FUNCTION finance_guard_payment() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
DECLARE
    v_payment UUID;
    v_total   NUMERIC(12,3);
    v_sum     NUMERIC;
    v_means   INT;
BEGIN
    IF TG_TABLE_NAME = 'payment' THEN
        v_payment := NEW.id;
    ELSE
        v_payment := NEW.payment_id;
    END IF;
    SELECT p.total INTO v_total FROM payment p WHERE p.tenant_id = NEW.tenant_id AND p.id = v_payment;
    SELECT COALESCE(sum(m.amount), 0), count(*) INTO v_sum, v_means
      FROM payment_means m WHERE m.tenant_id = NEW.tenant_id AND m.payment_id = v_payment;
    IF v_sum <> v_total OR v_means NOT BETWEEN 1 AND 20 THEN
        RAISE EXCEPTION 'payment violates constraint "ck_payment_means_total"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_means_total', TABLE = 'payment';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM receipt r WHERE r.tenant_id = NEW.tenant_id AND r.payment_id = v_payment) THEN
        RAISE EXCEPTION 'payment violates constraint "ck_payment_receipt"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_receipt', TABLE = 'payment';
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER payment_complete
    AFTER INSERT ON payment
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION finance_guard_payment();

CREATE CONSTRAINT TRIGGER payment_means_complete
    AFTER INSERT ON payment_means
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION finance_guard_payment();

-- AC-37: nothing is edited or deleted. The default privileges gave the app role UPDATE and DELETE.
REVOKE UPDATE, DELETE, TRUNCATE ON receipt_counter, receipt
    FROM ${app_role};
GRANT UPDATE (last_number, updated_at, updated_by, version)
    ON receipt_counter TO ${app_role};
GRANT UPDATE (added_names, first_opened_at, first_opened_by, updated_at, updated_by, version)
    ON receipt TO ${app_role};

-- RLS (ADR-0009)
ALTER TABLE receipt_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt_counter FORCE ROW LEVEL SECURITY;
ALTER TABLE receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON receipt_counter
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON receipt
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

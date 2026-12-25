-- F-105 (module finance): what families pay, and which installment each means pays (ADR-0019). Tenant-owned, RLS
-- (ADR-0009), composite tenant foreign keys (ADR-0014). `..._on` columns are days in Africa/Tunis, written by the
-- service. PII: names of the payer, holder, cheque number, reasons (free text), link between a minor and an amount.
-- Never logged, never in an audit row (AC-59).

-- What one family gives one establishment in one visit.
CREATE TABLE payment (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    family_id           UUID          NOT NULL,
    -- NULL once the guardian is removed: the names stay (AC-6)
    payer_guardian_id   UUID,
    payer_last_name_fr  VARCHAR(100),
    payer_first_name_fr VARCHAR(100),
    payer_last_name_ar  VARCHAR(100),
    payer_first_name_ar VARCHAR(100),
    payment_date        DATE          NOT NULL,
    total               NUMERIC(12,3) NOT NULL CONSTRAINT ck_payment_total CHECK (total > 0),
    recorded_at         TIMESTAMPTZ   NOT NULL,
    recorded_on         DATE          NOT NULL,
    recorded_by         UUID          NOT NULL,
    -- AC-13; request_hash = SHA-256 of the request without the confirmation
    idempotency_key     UUID          NOT NULL,
    request_hash        VARCHAR(64)   NOT NULL,
    cancelled_at        TIMESTAMPTZ,
    cancelled_on        DATE,
    cancelled_by        UUID,
    cancel_reason       VARCHAR(200)  CONSTRAINT ck_payment_cancel_reason CHECK (btrim(cancel_reason) <> ''),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_payment_idempotency_key UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT uq_payment_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uq_payment_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    CONSTRAINT ck_payment_date CHECK (payment_date <= recorded_on),
    CONSTRAINT ck_payment_payer_fr CHECK ((payer_last_name_fr IS NULL) = (payer_first_name_fr IS NULL)),
    CONSTRAINT ck_payment_payer_ar CHECK ((payer_last_name_ar IS NULL) = (payer_first_name_ar IS NULL)),
    CONSTRAINT ck_payment_payer CHECK (payer_last_name_fr IS NOT NULL OR payer_last_name_ar IS NOT NULL),
    CONSTRAINT ck_payment_cancelled
        CHECK (num_nonnulls(cancelled_at, cancelled_on, cancelled_by, cancel_reason) IN (0, 4)),
    CONSTRAINT fk_payment_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    -- AC-36: 409 family.inUse
    CONSTRAINT fk_payment_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id),
    CONSTRAINT fk_payment_payer
        FOREIGN KEY (tenant_id, payer_guardian_id) REFERENCES guardian (tenant_id, id)
            ON DELETE SET NULL (payer_guardian_id)
);

CREATE INDEX ix_payment_recorded_on ON payment (tenant_id, establishment_id, recorded_on);
CREATE INDEX ix_payment_cancelled_on ON payment (tenant_id, establishment_id, cancelled_on)
    WHERE cancelled_on IS NOT NULL;
CREATE INDEX ix_payment_date ON payment (tenant_id, establishment_id, payment_date);
CREATE INDEX ix_payment_family ON payment (tenant_id, family_id, establishment_id);
CREATE INDEX ix_payment_payer ON payment (tenant_id, payer_guardian_id) WHERE payer_guardian_id IS NOT NULL;

-- One part of a payment: cash, one cheque, one traite, one transfer (AC-3..AC-5).
CREATE TABLE payment_means (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    payment_id          UUID          NOT NULL,
    line_no             SMALLINT      NOT NULL CONSTRAINT ck_payment_means_line_no CHECK (line_no BETWEEN 1 AND 20),
    method              VARCHAR(20)   NOT NULL
        CONSTRAINT ck_payment_means_method CHECK (method IN ('CASH', 'CHEQUE', 'BILL_OF_EXCHANGE', 'TRANSFER')),
    amount              NUMERIC(12,3) NOT NULL CONSTRAINT ck_payment_means_amount CHECK (amount > 0),
    bank                VARCHAR(100)  CONSTRAINT ck_payment_means_bank CHECK (btrim(bank) <> ''),
    -- of the cheque or traite, or the reference of the transfer
    number              VARCHAR(50)   CONSTRAINT ck_payment_means_number CHECK (btrim(number) <> ''),
    means_date          DATE,
    holder_name         VARCHAR(200)  CONSTRAINT ck_payment_means_holder CHECK (btrim(holder_name) <> ''),
    -- cheque and traite only
    status              VARCHAR(10)
        CONSTRAINT ck_payment_means_status CHECK (status IN ('RECEIVED', 'CLEARED', 'REJECTED', 'RETURNED')),
    status_date         DATE,
    status_changed_at   TIMESTAMPTZ,
    rejection_reason    VARCHAR(20)
        CONSTRAINT ck_payment_means_rejection_reason CHECK (rejection_reason IN
            ('NOT_ENOUGH_MONEY', 'ACCOUNT_CLOSED', 'PAYMENT_STOPPED', 'FORM_OR_SIGNATURE', 'OVER_LIMIT', 'OTHER')),
    return_reason       VARCHAR(200)  CONSTRAINT ck_payment_means_return_reason CHECK (btrim(return_reason) <> ''),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_payment_means_line UNIQUE (tenant_id, payment_id, line_no),
    CONSTRAINT uq_payment_means_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uq_payment_means_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    CONSTRAINT ck_payment_means_fields CHECK (CASE method
        WHEN 'CASH' THEN num_nonnulls(bank, number, means_date, holder_name) = 0
        WHEN 'CHEQUE' THEN num_nonnulls(bank, number, means_date) = 3
        WHEN 'BILL_OF_EXCHANGE' THEN means_date IS NOT NULL
        ELSE num_nonnulls(number, means_date) = 2 END),
    CONSTRAINT ck_payment_means_has_status
        CHECK ((status IS NOT NULL) = (method IN ('CHEQUE', 'BILL_OF_EXCHANGE'))),
    CONSTRAINT ck_payment_means_status_date
        CHECK ((status_date IS NOT NULL) = COALESCE(status <> 'RECEIVED', false)),
    CONSTRAINT ck_payment_means_rejected
        CHECK ((rejection_reason IS NOT NULL) = COALESCE(status = 'REJECTED', false)),
    CONSTRAINT ck_payment_means_returned
        CHECK ((return_reason IS NOT NULL) = COALESCE(status = 'RETURNED', false)),
    CONSTRAINT fk_payment_means_payment
        FOREIGN KEY (tenant_id, establishment_id, payment_id) REFERENCES payment (tenant_id, establishment_id, id)
);

-- AC-3
CREATE UNIQUE INDEX uq_payment_means_cash ON payment_means (tenant_id, payment_id) WHERE method = 'CASH';
-- AC-14: the same cheque twice
CREATE INDEX ix_payment_means_number ON payment_means (tenant_id, establishment_id, lower(bank), lower(number))
    WHERE method IN ('CHEQUE', 'BILL_OF_EXCHANGE');
-- F-106: calendar of the cheques and traites to cash
CREATE INDEX ix_payment_means_to_cash ON payment_means (tenant_id, establishment_id, means_date)
    WHERE status = 'RECEIVED';

-- Insert only: one row per change of status, so that a status put back keeps its history. Who = created_by.
CREATE TABLE payment_means_status (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    payment_means_id    UUID          NOT NULL,
    from_status         VARCHAR(10)   NOT NULL
        CONSTRAINT ck_payment_means_status_from CHECK (from_status IN ('RECEIVED', 'CLEARED', 'REJECTED', 'RETURNED')),
    to_status           VARCHAR(10)   NOT NULL
        CONSTRAINT ck_payment_means_status_to CHECK (to_status IN ('RECEIVED', 'CLEARED', 'REJECTED', 'RETURNED')),
    effective_date      DATE          NOT NULL,
    -- the lines it stopped have the same released_at: a status put back finds them again (AC-22)
    changed_at          TIMESTAMPTZ   NOT NULL,
    rejection_reason    VARCHAR(20)
        CONSTRAINT ck_payment_means_status_rejection CHECK (rejection_reason IN
            ('NOT_ENOUGH_MONEY', 'ACCOUNT_CLOSED', 'PAYMENT_STOPPED', 'FORM_OR_SIGNATURE', 'OVER_LIMIT', 'OTHER')),
    return_reason       VARCHAR(200)  CONSTRAINT ck_payment_means_status_return CHECK (btrim(return_reason) <> ''),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT ck_payment_means_status_change CHECK (from_status <> to_status),
    CONSTRAINT ck_payment_means_status_rejected CHECK ((rejection_reason IS NOT NULL) = (to_status = 'REJECTED')),
    CONSTRAINT ck_payment_means_status_returned CHECK ((return_reason IS NOT NULL) = (to_status = 'RETURNED')),
    CONSTRAINT fk_payment_means_status_means
        FOREIGN KEY (tenant_id, payment_means_id) REFERENCES payment_means (tenant_id, id)
);

CREATE INDEX ix_payment_means_status_means ON payment_means_status (tenant_id, payment_means_id);

-- AC-25: the lines of one click, so that one click is undone (AC-26). Who = created_by.
CREATE TABLE credit_use (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    family_id           UUID          NOT NULL,
    idempotency_key     UUID          NOT NULL,
    -- same key, other content: 409 payment.keyReused
    request_hash        VARCHAR(64)   NOT NULL,
    recorded_at         TIMESTAMPTZ   NOT NULL,
    undone_at           TIMESTAMPTZ,
    undone_by           UUID,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_credit_use_idempotency_key UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT uq_credit_use_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    CONSTRAINT ck_credit_use_undone CHECK ((undone_at IS NULL) = (undone_by IS NULL)),
    CONSTRAINT fk_credit_use_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    CONSTRAINT fk_credit_use_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id)
);

CREATE INDEX ix_credit_use_family ON credit_use (tenant_id, family_id, establishment_id);

-- Which part of a means pays which installment. The amount never changes: taking money away releases the line; for a
-- part, a new line holds the rest. Live = released_at IS NULL. Written by AllocationStore (plain SQL).
CREATE TABLE payment_allocation (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    payment_means_id    UUID          NOT NULL,
    -- NULL once the installment is deleted with its enrollment (AC-34): the copies below stay
    installment_id      UUID,
    amount              NUMERIC(12,3) NOT NULL CONSTRAINT ck_payment_allocation_amount CHECK (amount > 0),
    origin              VARCHAR(10)   NOT NULL
        CONSTRAINT ck_payment_allocation_origin CHECK (origin IN ('PAYMENT', 'CREDIT')),
    credit_use_id       UUID,
    released_at         TIMESTAMPTZ,
    released_by         UUID,
    release_reason      VARCHAR(30)
        CONSTRAINT ck_payment_allocation_release_reason CHECK (release_reason IN
            ('CREDIT_USE_UNDONE', 'MEANS_REJECTED', 'MEANS_RETURNED', 'PAYMENT_CANCELLED', 'INSTALLMENT_RELEASED',
             'INSTALLMENT_CORRECTED')),
    -- the released line whose rest this one holds
    replaces_id         UUID,
    -- copies of the installment. No foreign key: the student can be deleted after a cancelled payment
    student_id          UUID          NOT NULL,
    fee_name_fr         VARCHAR(100)  NOT NULL,
    fee_name_ar         VARCHAR(100),
    period_key          VARCHAR(7)    NOT NULL,
    due_date            DATE          NOT NULL,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_payment_allocation_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT fk_payment_allocation_replaces
        FOREIGN KEY (tenant_id, replaces_id) REFERENCES payment_allocation (tenant_id, id),
    CONSTRAINT ck_payment_allocation_credit_use CHECK ((credit_use_id IS NOT NULL) = (origin = 'CREDIT')),
    CONSTRAINT ck_payment_allocation_released
        CHECK (num_nonnulls(released_at, released_by, release_reason) IN (0, 3)),
    -- a live amount is always on an installment, so that installment cannot be deleted
    CONSTRAINT ck_payment_allocation_live CHECK (installment_id IS NOT NULL OR released_at IS NOT NULL),
    -- AC-1: means and installment of the same establishment
    CONSTRAINT fk_payment_allocation_means
        FOREIGN KEY (tenant_id, establishment_id, payment_means_id)
            REFERENCES payment_means (tenant_id, establishment_id, id),
    CONSTRAINT fk_payment_allocation_installment
        FOREIGN KEY (tenant_id, establishment_id, installment_id)
            REFERENCES installment (tenant_id, establishment_id, id) ON DELETE SET NULL (installment_id),
    CONSTRAINT fk_payment_allocation_credit_use
        FOREIGN KEY (tenant_id, establishment_id, credit_use_id)
            REFERENCES credit_use (tenant_id, establishment_id, id)
);

CREATE INDEX ix_payment_allocation_live_installment ON payment_allocation (tenant_id, installment_id)
    WHERE released_at IS NULL;
CREATE INDEX ix_payment_allocation_live_means ON payment_allocation (tenant_id, payment_means_id)
    WHERE released_at IS NULL;
-- history of a payment; and the foreign key, when installments are deleted
CREATE INDEX ix_payment_allocation_means ON payment_allocation (tenant_id, payment_means_id);
CREATE INDEX ix_payment_allocation_installment ON payment_allocation (tenant_id, installment_id);
CREATE INDEX ix_payment_allocation_credit_use ON payment_allocation (tenant_id, credit_use_id)
    WHERE credit_use_id IS NOT NULL;
-- search of the payments by student
CREATE INDEX ix_payment_allocation_student ON payment_allocation (tenant_id, establishment_id, student_id);

-- AC-27: credit given back. Who = created_by.
CREATE TABLE refund (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    family_id           UUID          NOT NULL,
    amount              NUMERIC(12,3) NOT NULL CONSTRAINT ck_refund_amount CHECK (amount > 0),
    method              VARCHAR(20)   NOT NULL
        CONSTRAINT ck_refund_method CHECK (method IN ('CASH', 'CHEQUE', 'TRANSFER')),
    refund_date         DATE          NOT NULL,
    recorded_at         TIMESTAMPTZ   NOT NULL,
    recorded_on         DATE          NOT NULL,
    reason              VARCHAR(200)  NOT NULL CONSTRAINT ck_refund_reason CHECK (btrim(reason) <> ''),
    idempotency_key     UUID          NOT NULL,
    request_hash        VARCHAR(64)   NOT NULL,
    cancelled_at        TIMESTAMPTZ,
    cancelled_on        DATE,
    cancelled_by        UUID,
    cancel_reason       VARCHAR(200)  CONSTRAINT ck_refund_cancel_reason CHECK (btrim(cancel_reason) <> ''),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_refund_idempotency_key UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT uq_refund_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id),
    CONSTRAINT ck_refund_date CHECK (refund_date <= recorded_on),
    CONSTRAINT ck_refund_cancelled
        CHECK (num_nonnulls(cancelled_at, cancelled_on, cancelled_by, cancel_reason) IN (0, 4)),
    CONSTRAINT fk_refund_establishment
        FOREIGN KEY (tenant_id, establishment_id) REFERENCES establishment (tenant_id, id),
    CONSTRAINT fk_refund_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id)
);

CREATE INDEX ix_refund_family ON refund (tenant_id, family_id, establishment_id);
CREATE INDEX ix_refund_recorded_on ON refund (tenant_id, establishment_id, recorded_on);
CREATE INDEX ix_refund_cancelled_on ON refund (tenant_id, establishment_id, cancelled_on)
    WHERE cancelled_on IS NOT NULL;

-- Which means the refunded money came from.
CREATE TABLE refund_line (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    establishment_id    UUID          NOT NULL,
    refund_id           UUID          NOT NULL,
    payment_means_id    UUID          NOT NULL,
    amount              NUMERIC(12,3) NOT NULL CONSTRAINT ck_refund_line_amount CHECK (amount > 0),
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by          UUID,
    version             BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_refund_line_means UNIQUE (tenant_id, refund_id, payment_means_id),
    CONSTRAINT fk_refund_line_refund
        FOREIGN KEY (tenant_id, establishment_id, refund_id) REFERENCES refund (tenant_id, establishment_id, id),
    CONSTRAINT fk_refund_line_means
        FOREIGN KEY (tenant_id, establishment_id, payment_means_id)
            REFERENCES payment_means (tenant_id, establishment_id, id)
);

CREATE INDEX ix_refund_line_means ON refund_line (tenant_id, payment_means_id);

-- What is always true (ADR-0019 point 4), checked at commit. The service checks first: these stop a bug, a user never
-- sees them (SQLSTATE 23514 -> 500 server.error). SECURITY INVOKER: under RLS a function sees the current tenant's
-- rows, which are the rows it checks. The row is locked before the sum, so that two transactions that forget the
-- locks of the service are stopped too.

-- Live lines <= amount of the installment; 0 if it is cancelled.
CREATE FUNCTION finance_check_installment(p_tenant UUID, p_installment UUID) RETURNS void
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
DECLARE
    v_limit NUMERIC(12,3);
    v_live  NUMERIC;
BEGIN
    SELECT CASE WHEN i.status = 'ACTIVE' THEN i.amount ELSE 0 END INTO v_limit
      FROM installment i WHERE i.tenant_id = p_tenant AND i.id = p_installment FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN; -- deleted since: a live line would have refused it (ck_payment_allocation_live)
    END IF;
    SELECT COALESCE(sum(a.amount), 0) INTO v_live
      FROM payment_allocation a
     WHERE a.tenant_id = p_tenant AND a.installment_id = p_installment AND a.released_at IS NULL;
    IF v_live > v_limit THEN
        RAISE EXCEPTION 'installment violates constraint "ck_installment_live_amount"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_installment_live_amount', TABLE = 'installment';
    END IF;
END
$$;

-- Live lines + refunds <= amount of the means; 0 if rejected, returned, or its payment is cancelled.
CREATE FUNCTION finance_check_means(p_tenant UUID, p_means UUID) RETURNS void
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
DECLARE
    v_limit NUMERIC(12,3);
    v_used  NUMERIC;
BEGIN
    SELECT CASE WHEN COALESCE(m.status IN ('REJECTED', 'RETURNED'), false)
                     OR EXISTS (SELECT 1 FROM payment p WHERE p.tenant_id = m.tenant_id AND p.id = m.payment_id
                                   AND p.cancelled_at IS NOT NULL)
                THEN 0 ELSE m.amount END INTO v_limit
      FROM payment_means m WHERE m.tenant_id = p_tenant AND m.id = p_means FOR NO KEY UPDATE OF m;
    SELECT COALESCE((SELECT sum(a.amount) FROM payment_allocation a
                      WHERE a.tenant_id = p_tenant AND a.payment_means_id = p_means AND a.released_at IS NULL), 0)
         + COALESCE((SELECT sum(l.amount) FROM refund_line l
                       JOIN refund r ON r.tenant_id = l.tenant_id AND r.id = l.refund_id
                      WHERE l.tenant_id = p_tenant AND l.payment_means_id = p_means AND r.cancelled_at IS NULL), 0)
      INTO v_used;
    IF v_used > v_limit THEN
        RAISE EXCEPTION 'payment_means violates constraint "ck_payment_means_used"'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'ck_payment_means_used', TABLE = 'payment_means';
    END IF;
END
$$;

CREATE FUNCTION finance_guard_allocation() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
BEGIN
    PERFORM finance_check_installment(NEW.tenant_id, NEW.installment_id);
    PERFORM finance_check_means(NEW.tenant_id, NEW.payment_means_id);
    RETURN NULL;
END
$$;

CREATE FUNCTION finance_guard_installment() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
BEGIN
    PERFORM finance_check_installment(NEW.tenant_id, NEW.id);
    RETURN NULL;
END
$$;

CREATE FUNCTION finance_guard_means() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
BEGIN
    PERFORM finance_check_means(NEW.tenant_id, NEW.id);
    RETURN NULL;
END
$$;

CREATE FUNCTION finance_guard_refund_line() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
BEGIN
    PERFORM finance_check_means(NEW.tenant_id, NEW.payment_means_id);
    RETURN NULL;
END
$$;

CREATE FUNCTION finance_guard_payment_cancelled() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER AS
$$
BEGIN
    PERFORM finance_check_means(m.tenant_id, m.id)
       FROM payment_means m WHERE m.tenant_id = NEW.tenant_id AND m.payment_id = NEW.id;
    RETURN NULL;
END
$$;

-- Only what can break a sum: a new or revived line, an amount that goes down, a status that kills.
CREATE CONSTRAINT TRIGGER payment_allocation_sums
    AFTER INSERT OR UPDATE ON payment_allocation
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.released_at IS NULL)
    EXECUTE FUNCTION finance_guard_allocation();

CREATE CONSTRAINT TRIGGER installment_live_amount
    AFTER UPDATE OF amount, status ON installment
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.amount < OLD.amount OR (NEW.status = 'CANCELLED' AND OLD.status <> 'CANCELLED'))
    EXECUTE FUNCTION finance_guard_installment();

CREATE CONSTRAINT TRIGGER payment_means_dead
    AFTER UPDATE OF status ON payment_means
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.status IN ('REJECTED', 'RETURNED') AND OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION finance_guard_means();

CREATE CONSTRAINT TRIGGER payment_cancelled
    AFTER UPDATE OF cancelled_at ON payment
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.cancelled_at IS NOT NULL AND OLD.cancelled_at IS NULL)
    EXECUTE FUNCTION finance_guard_payment_cancelled();

CREATE CONSTRAINT TRIGGER refund_line_sums
    AFTER INSERT ON refund_line
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION finance_guard_refund_line();

-- AC-37: nothing is edited or deleted. The default privileges gave the app role UPDATE and DELETE.
REVOKE UPDATE, DELETE, TRUNCATE ON payment, payment_means, payment_means_status, credit_use, payment_allocation, refund, refund_line
    FROM ${app_role};
GRANT UPDATE (cancelled_at, cancelled_on, cancelled_by, cancel_reason, updated_at, updated_by, version)
    ON payment TO ${app_role};
GRANT UPDATE (status, status_date, status_changed_at, rejection_reason, return_reason, updated_at, updated_by, version)
    ON payment_means TO ${app_role};
GRANT UPDATE (undone_at, undone_by, updated_at, updated_by, version)
    ON credit_use TO ${app_role};
GRANT UPDATE (released_at, released_by, release_reason, updated_at, updated_by, version)
    ON payment_allocation TO ${app_role};
GRANT UPDATE (cancelled_at, cancelled_on, cancelled_by, cancel_reason, updated_at, updated_by, version)
    ON refund TO ${app_role};

-- RLS (ADR-0009)
ALTER TABLE payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_means ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_means FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_means_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_means_status FORCE ROW LEVEL SECURITY;
ALTER TABLE credit_use ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_use FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_allocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocation FORCE ROW LEVEL SECURITY;
ALTER TABLE refund ENABLE ROW LEVEL SECURITY;
ALTER TABLE refund FORCE ROW LEVEL SECURITY;
ALTER TABLE refund_line ENABLE ROW LEVEL SECURITY;
ALTER TABLE refund_line FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON payment
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON payment_means
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON payment_means_status
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON credit_use
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON payment_allocation
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON refund
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON refund_line
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

-- F-104 part C (module finance): subscriptions, discounts of a student, corrections, "to verify". Tenant-owned,
-- RLS (ADR-0009), composite tenant foreign keys (ADR-0014). Months are stored as their first day.
-- PII: links to a minor or to the family of an employee; `reason` is free text. Never logged (AC-44).

ALTER TABLE student_fee_file
    ADD CONSTRAINT uq_student_fee_file_tenant_id UNIQUE (tenant_id, id);

-- AC-18. Overlaps (AC-19) are refused under the lock of the student row.
CREATE TABLE subscription (
    id                UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id         UUID        NOT NULL,
    student_id        UUID        NOT NULL,
    establishment_id  UUID        NOT NULL,
    academic_year_id  UUID        NOT NULL,
    school_service_id UUID        NOT NULL,
    from_month        DATE        NOT NULL
        CONSTRAINT ck_subscription_from_month CHECK (extract(day FROM from_month) = 1),
    -- last month; NULL = until the end of the year
    to_month          DATE        CONSTRAINT ck_subscription_to_month CHECK (extract(day FROM to_month) = 1),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_subscription_months CHECK (to_month >= from_month),
    CONSTRAINT fk_subscription_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_subscription_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    -- AC-23: 409 service.inUse
    CONSTRAINT fk_subscription_school_service
        FOREIGN KEY (tenant_id, school_service_id) REFERENCES school_service (tenant_id, id)
);

CREATE INDEX ix_subscription_student ON subscription (tenant_id, student_id, academic_year_id);
CREATE INDEX ix_subscription_service ON subscription (tenant_id, school_service_id, academic_year_id);

-- AC-27: the family of a staff member. Goes with its family.
CREATE TABLE staff_family (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    family_id        UUID        NOT NULL,
    from_month       DATE        NOT NULL
        CONSTRAINT ck_staff_family_from_month CHECK (extract(day FROM from_month) = 1),
    -- NULL = marked today
    to_month         DATE        CONSTRAINT ck_staff_family_to_month CHECK (extract(day FROM to_month) = 1),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_staff_family_months CHECK (to_month >= from_month),
    CONSTRAINT fk_staff_family_family
        FOREIGN KEY (tenant_id, family_id) REFERENCES family (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_staff_family_family ON staff_family (tenant_id, family_id);
-- 409 family.alreadyStaff
CREATE UNIQUE INDEX uq_staff_family_open ON staff_family (tenant_id, family_id) WHERE to_month IS NULL;

-- Why a student pays less: brother or sister and staff (value in the rules of the plan), or individual (AC-28).
CREATE TABLE student_discount (
    id                  UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID          NOT NULL,
    student_fee_file_id UUID          NOT NULL,
    academic_year_id    UUID          NOT NULL,
    type                VARCHAR(10)   NOT NULL
        CONSTRAINT ck_student_discount_type CHECK (type IN ('SIBLING', 'STAFF', 'INDIVIDUAL')),
    fee_id              UUID,
    rate                NUMERIC(5,2)  CONSTRAINT ck_student_discount_rate CHECK (rate BETWEEN 0 AND 100),
    amount              NUMERIC(12,3) CONSTRAINT ck_student_discount_amount CHECK (amount >= 0),
    from_month          DATE          NOT NULL
        CONSTRAINT ck_student_discount_from_month CHECK (extract(day FROM from_month) = 1),
    -- last month; the month before from_month = never applied
    to_month            DATE
        CONSTRAINT ck_student_discount_to_month CHECK (extract(day FROM to_month) = 1),
    reason              VARCHAR(200)  CONSTRAINT ck_student_discount_reason CHECK (btrim(reason) <> ''),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_student_discount_months CHECK (to_month >= from_month - INTERVAL '1 month'),
    CONSTRAINT ck_student_discount_individual CHECK (
        CASE WHEN type = 'INDIVIDUAL'
             THEN fee_id IS NOT NULL AND reason IS NOT NULL AND (rate IS NULL) <> (amount IS NULL)
             ELSE fee_id IS NULL AND reason IS NULL AND rate IS NULL AND amount IS NULL END),
    CONSTRAINT uq_student_discount_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT fk_student_discount_fee_file
        FOREIGN KEY (tenant_id, student_fee_file_id) REFERENCES student_fee_file (tenant_id, id),
    CONSTRAINT fk_student_discount_fee
        FOREIGN KEY (tenant_id, academic_year_id, fee_id) REFERENCES fee (tenant_id, academic_year_id, id)
);

CREATE INDEX ix_student_discount_fee_file ON student_discount (tenant_id, student_fee_file_id);
CREATE INDEX ix_student_discount_fee ON student_discount (tenant_id, fee_id) WHERE fee_id IS NOT NULL;
-- given once, with the fees (AC-26)
CREATE UNIQUE INDEX uq_student_discount_sibling
    ON student_discount (tenant_id, student_fee_file_id) WHERE type = 'SIBLING';

-- AC-40: insert only; who and when are the audit columns.
CREATE TABLE installment_correction (
    id               UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID          NOT NULL,
    installment_id   UUID          NOT NULL,
    amount_before    NUMERIC(12,3) NOT NULL,
    amount_after     NUMERIC(12,3) NOT NULL
        CONSTRAINT ck_installment_correction_after CHECK (amount_after >= 0),
    reason           VARCHAR(200)  NOT NULL
        CONSTRAINT ck_installment_correction_reason CHECK (btrim(reason) <> ''),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT fk_installment_correction_installment
        FOREIGN KEY (tenant_id, installment_id) REFERENCES installment (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_installment_correction_installment ON installment_correction (tenant_id, installment_id);

-- AC-30, rule 4: what OWNER or DIRECTOR has to decide: a discount, or amounts already due.
CREATE TABLE fee_review (
    id                  UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID        NOT NULL,
    student_id          UUID        NOT NULL,
    establishment_id    UUID        NOT NULL,
    academic_year_id    UUID        NOT NULL,
    type                VARCHAR(30) NOT NULL
        CONSTRAINT ck_fee_review_type CHECK (type IN
            ('SIBLING_LEFT', 'FAMILY_CHANGED', 'STAFF_MARK_ADDED', 'STAFF_MARK_REMOVED', 'DUE_AFTER_DEPARTURE',
             'DUE_AFTER_SUBSCRIPTION_END', 'DUE_AFTER_LEVEL_CHANGE')),
    status              VARCHAR(10) NOT NULL DEFAULT 'OPEN'
        CONSTRAINT ck_fee_review_status CHECK (status IN ('OPEN', 'KEPT', 'ENDED')),
    student_discount_id UUID,
    -- installments of this student and year, removed with them
    installment_ids     UUID[]      NOT NULL DEFAULT '{}',
    -- DUE_AFTER_LEVEL_CHANGE: the level whose price applies if it is decided so
    offered_level_id    UUID,
    event_date          DATE,
    decided_at          TIMESTAMPTZ,
    decided_by          UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT ck_fee_review_discount CHECK ((student_discount_id IS NOT NULL)
        = (type IN ('SIBLING_LEFT', 'FAMILY_CHANGED', 'STAFF_MARK_REMOVED'))),
    CONSTRAINT ck_fee_review_level CHECK ((offered_level_id IS NOT NULL) = (type = 'DUE_AFTER_LEVEL_CHANGE')),
    CONSTRAINT ck_fee_review_decided CHECK (status <> 'OPEN' OR decided_at IS NULL),
    CONSTRAINT fk_fee_review_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_fee_review_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    CONSTRAINT fk_fee_review_student_discount
        FOREIGN KEY (tenant_id, student_discount_id) REFERENCES student_discount (tenant_id, id),
    CONSTRAINT fk_fee_review_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id)
);

CREATE INDEX ix_fee_review_open ON fee_review (tenant_id, establishment_id, created_at) WHERE status = 'OPEN';
CREATE INDEX ix_fee_review_student ON fee_review (tenant_id, student_id, academic_year_id);
CREATE UNIQUE INDEX uq_fee_review_open_discount
    ON fee_review (tenant_id, student_discount_id, type) WHERE status = 'OPEN' AND student_discount_id IS NOT NULL;

ALTER TABLE subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_family ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_family FORCE ROW LEVEL SECURITY;
ALTER TABLE student_discount ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_discount FORCE ROW LEVEL SECURITY;
ALTER TABLE installment_correction ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment_correction FORCE ROW LEVEL SECURITY;
ALTER TABLE fee_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_review FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON subscription
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON staff_family
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON student_discount
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON installment_correction
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON fee_review
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

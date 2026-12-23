-- F-104 part B (module finance): what each student has to pay (ADR-0017). Tenant-owned, RLS (ADR-0009), composite
-- tenant foreign keys (ADR-0014). They reference the student and the school year, never the enrollment row.
-- PII: the link between a minor and an amount. Never logged; audit rows hold ids and codes only (AC-44).

-- One per student and school year, created with their first fees.
CREATE TABLE student_fee_file (
    id               UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID        NOT NULL,
    student_id       UUID        NOT NULL,
    -- where the fees were charged, not where the student's file is today (ADR-0014 1b (g), AC-35)
    establishment_id UUID        NOT NULL,
    academic_year_id UUID        NOT NULL,
    fee_plan_id      UUID        NOT NULL,
    -- periods that end before it are not charged (AC-12..AC-14)
    charged_from     DATE        NOT NULL,
    -- AC-25, AC-26: fixed when the fees are created; 1 = no sibling discount
    sibling_rank     SMALLINT    NOT NULL CONSTRAINT ck_student_fee_file_rank CHECK (sibling_rank >= 1),
    -- last day in the establishment; NULL = running
    ended_on         DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT uq_student_fee_file_year UNIQUE (tenant_id, student_id, academic_year_id),
    CONSTRAINT fk_student_fee_file_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_student_fee_file_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    CONSTRAINT fk_student_fee_file_fee_plan
        FOREIGN KEY (tenant_id, academic_year_id, fee_plan_id)
            REFERENCES fee_plan (tenant_id, academic_year_id, id)
);

CREATE INDEX ix_student_fee_file_plan ON student_fee_file (tenant_id, fee_plan_id);

-- One amount to pay: student x fee x period. Price, discount and due date are copied in (ADR-0017).
CREATE TABLE installment (
    id               UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID          NOT NULL,
    student_id       UUID          NOT NULL,
    establishment_id UUID          NOT NULL,
    academic_year_id UUID          NOT NULL,
    fee_id           UUID          NOT NULL,
    -- the level that was priced
    offered_level_id UUID          NOT NULL,
    period_key       VARCHAR(7)    NOT NULL,
    start_date       DATE          NOT NULL,
    end_date         DATE          NOT NULL,
    due_date         DATE          NOT NULL,
    list_amount      NUMERIC(12,3) NOT NULL CONSTRAINT ck_installment_list CHECK (list_amount >= 0),
    discount_type    VARCHAR(10)
        CONSTRAINT ck_installment_discount_type CHECK (discount_type IN ('SIBLING', 'STAFF', 'INDIVIDUAL')),
    -- the rate used, when the discount is a rate
    discount_rate    NUMERIC(5,2),
    discount_amount  NUMERIC(12,3) NOT NULL DEFAULT 0,
    amount           NUMERIC(12,3) NOT NULL CONSTRAINT ck_installment_amount CHECK (amount >= 0),
    -- the amount was typed by hand (AC-40): price and level changes leave it alone
    corrected        BOOLEAN       NOT NULL DEFAULT false,
    status           VARCHAR(10)   NOT NULL DEFAULT 'ACTIVE'
        CONSTRAINT ck_installment_status CHECK (status IN ('ACTIVE', 'CANCELLED')),
    cancel_reason    VARCHAR(20)
        CONSTRAINT ck_installment_cancel_reason CHECK (cancel_reason IN
            ('DEPARTURE', 'FIRST_MONTH', 'NO_PRICE', 'FEE_STOPPED', 'SUBSCRIPTION_ENDED', 'REVIEW')),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT        NOT NULL DEFAULT 0,
    -- never charged twice (AC-7), whatever runs at the same time
    CONSTRAINT uq_installment_period UNIQUE (tenant_id, student_id, fee_id, period_key),
    CONSTRAINT uq_installment_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT ck_installment_dates CHECK (end_date >= start_date),
    CONSTRAINT ck_installment_discount CHECK (discount_amount BETWEEN 0 AND list_amount
        AND (discount_type IS NOT NULL OR discount_amount = 0)),
    CONSTRAINT ck_installment_sum CHECK (corrected OR amount = list_amount - discount_amount),
    CONSTRAINT ck_installment_cancelled CHECK ((status = 'CANCELLED') = (cancel_reason IS NOT NULL)),
    CONSTRAINT fk_installment_student
        FOREIGN KEY (tenant_id, student_id) REFERENCES student (tenant_id, id),
    CONSTRAINT fk_installment_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id),
    CONSTRAINT fk_installment_fee
        FOREIGN KEY (tenant_id, academic_year_id, fee_id) REFERENCES fee (tenant_id, academic_year_id, id),
    CONSTRAINT fk_installment_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id)
);

CREATE INDEX ix_installment_student_year ON installment (tenant_id, student_id, academic_year_id);
CREATE INDEX ix_installment_fee ON installment (tenant_id, fee_id);
-- F-106: what is due in an establishment
CREATE INDEX ix_installment_due ON installment (tenant_id, establishment_id, academic_year_id, status, due_date);

ALTER TABLE student_fee_file ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_fee_file FORCE ROW LEVEL SECURITY;
ALTER TABLE installment ENABLE ROW LEVEL SECURITY;
ALTER TABLE installment FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON student_fee_file
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON installment
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

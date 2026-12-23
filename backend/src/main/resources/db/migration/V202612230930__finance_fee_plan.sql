-- F-104 part A (module finance): prices of an establishment for a school year. Tenant-owned, RLS (ADR-0009),
-- composite tenant foreign keys (ADR-0014). Months are stored as their first day. No personal data.

CREATE TABLE fee_plan (
    id                  UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id           UUID        NOT NULL,
    establishment_id    UUID        NOT NULL,
    academic_year_id    UUID        NOT NULL,
    status              VARCHAR(10) NOT NULL DEFAULT 'DRAFT'
        CONSTRAINT ck_fee_plan_status CHECK (status IN ('DRAFT', 'ACTIVE')),
    -- AC-5: nothing is charged for periods before it
    billing_start_month DATE        NOT NULL
        CONSTRAINT ck_fee_plan_billing_start CHECK (extract(day FROM billing_start_month) = 1),
    due_day             SMALLINT    NOT NULL CONSTRAINT ck_fee_plan_due_day CHECK (due_day BETWEEN 1 AND 28),
    activated_at        TIMESTAMPTZ,
    activated_by        UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by          UUID,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by          UUID,
    -- bumped by every change of its fees, prices and rules
    version             BIGINT      NOT NULL DEFAULT 0,
    -- AC-1: one plan per establishment and year (race backstop, 409 feePlan.alreadyExists)
    CONSTRAINT uq_fee_plan_year UNIQUE (tenant_id, establishment_id, academic_year_id),
    CONSTRAINT uq_fee_plan_tenant_year_id UNIQUE (tenant_id, academic_year_id, id),
    CONSTRAINT ck_fee_plan_activated CHECK ((status = 'ACTIVE') = (activated_at IS NOT NULL)),
    CONSTRAINT fk_fee_plan_academic_year
        FOREIGN KEY (tenant_id, establishment_id, academic_year_id)
            REFERENCES academic_year (tenant_id, establishment_id, id)
);

CREATE TABLE fee (
    id                UUID         PRIMARY KEY DEFAULT uuidv7(),
    tenant_id         UUID         NOT NULL,
    fee_plan_id       UUID         NOT NULL,
    academic_year_id  UUID         NOT NULL,
    kind              VARCHAR(12)  NOT NULL
        CONSTRAINT ck_fee_kind CHECK (kind IN ('TUITION', 'REGISTRATION', 'SERVICE', 'OTHER')),
    school_service_id UUID,
    name_fr           VARCHAR(100) NOT NULL CONSTRAINT ck_fee_name_fr CHECK (btrim(name_fr) <> ''),
    name_ar           VARCHAR(100),
    rhythm            VARCHAR(5)   NOT NULL CONSTRAINT ck_fee_rhythm CHECK (rhythm IN ('ONCE', 'TERM', 'MONTH')),
    sibling_discount  BOOLEAN      NOT NULL DEFAULT false,
    staff_discount    BOOLEAN      NOT NULL DEFAULT false,
    stopped_from      DATE         CONSTRAINT ck_fee_stopped_from CHECK (extract(day FROM stopped_from) = 1),
    sort_order        INT          NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by        UUID,
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by        UUID,
    version           BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_fee_service CHECK ((kind = 'SERVICE') = (school_service_id IS NOT NULL)),
    CONSTRAINT uq_fee_tenant_id UNIQUE (tenant_id, id),
    CONSTRAINT uq_fee_tenant_year_id UNIQUE (tenant_id, academic_year_id, id),
    -- 409 fee.duplicateService
    CONSTRAINT uq_fee_plan_service UNIQUE (tenant_id, fee_plan_id, school_service_id),
    CONSTRAINT fk_fee_fee_plan
        FOREIGN KEY (tenant_id, academic_year_id, fee_plan_id)
            REFERENCES fee_plan (tenant_id, academic_year_id, id),
    -- AC-23: 409 service.inUse
    CONSTRAINT fk_fee_school_service
        FOREIGN KEY (tenant_id, school_service_id) REFERENCES school_service (tenant_id, id)
);

CREATE INDEX ix_fee_fee_plan ON fee (tenant_id, fee_plan_id, sort_order);
CREATE INDEX ix_fee_school_service ON fee (tenant_id, school_service_id) WHERE school_service_id IS NOT NULL;

-- When a fee is due: a month billed, a term, or once.
CREATE TABLE fee_period (
    id         UUID        PRIMARY KEY DEFAULT uuidv7(),
    tenant_id  UUID        NOT NULL,
    fee_id     UUID        NOT NULL,
    period_key VARCHAR(7)  NOT NULL
        CONSTRAINT ck_fee_period_key CHECK (period_key ~ '^([0-9]{4}-(0[1-9]|1[0-2])|T[1-9]|ONCE)$'),
    start_date DATE        NOT NULL,
    end_date   DATE        NOT NULL,
    -- NULL: due on arrival (ONCE only)
    due_date   DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by UUID,
    version    BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT uq_fee_period_key UNIQUE (tenant_id, fee_id, period_key),
    CONSTRAINT ck_fee_period_dates CHECK (end_date >= start_date),
    CONSTRAINT ck_fee_period_due CHECK (due_date IS NOT NULL OR period_key = 'ONCE'),
    CONSTRAINT fk_fee_period_fee FOREIGN KEY (tenant_id, fee_id) REFERENCES fee (tenant_id, id) ON DELETE CASCADE
);

-- AC-2, AC-10: a new price is a new row with its first month; the old one stays. No row = not for this level.
CREATE TABLE fee_price (
    id               UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID          NOT NULL,
    fee_id           UUID          NOT NULL,
    academic_year_id UUID          NOT NULL,
    offered_level_id UUID          NOT NULL,
    amount           NUMERIC(12,3) NOT NULL CONSTRAINT ck_fee_price_amount CHECK (amount >= 0),
    from_month       DATE          NOT NULL
        CONSTRAINT ck_fee_price_from_month CHECK (extract(day FROM from_month) = 1),
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_fee_price_level_month UNIQUE (tenant_id, fee_id, offered_level_id, from_month),
    CONSTRAINT fk_fee_price_fee
        FOREIGN KEY (tenant_id, academic_year_id, fee_id)
            REFERENCES fee (tenant_id, academic_year_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_fee_price_offered_level
        FOREIGN KEY (tenant_id, academic_year_id, offered_level_id)
            REFERENCES offered_level (tenant_id, academic_year_id, id)
);

CREATE INDEX ix_fee_price_offered_level ON fee_price (tenant_id, offered_level_id);

-- AC-24, AC-27: the rows of one month form a set; the latest set applies. A set of an active plan has every
-- rank and staff, with rate 0 for "no discount".
CREATE TABLE discount_rule (
    id               UUID          PRIMARY KEY DEFAULT uuidv7(),
    tenant_id        UUID          NOT NULL,
    fee_plan_id      UUID          NOT NULL,
    academic_year_id UUID          NOT NULL,
    type             VARCHAR(10)   NOT NULL CONSTRAINT ck_discount_rule_type CHECK (type IN ('SIBLING', 'STAFF')),
    -- 4 = fourth child and more
    child_rank       SMALLINT      CONSTRAINT ck_discount_rule_rank CHECK (child_rank BETWEEN 2 AND 4),
    rate             NUMERIC(5,2)  CONSTRAINT ck_discount_rule_rate CHECK (rate BETWEEN 0 AND 100),
    amount           NUMERIC(12,3) CONSTRAINT ck_discount_rule_amount CHECK (amount >= 0),
    from_month       DATE          NOT NULL
        CONSTRAINT ck_discount_rule_from_month CHECK (extract(day FROM from_month) = 1),
    -- the fees it lowers, all of the same plan (checked by the service)
    fee_ids          UUID[]        NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by       UUID,
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       UUID,
    version          BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT ck_discount_rule_value CHECK ((rate IS NULL) <> (amount IS NULL)),
    CONSTRAINT ck_discount_rule_sibling CHECK ((type = 'SIBLING') = (child_rank IS NOT NULL)),
    CONSTRAINT uq_discount_rule
        UNIQUE NULLS NOT DISTINCT (tenant_id, fee_plan_id, type, child_rank, from_month),
    CONSTRAINT fk_discount_rule_fee_plan
        FOREIGN KEY (tenant_id, academic_year_id, fee_plan_id)
            REFERENCES fee_plan (tenant_id, academic_year_id, id)
);

ALTER TABLE fee_plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_plan FORCE ROW LEVEL SECURITY;
ALTER TABLE fee ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee FORCE ROW LEVEL SECURITY;
ALTER TABLE fee_period ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_period FORCE ROW LEVEL SECURITY;
ALTER TABLE fee_price ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_price FORCE ROW LEVEL SECURITY;
ALTER TABLE discount_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE discount_rule FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON fee_plan
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON fee
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON fee_period
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON fee_price
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

CREATE POLICY tenant_isolation ON discount_rule
    USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
                OR current_setting('app.platform', true) = 'on');

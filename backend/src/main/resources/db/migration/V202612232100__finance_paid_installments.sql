-- F-105 (module finance): what the payments need from the tables of F-104. No existing row changes.

-- A payment line and its installment belong to the same establishment (AC-1).
ALTER TABLE installment
    ADD CONSTRAINT uq_installment_tenant_establishment_id UNIQUE (tenant_id, establishment_id, id);

-- AC-31: later installments already paid, to keep or to release.
ALTER TABLE fee_review
    DROP CONSTRAINT ck_fee_review_type,
    DROP CONSTRAINT ck_fee_review_level,
    ADD CONSTRAINT ck_fee_review_type CHECK (type IN
        ('SIBLING_LEFT', 'FAMILY_CHANGED', 'STAFF_MARK_ADDED', 'STAFF_MARK_REMOVED', 'DUE_AFTER_DEPARTURE',
         'DUE_AFTER_SUBSCRIPTION_END', 'DUE_AFTER_LEVEL_CHANGE', 'PAID_AFTER_DEPARTURE',
         'PAID_AFTER_SUBSCRIPTION_END', 'PAID_AFTER_LEVEL_CHANGE')),
    ADD CONSTRAINT ck_fee_review_level CHECK ((offered_level_id IS NOT NULL)
        = (type IN ('DUE_AFTER_LEVEL_CHANGE', 'PAID_AFTER_LEVEL_CHANGE')));

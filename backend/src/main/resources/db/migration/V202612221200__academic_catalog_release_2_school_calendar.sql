-- F-101 amendment AC-3a / AC-3b (module academic): published national school calendars, one entry per
-- school year. Global reference data like the rest of the catalog: no tenant_id, no RLS, written only by
-- migrations. They only pre-fill a new academic year (always editable); nothing references them.
-- A new school year ships as a new catalog_release.
CREATE TABLE catalog_school_year (
    label           VARCHAR(9)   PRIMARY KEY
        CONSTRAINT ck_catalog_school_year_label CHECK (label ~ '^[0-9]{4}-[0-9]{4}$'),
    start_date      DATE         NOT NULL,
    end_date        DATE         NOT NULL,
    catalog_version SMALLINT     NOT NULL
        CONSTRAINT fk_catalog_school_year_release REFERENCES catalog_release (version),
    CONSTRAINT ck_catalog_school_year_dates CHECK (end_date > start_date)
);

CREATE TABLE catalog_school_term (
    school_year_label VARCHAR(9) NOT NULL
        CONSTRAINT fk_catalog_school_term_year REFERENCES catalog_school_year (label),
    ordinal           SMALLINT   NOT NULL CONSTRAINT ck_catalog_school_term_ordinal CHECK (ordinal BETWEEN 1 AND 3),
    start_date        DATE       NOT NULL,
    end_date          DATE       NOT NULL,
    CONSTRAINT pk_catalog_school_term PRIMARY KEY (school_year_label, ordinal),
    CONSTRAINT ck_catalog_school_term_dates CHECK (end_date > start_date)
);

-- AC-12: read-only for the application. The default privileges (V202612141000) granted DML; SELECT stays.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON catalog_school_year, catalog_school_term
    FROM ${app_role};

-- 2026-2027, confirmed by the product owner on 2026-12-22: terms are the periods between the winter
-- holiday (14-27 December 2026) and the spring holiday (15-28 March 2027).
INSERT INTO catalog_release (version, released_on, description) VALUES
    (2, DATE '2026-12-22', 'School calendar 2026-2027 (F-101 AC-3b)');

INSERT INTO catalog_school_year (label, start_date, end_date, catalog_version) VALUES
    ('2026-2027', DATE '2026-09-15', DATE '2027-06-30', 2);

INSERT INTO catalog_school_term (school_year_label, ordinal, start_date, end_date) VALUES
    ('2026-2027', 1, DATE '2026-09-15', DATE '2026-12-13'),
    ('2026-2027', 2, DATE '2026-12-28', DATE '2027-03-14'),
    ('2026-2027', 3, DATE '2027-03-29', DATE '2027-06-30');

-- F-002 AC-8: global user (one per real person, ADR-0003). No tenant_id, no RLS. Contains PII.
-- Created/updated just-in-time from the Keycloak token claims.
CREATE TABLE app_user (
    id               UUID         PRIMARY KEY DEFAULT uuidv7(),
    keycloak_sub     VARCHAR(255) NOT NULL CONSTRAINT uq_app_user_keycloak_sub UNIQUE,
    email            VARCHAR(320),
    display_name     VARCHAR(200) NOT NULL,
    preferred_locale VARCHAR(2)   NOT NULL DEFAULT 'fr'
        CONSTRAINT ck_app_user_preferred_locale CHECK (preferred_locale IN ('fr', 'ar')),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version          BIGINT       NOT NULL DEFAULT 0
);

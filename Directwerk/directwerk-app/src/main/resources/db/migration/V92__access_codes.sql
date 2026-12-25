-- Self-serve access codes: tenant admins generate time-limited level grants;
-- subscribers redeem them in the web account to create a timed ACCESS_CODE subscription.

CREATE TABLE access_codes (
    id                    BIGSERIAL PRIMARY KEY,
    tenant_id             BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code                  VARCHAR(19) NOT NULL,
    product_id            BIGINT NOT NULL,
    duration_days         INT NOT NULL,
    active                BOOLEAN NOT NULL DEFAULT TRUE,
    redeemed_by_user_id   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    redeemed_at           TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_access_codes_tenant_code UNIQUE (tenant_id, code),
    CONSTRAINT chk_access_codes_duration_days CHECK (duration_days >= 1 AND duration_days <= 3650),
    CONSTRAINT fk_access_codes_tenant_product
        FOREIGN KEY (tenant_id, product_id)
        REFERENCES subscription_products (tenant_id, id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_access_codes_tenant_id ON access_codes (tenant_id);
CREATE INDEX idx_access_codes_tenant_redeemed ON access_codes (tenant_id, redeemed_at)
    WHERE redeemed_at IS NULL;

ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_source_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_source_check
    CHECK (source IN ('MANUAL', 'SEED', 'STRIPE', 'PATREON', 'IMPORT', 'ACCESS_CODE'));

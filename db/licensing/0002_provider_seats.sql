-- Additive migration; execute only after review against the actual 0001 schema.
-- No raw provider keys, credentials, customer email or device information.
CREATE TABLE commercial_provider_seats (
  seat_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  provider_store_id BIGINT NOT NULL CHECK (provider_store_id > 0),
  provider_license_id BIGINT NOT NULL CHECK (provider_license_id > 0),
  provider_order_id BIGINT NOT NULL CHECK (provider_order_id > 0),
  provider_instance_id UUID NOT NULL,
  installation_id CHAR(32) NOT NULL CHECK (installation_id ~ '^[0-9a-f]{32}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider_store_id, provider_instance_id),
  UNIQUE (provider_store_id, provider_license_id, installation_id)
);
REVOKE ALL ON commercial_provider_seats FROM PUBLIC;
GRANT SELECT, INSERT ON commercial_provider_seats TO bbw_app;
-- No UPDATE/DELETE until deactivation/revocation reconciliation has been reviewed.

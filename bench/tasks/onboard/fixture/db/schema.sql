-- Current schema (generated from migrations; do not edit by hand).
CREATE TABLE customers (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  api_key     TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE shipments (
  id            BIGSERIAL PRIMARY KEY,
  customer_id   BIGINT NOT NULL REFERENCES customers(id),
  from_address  JSONB NOT NULL,
  to_address    JSONB NOT NULL,
  status        TEXT NOT NULL DEFAULT 'created',
  label_url     TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE parcels (
  id           BIGSERIAL PRIMARY KEY,
  shipment_id  BIGINT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  weight_g     INTEGER NOT NULL,
  dims_cm      INTEGER[] NOT NULL
);

CREATE TABLE tracking_events (
  id           BIGSERIAL PRIMARY KEY,
  shipment_id  BIGINT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  status       TEXT NOT NULL,
  location     TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE webhook_subscriptions (
  id           BIGSERIAL PRIMARY KEY,
  customer_id  BIGINT NOT NULL REFERENCES customers(id),
  url          TEXT NOT NULL,
  active       BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE jobs (
  id          BIGSERIAL PRIMARY KEY,
  type        TEXT NOT NULL,
  payload     JSONB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'queued',
  attempts    INTEGER NOT NULL DEFAULT 0,
  run_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error  TEXT
);
CREATE INDEX jobs_claim_idx ON jobs (status, run_at);

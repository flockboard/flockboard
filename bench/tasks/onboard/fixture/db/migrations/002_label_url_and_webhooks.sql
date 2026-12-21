ALTER TABLE shipments ADD COLUMN label_url TEXT;
CREATE TABLE webhook_subscriptions (id BIGSERIAL PRIMARY KEY, customer_id BIGINT NOT NULL REFERENCES customers(id), url TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT true);

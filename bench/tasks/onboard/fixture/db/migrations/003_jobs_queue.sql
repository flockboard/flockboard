-- Replaces the Redis queue. Workers claim with FOR UPDATE SKIP LOCKED.
CREATE TABLE jobs (id BIGSERIAL PRIMARY KEY, type TEXT NOT NULL, payload JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, run_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_error TEXT);
CREATE INDEX jobs_claim_idx ON jobs (status, run_at);

# Onboarding: parcelpost

## Architecture

Three processes share one database:
- **API** (`src/api/server.js`, `npm run start:api`): plain `node:http`, Bearer API-key auth, routes for shipments, tracking and webhook subscriptions. Listens on `PORT`, default **8080** (the comment in `src/config.js` and the README say 3000; both are wrong).
- **Worker** (`src/worker/index.js`): polls the queue and runs `generate-label` and `deliver-webhook` jobs.
- **Scheduler** (`src/scheduler/index.js`): every minute re-queues label jobs for shipments stuck in `created` for over 10 minutes. Not mentioned in the README.

The queue is the Postgres `jobs` table (migration 003 replaced Redis); workers claim rows with `FOR UPDATE SKIP LOCKED`, so several workers can run.

## Data model

`customers` 1-n `shipments` 1-n `parcels`; `shipments` 1-n `tracking_events`; `customers` 1-n `webhook_subscriptions`; plus `jobs`. Source of truth: `db/migrations/`, summarised in `db/schema.sql`. The README lists only three tables.

## Build and test

- No dependencies to build. `pg` is loaded lazily only when `PARCEL_DB_URL` is set; without it everything uses the in-memory store.
- Run tests with `PARCEL_SIGNING_KEY=dev npm test` (runs `node --test --test-concurrency=1`). The README's `npm run test:unit` does not exist.
- Against Postgres: set `PARCEL_DB_URL`, then `npm run migrate` before starting the API or worker.

## Gotchas

- `PARCEL_SIGNING_KEY` is required everywhere (API, worker, tests): `src/shared/signing.js` throws at import if it is missing. It is not in `.env.example`.
- `.env` is never loaded (no dotenv), despite the README's `cp .env.example .env`. Export variables in your shell.
- Jobs are retried up to `MAX_ATTEMPTS = 3` (`src/db/jobs.js`) and then marked `dead`; the comment in `src/worker/index.js` saying 5 is stale.

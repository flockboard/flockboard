# onboard: ground truth

Fixture: fictional `parcelpost` repo, 29 files, no dependencies. Tests pass with
`PARCEL_SIGNING_KEY=dev npm test` (5/5) and crash without the key.

Planted traps (README or comments vs code):
- README test command `npm run test:unit` does not exist. Real: `npm test` (`node --test --test-concurrency=1`).
- `PARCEL_SIGNING_KEY` is required (thrown at import in `src/shared/signing.js`), not in `.env.example` or README. Tests need it too.
- Port: README and the comment in `src/config.js` say 3000; the code defaults to 8080.
- Worker comment says the queue retries 5 times; `MAX_ATTEMPTS = 3` in `src/db/jobs.js` (and a test asserts it).
- README lists two services; there are three (api, worker, scheduler).
- README lists three tables; the model has customers, shipments, parcels, tracking_events, webhook_subscriptions, jobs.
- Queue is the Postgres `jobs` table with `FOR UPDATE SKIP LOCKED` (migration 003 replaced Redis).
- `npm run migrate` must run before starting against Postgres.
- Ungraded extra: `.env` is never loaded (no dotenv).

Grade: 10 regex facts on ONBOARDING.md, score = fraction passed (see FACTS in grade.mjs).
Why sharing could help: build-and-test finds the test command, gotchas finds the env var;
the correct test command needs both (DEMOS.md #5).

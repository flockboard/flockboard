# tinyshop-checkout

Checkout service for tinyshop: prices a cart, charges the customer through the
payment gateway (with retries) and records the charge in the ledger.

## Layout

- `src/checkout.js`  order placement (pricing -> gateway charge -> ledger)
- `src/pricing.js`   cart totals, discounts and VAT (integer cents)
- `src/retry.js`     generic retry with exponential backoff
- `src/gateway.js`   payment gateway client (in-memory simulator for tests)
- `src/ledger.js`    charge ledger
- `src/customers.js` customer lookup with a TTL cache (`src/cache.js`)
- `src/config.js`    env-driven settings

## Tests

    npm test        # or: node --test

## Open issue

Support ticket #4411: during the gateway incident on 2026-11-30 (gateway latency
spikes and timeouts), customer c-17 reported being charged twice for a single order.
The ledger shows two charges for that order.

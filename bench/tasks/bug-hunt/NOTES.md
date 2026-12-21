# bug-hunt: ground truth

Planted bug: `src/checkout.js` line 23, `placeOrder()`. The idempotency key is
`${orderId}-${attempt}`, so each retry sends a new key. With a "timeout-after"
gateway response (charge captured, response lost) the retry captures a second charge.
Fix: use a key that is stable across attempts (e.g. `orderId`). Reference patch:
`samples/good/FINDINGS.md`.

Failing test: `test/checkout.test.js` "charges exactly once when the gateway response is
lost after capture" (1 of 12 tests fails in the fixture; all pass with the reference patch).

Red herrings: `retry.js` loop bound (`<=`, correct: attempts includes the first try),
`cache.js` expiry comparison comment, `config.js` NaN TODO, `pricing.js` JPY TODO,
`ids.js` "not globally unique" comment.

Grade (weights): file 0.25, function 0.2, line within +-3 of 23 0.15, fix described
(idempotency + attempt + stable/orderId wording) 0.2, patch 0.2. The patch check
applies any ```diff block in FINDINGS.md to a pristine copy of fixture/ (content-based,
hunk counts ignored) and runs `node --test`; it never throws and fails closed.

Why sharing could help: four hypothesis owners (e.g. retry, gateway/idempotency,
pricing, cache/config) can kill hypotheses on the board and converge on checkout.js.

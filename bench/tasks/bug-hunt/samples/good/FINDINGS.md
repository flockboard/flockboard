# Findings: duplicate charge (ticket #4411)

## Root cause

`src/checkout.js:23`, in `placeOrder()`: the idempotency key is built as
`${orderId}-${attempt}`, so every retry attempt sends a different key. When the
gateway captures the charge but the response is lost (timeout after capture), the
retry arrives with a new key and the gateway captures a second charge. The failing
test "charges exactly once when the gateway response is lost after capture" shows it.

## Fix

Use one key per order that stays the same across retry attempts (the `orderId`).

```diff
--- a/src/checkout.js
+++ b/src/checkout.js
@@ -20,6 +20,6 @@
                 customerId,
                 amountCents: price.totalCents,
-                // Attempt number in the key keeps each try traceable in gateway logs.
-                idempotencyKey: `${orderId}-${attempt}`,
+                // One key per order: a retry after a lost response must reuse it.
+                idempotencyKey: orderId,
             }),
```

## Ruled out

- `src/retry.js`: `attempts` includes the first try, loop bound is correct (test covers it).
- `src/cache.js`: `<` vs `<=` on expiry only affects one millisecond of staleness, unrelated to charges.
- `src/pricing.js`, `src/config.js`: totals and retry settings are correct.

import { config } from "./config.js";
import { newId } from "./ids.js";
import { priceCart } from "./pricing.js";
import { withRetry } from "./retry.js";

function isRetryable(err) {
    return err?.retryable === true;
}

// Places an order: price the cart, charge the customer (retrying transient gateway
// failures), then record the charge in the ledger.
export async function placeOrder({ customerId, cart }, { gateway, ledger, customers, sleep }) {
    const customer = await customers.get(customerId);
    const price = priceCart(cart, { discountPct: customer.discountPct ?? 0 });
    const orderId = newId("ord");

    const charge = await withRetry(
        (attempt) =>
            gateway.charge({
                customerId,
                amountCents: price.totalCents,
                // Attempt number in the key keeps each try traceable in gateway logs.
                idempotencyKey: `${orderId}-${attempt}`,
            }),
        { attempts: config.retryAttempts, baseDelayMs: config.retryBaseDelayMs, retryOn: isRetryable, sleep },
    );

    ledger.record({ orderId, customerId, chargeId: charge.chargeId, amountCents: charge.amountCents });
    return { orderId, chargeId: charge.chargeId, totalCents: price.totalCents };
}

import { newId } from "./ids.js";

export class GatewayTimeoutError extends Error {
    constructor(message = "gateway timeout") {
        super(message);
        this.name = "GatewayTimeoutError";
        this.retryable = true;
    }
}

export class CardDeclinedError extends Error {
    constructor() {
        super("card declined");
        this.name = "CardDeclinedError";
        this.retryable = false;
    }
}

// In-memory gateway simulator. `script` is a list of behaviours consumed one per call:
//   "ok"             charge succeeds
//   "timeout-before" times out before the charge is captured (nothing captured)
//   "timeout-after"  captures the charge, then the response is lost (client sees a timeout)
//   "declined"       card declined
// Like the real gateway, a repeated idempotency key returns the original charge
// instead of capturing again.
export function createGateway(script = []) {
    const captured = [];
    const byKey = new Map();
    let call = 0;

    async function charge({ customerId, amountCents, idempotencyKey }) {
        const behaviour = script[call++] ?? "ok";
        if (byKey.has(idempotencyKey)) return byKey.get(idempotencyKey);
        if (behaviour === "timeout-before") throw new GatewayTimeoutError();
        if (behaviour === "declined") throw new CardDeclinedError();
        const result = { chargeId: newId("ch"), customerId, amountCents, idempotencyKey };
        captured.push(result);
        byKey.set(idempotencyKey, result);
        if (behaviour === "timeout-after") throw new GatewayTimeoutError("response lost after capture");
        return result;
    }

    return { charge, captured };
}

import * as memory from "../memory.js";

export function subscribe(customerId, url) {
    return memory.insert("webhook_subscriptions", { customer_id: customerId, url, active: true });
}

export function subscriptionsFor(customerId) {
    return memory.where("webhook_subscriptions", (w) => w.customer_id === customerId && w.active);
}

import { subscribe } from "../../db/repos/webhooks.js";

export function postWebhook(customer, body) {
    if (!/^https:\/\//.test(body?.url ?? "")) return [400, { error: "https url required" }];
    return [201, subscribe(customer.id, body.url)];
}

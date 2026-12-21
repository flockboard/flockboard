import * as memory from "../memory.js";

export function createCustomer({ name, apiKey }) {
    return memory.insert("customers", { name, api_key: apiKey });
}

export function byApiKey(apiKey) {
    return memory.where("customers", (c) => c.api_key === apiKey)[0] ?? null;
}

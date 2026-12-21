import { TtlCache } from "./cache.js";
import { config } from "./config.js";

export function createCustomerStore(rows, { now } = {}) {
    const cache = new TtlCache(config.customerCacheTtlMs, now);
    let lookups = 0;
    return {
        async get(id) {
            const cached = cache.get(id);
            if (cached) return cached;
            lookups += 1;
            const row = rows.find((r) => r.id === id);
            if (!row) throw new Error(`unknown customer ${id}`);
            return cache.set(id, row);
        },
        get lookups() {
            return lookups;
        },
    };
}

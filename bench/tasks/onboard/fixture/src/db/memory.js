// In-memory store used when PARCEL_DB_URL is empty (dev and tests).
let nextId = 1;
export const tables = { customers: [], shipments: [], parcels: [], tracking_events: [], webhook_subscriptions: [], jobs: [] };

export function insert(table, row) {
    const full = { id: nextId++, created_at: new Date().toISOString(), ...row };
    tables[table].push(full);
    return full;
}

export function where(table, pred) {
    return tables[table].filter(pred);
}

export function reset() {
    for (const k of Object.keys(tables)) tables[k].length = 0;
    nextId = 1;
}

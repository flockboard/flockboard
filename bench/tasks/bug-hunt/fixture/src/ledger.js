export function createLedger() {
    const entries = [];
    return {
        entries,
        record(entry) {
            entries.push({ ...entry, at: new Date().toISOString() });
        },
        totalFor(customerId) {
            return entries.filter((e) => e.customerId === customerId).reduce((sum, e) => sum + e.amountCents, 0);
        },
    };
}

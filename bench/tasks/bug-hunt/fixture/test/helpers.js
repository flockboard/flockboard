import { createGateway } from "../src/gateway.js";
import { createLedger } from "../src/ledger.js";
import { createCustomerStore } from "../src/customers.js";

export const CART = [
    { sku: "mug", unitCents: 1250, qty: 2 },
    { sku: "tea", unitCents: 899, qty: 1 },
];

export function setup(script) {
    const gateway = createGateway(script);
    const ledger = createLedger();
    const customers = createCustomerStore([
        { id: "c-17", name: "Ada", discountPct: 10 },
        { id: "c-18", name: "Lin" },
    ]);
    return { gateway, ledger, customers, sleep: async () => {} };
}

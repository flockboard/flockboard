import { config } from "./config.js";

// All amounts are integer cents. Discounts apply before VAT.
// TODO: zero-decimal currencies (JPY) would need a different rounding step.
export function priceCart(cart, { discountPct = 0 } = {}) {
    const subtotalCents = cart.reduce((sum, line) => sum + line.unitCents * line.qty, 0);
    const discountCents = Math.round((subtotalCents * discountPct) / 100);
    const netCents = subtotalCents - discountCents;
    const vatCents = Math.round(netCents * config.vatRate);
    return { subtotalCents, discountCents, vatCents, totalCents: netCents + vatCents };
}

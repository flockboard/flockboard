import { test } from "node:test";
import assert from "node:assert/strict";
import { priceCart } from "../src/pricing.js";
import { CART } from "./helpers.js";

test("prices a cart with VAT", () => {
    const p = priceCart(CART);
    assert.equal(p.subtotalCents, 3399);
    assert.equal(p.vatCents, 680);
    assert.equal(p.totalCents, 4079);
});

test("applies the discount before VAT", () => {
    const p = priceCart(CART, { discountPct: 10 });
    assert.equal(p.discountCents, 340);
    assert.equal(p.totalCents, 3671);
});

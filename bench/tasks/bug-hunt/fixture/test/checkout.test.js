import { test } from "node:test";
import assert from "node:assert/strict";
import { placeOrder } from "../src/checkout.js";
import { CART, setup } from "./helpers.js";

test("charges once on the happy path", async () => {
    const deps = setup(["ok"]);
    const order = await placeOrder({ customerId: "c-18", cart: CART }, deps);
    assert.equal(deps.gateway.captured.length, 1);
    assert.equal(deps.ledger.totalFor("c-18"), order.totalCents);
});

test("retries a timeout that happened before capture", async () => {
    const deps = setup(["timeout-before", "ok"]);
    await placeOrder({ customerId: "c-18", cart: CART }, deps);
    assert.equal(deps.gateway.captured.length, 1);
});

test("charges exactly once when the gateway response is lost after capture", async () => {
    const deps = setup(["timeout-after", "ok"]);
    const order = await placeOrder({ customerId: "c-17", cart: CART }, deps);
    assert.equal(deps.gateway.captured.length, 1, "customer must be charged once");
    assert.equal(deps.ledger.totalFor("c-17"), order.totalCents);
});

test("does not retry a declined card", async () => {
    const deps = setup(["declined", "ok"]);
    await assert.rejects(placeOrder({ customerId: "c-18", cart: CART }, deps), /declined/);
    assert.equal(deps.gateway.captured.length, 0);
});

test("gives up after the configured attempts", async () => {
    const deps = setup(["timeout-before", "timeout-before", "timeout-before", "ok"]);
    await assert.rejects(placeOrder({ customerId: "c-18", cart: CART }, deps), /timeout/);
    assert.equal(deps.gateway.captured.length, 0);
});

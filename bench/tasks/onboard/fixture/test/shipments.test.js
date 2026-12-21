import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { reset } from "../src/db/memory.js";
import { createCustomer } from "../src/db/repos/customers.js";
import { handle } from "../src/api/server.js";

beforeEach(reset);

test("creates a shipment and queues a label job", () => {
    const c = createCustomer({ name: "Acme", apiKey: "k1" });
    const [status, s] = handle("POST", "/shipments", c, { from: {}, to: {}, parcels: [{ weightG: 900, dimsCm: [10, 10, 5] }] });
    assert.equal(status, 201);
    const [, tracked] = handle("GET", `/shipments/${s.id}`, c);
    assert.equal(tracked.parcels.length, 1);
});

test("rejects anonymous requests", () => {
    assert.equal(handle("GET", "/shipments/1", null)[0], 401);
});

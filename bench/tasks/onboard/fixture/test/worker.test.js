import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { reset, tables } from "../src/db/memory.js";
import { enqueue, MAX_ATTEMPTS } from "../src/db/jobs.js";
import { createCustomer } from "../src/db/repos/customers.js";
import { createShipment } from "../src/db/repos/shipments.js";
import { subscribe } from "../src/db/repos/webhooks.js";
import { runOnce } from "../src/worker/index.js";

beforeEach(reset);

test("label job signs the label url", async () => {
    const c = createCustomer({ name: "Acme", apiKey: "k1" });
    const s = createShipment({ customerId: c.id, fromAddress: {}, toAddress: {}, parcels: [] });
    enqueue("generate-label", { shipmentId: s.id });
    await runOnce();
    assert.match(tables.shipments[0].label_url, /\?sig=[0-9a-f]{64}$/);
});

test("failing webhook is dead after MAX_ATTEMPTS", async () => {
    const c = createCustomer({ name: "Acme", apiKey: "k1" });
    const s = createShipment({ customerId: c.id, fromAddress: {}, toAddress: {}, parcels: [] });
    subscribe(c.id, "https://example.test/hook");
    const job = enqueue("deliver-webhook", { shipmentId: s.id, event: "x" });
    const fetchImpl = async () => ({ ok: false, status: 500 });
    for (let i = 0; i < 10 && job.status !== "dead"; i++) await runOnce({ fetchImpl });
    assert.equal(job.attempts, MAX_ATTEMPTS);
});

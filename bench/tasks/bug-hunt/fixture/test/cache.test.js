import { test } from "node:test";
import assert from "node:assert/strict";
import { TtlCache } from "../src/cache.js";
import { createCustomerStore } from "../src/customers.js";

test("expires entries after the ttl", () => {
    let t = 0;
    const c = new TtlCache(100, () => t);
    c.set("a", 1);
    t = 100;
    assert.equal(c.get("a"), 1);
    t = 101;
    assert.equal(c.get("a"), undefined);
});

test("customer lookups are cached", async () => {
    const store = createCustomerStore([{ id: "c-1" }]);
    await store.get("c-1");
    await store.get("c-1");
    assert.equal(store.lookups, 1);
});

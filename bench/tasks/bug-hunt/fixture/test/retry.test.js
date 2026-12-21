import { test } from "node:test";
import assert from "node:assert/strict";
import { withRetry } from "../src/retry.js";

const sleep = async () => {};

test("attempts counts the first try", async () => {
    let calls = 0;
    await assert.rejects(withRetry(async () => { calls++; throw new Error("x"); }, { attempts: 3, sleep }));
    assert.equal(calls, 3);
});

test("stops on a non-retryable error", async () => {
    let calls = 0;
    const retryOn = (e) => e.message !== "fatal";
    await assert.rejects(withRetry(async () => { calls++; throw new Error("fatal"); }, { attempts: 5, retryOn, sleep }));
    assert.equal(calls, 1);
});

test("passes the attempt number", async () => {
    const seen = [];
    await withRetry(async (n) => { seen.push(n); if (n < 2) throw new Error("again"); return "ok"; }, { sleep });
    assert.deepEqual(seen, [1, 2]);
});

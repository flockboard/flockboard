import { test } from "node:test";
import assert from "node:assert/strict";
import { sign, verify } from "../src/shared/signing.js";

test("verifies its own signatures", () => {
    assert.ok(verify("hello", sign("hello")));
    assert.ok(!verify("hello", sign("hullo")));
});

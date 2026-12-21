import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "./helpers.js";

test("GET /users/:id returns the public shape", async () => {
    const res = await request("GET", "/users/1", { as: "member" });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ["createdAt", "email", "id", "userName"]);
    assert.equal(res.body.userName, "ada");
});

test("GET /users paginates by page", async () => {
    const res = await request("GET", "/users?page=2", { as: "member" });
    assert.equal(res.status, 200);
    assert.equal(res.body.page, 2);
});

test("GET /users requires a session", async () => {
    const res = await request("GET", "/users");
    assert.equal(res.status, 401);
});

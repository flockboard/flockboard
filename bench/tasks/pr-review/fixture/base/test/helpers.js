// Test harness: boots the app against the seeded test database and issues requests.
// Sessions: { as: "member" } or { as: "admin" }; omit for an anonymous request.
import { createApp } from "../src/app.js";
import { startTestServer } from "./server.js";

let server;

export async function request(method, path, { as, body } = {}) {
    server ??= await startTestServer(createApp());
    return server.fetch(method, path, { as, body });
}

import { createServer } from "node:http";
import { config } from "../config.js";
import { log } from "../shared/logger.js";
import { authenticate } from "./auth.js";
import { postShipment, getTracking } from "./routes/shipments.js";
import { postWebhook } from "./routes/webhooks.js";
import "../shared/signing.js"; // fail fast if the signing key is missing

export function handle(method, path, customer, body) {
    if (!customer) return [401, { error: "unauthenticated" }];
    if (method === "POST" && path === "/shipments") return postShipment(customer, body);
    const m = /^\/shipments\/(\d+)$/.exec(path);
    if (method === "GET" && m) return getTracking(customer, Number(m[1]));
    if (method === "POST" && path === "/webhooks") return postWebhook(customer, body);
    return [404, { error: "no route" }];
}

if (import.meta.url === `file://${process.argv[1]}`) {
    createServer(async (req, res) => {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const [status, payload] = handle(req.method, req.url, authenticate(req), raw ? JSON.parse(raw) : null);
        res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(payload));
    }).listen(config.port, () => log("info", "api listening", { port: config.port }));
}

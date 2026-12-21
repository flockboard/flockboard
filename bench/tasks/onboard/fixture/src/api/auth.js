import { byApiKey } from "../db/repos/customers.js";

// Customers authenticate with `Authorization: Bearer <api key>`.
export function authenticate(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
    return m ? byApiKey(m[1]) : null;
}

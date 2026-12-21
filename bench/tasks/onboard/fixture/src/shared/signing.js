import { createHmac, timingSafeEqual } from "node:crypto";

// Signs label URLs and outgoing webhook payloads.
const KEY = process.env.PARCEL_SIGNING_KEY;
if (!KEY) throw new Error("PARCEL_SIGNING_KEY is not set");

export function sign(payload) {
    return createHmac("sha256", KEY).update(payload).digest("hex");
}

export function verify(payload, signature) {
    const expected = Buffer.from(sign(payload), "hex");
    const given = Buffer.from(String(signature), "hex");
    return expected.length === given.length && timingSafeEqual(expected, given);
}

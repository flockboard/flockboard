import { createShipment, getShipment } from "../../db/repos/shipments.js";
import { eventsFor } from "../../db/repos/tracking-events.js";
import { enqueue } from "../../db/jobs.js";

export function postShipment(customer, body) {
    if (!Array.isArray(body?.parcels) || body.parcels.length === 0) return [400, { error: "parcels required" }];
    const shipment = createShipment({ customerId: customer.id, fromAddress: body.from, toAddress: body.to, parcels: body.parcels });
    enqueue("generate-label", { shipmentId: shipment.id });
    return [201, shipment];
}

export function getTracking(customer, id) {
    const s = getShipment(id);
    if (!s || s.customer_id !== customer.id) return [404, { error: "not found" }];
    return [200, { ...s, events: eventsFor(id) }];
}

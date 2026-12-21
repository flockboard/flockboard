import * as memory from "../memory.js";

const STATUSES = ["picked_up", "in_transit", "out_for_delivery", "delivered", "exception"];

export function addEvent(shipmentId, status, location) {
    if (!STATUSES.includes(status)) throw new Error(`bad status ${status}`);
    return memory.insert("tracking_events", { shipment_id: shipmentId, status, location });
}

export function eventsFor(shipmentId) {
    return memory.where("tracking_events", (e) => e.shipment_id === shipmentId);
}

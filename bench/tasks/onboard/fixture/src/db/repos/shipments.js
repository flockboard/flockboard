import * as memory from "../memory.js";

export function createShipment({ customerId, fromAddress, toAddress, parcels }) {
    const shipment = memory.insert("shipments", { customer_id: customerId, from_address: fromAddress, to_address: toAddress, status: "created", label_url: null });
    for (const p of parcels) memory.insert("parcels", { shipment_id: shipment.id, weight_g: p.weightG, dims_cm: p.dimsCm });
    return shipment;
}

export function getShipment(id) {
    const [s] = memory.where("shipments", (r) => r.id === id);
    if (!s) return null;
    return { ...s, parcels: memory.where("parcels", (p) => p.shipment_id === id) };
}

export function setLabel(id, url) {
    const [s] = memory.where("shipments", (r) => r.id === id);
    s.label_url = url;
    s.status = "labelled";
}

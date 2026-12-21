import { sign } from "../../shared/signing.js";
import { getShipment } from "../../db/repos/shipments.js";
import { subscriptionsFor } from "../../db/repos/webhooks.js";

export async function deliverWebhook({ shipmentId, event }, { fetchImpl = fetch } = {}) {
    const shipment = getShipment(shipmentId);
    const body = JSON.stringify({ event, shipment });
    for (const sub of subscriptionsFor(shipment.customer_id)) {
        const res = await fetchImpl(sub.url, { method: "POST", body, headers: { "x-parcel-signature": sign(body) } });
        if (!res.ok) throw new Error(`webhook ${sub.url} answered ${res.status}`);
    }
}

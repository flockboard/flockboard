import { sign } from "../../shared/signing.js";
import { setLabel } from "../../db/repos/shipments.js";
import { enqueue } from "../../db/jobs.js";

export async function generateLabel({ shipmentId }) {
    const path = `/labels/${shipmentId}.pdf`;
    setLabel(shipmentId, `${path}?sig=${sign(path)}`);
    enqueue("deliver-webhook", { shipmentId, event: "label.created" });
}

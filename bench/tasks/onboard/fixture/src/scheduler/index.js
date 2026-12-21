import { config } from "../config.js";
import { log } from "../shared/logger.js";
import { tables } from "../db/memory.js";
import { enqueue } from "../db/jobs.js";

// Every tick: re-announce shipments stuck without a label for more than 10 minutes.
export function tick(now = new Date()) {
    const stale = tables.shipments.filter((s) => s.status === "created" && now - new Date(s.created_at) > 10 * 60_000);
    for (const s of stale) enqueue("generate-label", { shipmentId: s.id });
    return stale.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    setInterval(() => log("info", "scheduler tick", { requeued: tick() }), config.schedulerTickMs);
}

import { config } from "../config.js";
import { log } from "../shared/logger.js";
import { claimMemory, done, fail } from "../db/jobs.js";
import { generateLabel } from "./handlers/generate-label.js";
import { deliverWebhook } from "./handlers/deliver-webhook.js";

const HANDLERS = { "generate-label": generateLabel, "deliver-webhook": deliverWebhook };

// Runs one job. Failed jobs go back to the queue; the queue retries them
// up to 5 times before giving up.
export async function runOnce(deps = {}) {
    const job = claimMemory();
    if (!job) return null;
    try {
        await HANDLERS[job.type](job.payload, deps);
        done(job);
    } catch (err) {
        fail(job, err);
        log("warn", "job failed", { id: job.id, type: job.type, attempts: job.attempts, status: job.status });
    }
    return job;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    setInterval(() => runOnce().catch((e) => log("error", "worker crash", { e: String(e) })), config.workerPollMs);
}

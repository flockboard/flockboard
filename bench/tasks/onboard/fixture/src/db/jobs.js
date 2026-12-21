// The job queue is the `jobs` table. Workers claim rows with
// `SELECT ... FOR UPDATE SKIP LOCKED` so several workers can run side by side.
import * as memory from "./memory.js";

export const MAX_ATTEMPTS = 3;

export function enqueue(type, payload, runAt = new Date()) {
    return memory.insert("jobs", { type, payload, run_at: runAt.toISOString(), attempts: 0, status: "queued" });
}

export const CLAIM_SQL = `
UPDATE jobs SET status = 'running', attempts = attempts + 1
WHERE id = (
  SELECT id FROM jobs WHERE status = 'queued' AND run_at <= now()
  ORDER BY run_at FOR UPDATE SKIP LOCKED LIMIT 1
) RETURNING *`;

export function claimMemory(now = new Date()) {
    const job = memory.tables.jobs.find((j) => j.status === "queued" && new Date(j.run_at) <= now);
    if (!job) return null;
    job.status = "running";
    job.attempts += 1;
    return job;
}

export function fail(job, err) {
    job.last_error = String(err?.message ?? err);
    job.status = job.attempts >= MAX_ATTEMPTS ? "dead" : "queued";
}

export function done(job) {
    job.status = "done";
}

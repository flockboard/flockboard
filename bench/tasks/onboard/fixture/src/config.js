// Runtime configuration. Everything comes from the environment.
export const config = {
    // HTTP port for the API (defaults to 3000).
    port: Number(process.env.PORT) || 8080,
    dbUrl: process.env.PARCEL_DB_URL || null,
    logLevel: process.env.LOG_LEVEL || "info",
    workerPollMs: Number(process.env.WORKER_POLL_MS) || 1000,
    schedulerTickMs: 60_000,
};

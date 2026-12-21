import { config } from "../config.js";

const LEVELS = ["debug", "info", "warn", "error"];

export function log(level, msg, fields = {}) {
    if (LEVELS.indexOf(level) < LEVELS.indexOf(config.logLevel)) return;
    process.stderr.write(JSON.stringify({ level, msg, ...fields, at: new Date().toISOString() }) + "\n");
}

import { config } from "../config.js";
import * as memory from "./memory.js";

// Postgres in production (driver loaded lazily), memory store otherwise.
export async function getDb() {
    if (!config.dbUrl) return { kind: "memory", ...memory };
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: config.dbUrl });
    return { kind: "pg", query: (sql, params) => pool.query(sql, params).then((r) => r.rows), pool };
}
